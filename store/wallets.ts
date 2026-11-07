// store/wallets.ts — Zustand store with unified addWallet, registry chain slug migration, EVM/Bitcoin/Solana/Tron secret handling, and per-chain balance snapshots
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { recordBackupExportedNow } from '@/lib/backup'
import { ensureCanonicalWalletLabel, upsertBatchRecord } from '@/lib/batch-registry'
import { normalizeMnemonic, validate } from '@/lib/bip39'
import { BITCOIN_DEFAULT_PATHS, encodeWif, hexToBytes, isValidWif } from '@/lib/btc'
import { normalizeChainSlug } from '@/lib/chains/registry'
import { isValidSolanaSecret, SOLANA_DEFAULT_PATH, solanaAccountFromSecret } from '@/lib/chains/solana'
import { TRON_DEFAULT_PATH } from '@/lib/chains/tron'
import { DEFAULT_DERIVATION_PATH } from '@/lib/derive'
import { getDefaultRpcUrls, mergeAllStoredRpcMapWithDefaults } from '@/lib/rpc'
import { isValidSecp256k1Scalar } from '@/lib/secp256k1-key'
import { LEDGERLY_STORAGE_KEY, ledgerlyLocalStorage } from '@/lib/storage'
import { buildSafeAddressPostBody, deleteRemoteAddress, fetchRemoteSettings, patchRemoteAddress, postRemoteAddress, putRemoteSettings } from '@/lib/sync'
import { postRemoteSecret } from '@/lib/secret-client'
import { createVaultVerifier, decryptSecret, encryptSecret, verifyMasterPassword } from '@/lib/vault'
import { sanitizeWalletTags } from '@/lib/wallet-naming'
import { applyLocalBalanceSnapshot, createWalletEntityId, DEFAULT_PRELOADED_TOKENS, inferBitcoinAddressType, inferChainFamily, mergePerChainBalancesMap, mergeRemoteDocsIntoState, migrateWalletChainSlug, syncOfflineBalanceSnapshotsToRemote } from '@/lib/wallet-store-helpers'
import { getAllEvmChainSlugs, getFamilyAddressKey, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeNotes, mergeTags, migrateTrackedAddressesList, migrateWalletsList } from '@/lib/wallet-family-migration'
import { executeWatchlistBulkChunked } from '@/lib/watchlist-bulk'
import { getStorageBackend, type BulkWalletSaveItem } from '@/lib/storage-backend'
import type { ChainConfig, ChainFamily, ChainRpcMap, CreateWalletInput, EncryptedSecretRecord, Erc20TokenConfig, PersistedWalletRecord, RemoteAddressDto, SoftDeletedWalletBatch, TrackedAddress, VaultBackupPayload, Wallet, WalletBatchRecord, WalletSecretPayload, WalletStoreState, WalletType, WatchlistBulkItemInput, WatchlistBulkSaveResult } from '@/types/wallet'

export { DEFAULT_PRELOADED_TOKENS }
export const WALLET_STORAGE_KEY = LEDGERLY_STORAGE_KEY
export const DEFAULT_VAULT_PASSWORD = 'ledgerly-unlocked-vault-key'
export const LAST_SYNC_STORAGE_KEY = 'ledgerly.last_sync_at'

const inMemorySecretMap = new Map<string, WalletSecretPayload>()
let activeMasterPassword: string | null = DEFAULT_VAULT_PASSWORD
let inFlightSyncPromise: Promise<void> | null = null
let authorizedLocalWalletWriteDepth = 0

const withAuthorizedLocalWalletWrite = <T>(fn: () => T): T => {
  authorizedLocalWalletWriteDepth += 1
  try {
    return fn()
  } finally {
    authorizedLocalWalletWriteDepth -= 1
  }
}

const checkWalletAdditionGuard = (prevWallets: readonly Wallet[], nextWallets: readonly Wallet[] | undefined): void => {
  if (!nextWallets || nextWallets.length === 0) return
  const prevIds = new Set(prevWallets.map((w) => w.id))
  const addsNewWallet = nextWallets.some((w) => !prevIds.has(w.id))
  if (addsNewWallet && authorizedLocalWalletWriteDepth <= 0) {
    throw new Error('Runtime Guard Violation: Direct write to local wallet store outside addWallet is forbidden.')
  }
}

const INITIAL_UPLOAD_DONE_KEY = 'ledgerly.initial_upload_done.v1'
const recordLastSyncAt = (): void => { if (typeof window !== 'undefined') { try { window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, new Date().toISOString()) } catch {} } }
const hasCompletedInitialUpload = (stateFlag: boolean): boolean => {
  if (stateFlag) return true
  if (typeof window === 'undefined') return false
  try { return window.localStorage.getItem(INITIAL_UPLOAD_DONE_KEY) === '1' } catch { return false }
}
const markInitialUploadCompleted = (): void => {
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(INITIAL_UPLOAD_DONE_KEY, '1') } catch {}
  }
}

export const inferWalletType = (w: Partial<Wallet> & { privateKey?: string; wif?: string; seedPhrase?: string }): WalletType => {
  if (w.type === 'key' || w.type === 'seed') return w.type
  if ((w.privateKey || w.wif) && !w.seedPhrase) return 'key'
  const dp = w.derivationPath ?? ''
  return dp === 'vanity/secp256k1' || dp.startsWith('key/') || dp.startsWith('wif/') ? 'key' : 'seed'
}

const buildSecretPayload = (id: string, plain: string, explicitType?: WalletType, chainFamily?: ChainFamily): WalletSecretPayload => {
  const trimmed = plain.trim()
  if (isValidWif(trimmed)) {
    return { id, type: 'key', secret: trimmed, privateKey: trimmed, wif: trimmed }
  }
  const cleanHex = trimmed.toLowerCase().replace(/^0x/, '')
  const isHexKey = /^[0-9a-f]{64}$/.test(cleanHex)
  const isKey = explicitType ? explicitType === 'key' : isHexKey || (chainFamily === 'solana' && isValidSolanaSecret(trimmed))
  if (isKey) {
    if (chainFamily === 'bitcoin' && isHexKey) {
      const wifStr = encodeWif(hexToBytes(cleanHex))
      return { id, type: 'key', secret: wifStr, privateKey: wifStr, wif: wifStr }
    }
    if (chainFamily === 'solana') {
      const solAcc = solanaAccountFromSecret(trimmed)
      return { id, type: 'key', secret: solAcc.secretKeyBase58, privateKey: solAcc.secretKeyBase58 }
    }
    if (chainFamily === 'tron') {
      return { id, type: 'key', secret: cleanHex, privateKey: cleanHex }
    }
    const formattedKey = isHexKey ? `0x${cleanHex}` : trimmed
    return { id, type: 'key', secret: formattedKey, privateKey: formattedKey, ...(chainFamily === 'bitcoin' ? { wif: formattedKey } : {}) }
  }
  return { id, type: 'seed', secret: trimmed, seedPhrase: trimmed }
}

const defaultDerivationPathForFamily = (chainFamily: ChainFamily, wType: WalletType, addressType?: string, chain?: string): string => {
  if (chainFamily === 'bitcoin') {
    if (chain === 'litecoin') return wType === 'key' ? 'wif/litecoin' : "m/84'/2'/0'/0/0"
    if (chain === 'dogecoin') return wType === 'key' ? 'wif/dogecoin' : "m/44'/3'/0'/0/0"
    if (chain === 'bitcoincash') return wType === 'key' ? 'wif/bitcoincash' : "m/44'/145'/0'/0/0"
    const at = addressType === 'p2pkh' || addressType === 'p2sh-p2wpkh' || addressType === 'p2tr' ? addressType : 'p2wpkh'
    return wType === 'key' ? `wif/${at}` : BITCOIN_DEFAULT_PATHS[at].replace('{index}', '0')
  }
  if (chainFamily === 'solana') return wType === 'key' ? 'key/ed25519' : SOLANA_DEFAULT_PATH
  if (chainFamily === 'ed25519') {
    if (chain === 'near') return wType === 'key' ? 'key/near' : "m/44'/397'/0'"
    if (chain === 'aptos') return wType === 'key' ? 'key/aptos' : "m/44'/637'/0'/0'/0'"
    if (chain === 'sui') return wType === 'key' ? 'key/sui' : "m/44'/784'/0'/0'/0'"
    if (chain === 'ton') return wType === 'key' ? 'key/ton' : "m/44'/607'/0'"
    if (chain === 'stellar') return wType === 'key' ? 'key/stellar' : "m/44'/148'/0'"
    return wType === 'key' ? 'key/ed25519' : "m/44'/397'/0'"
  }
  if (chainFamily === 'cosmos') return wType === 'key' ? 'key/cosmos' : "m/44'/118'/0'/0/0"
  if (chainFamily === 'xrp') return wType === 'key' ? 'key/xrp' : "m/44'/144'/0'/0/0"
  if (chainFamily === 'tron') return wType === 'key' ? 'key/tron-secp256k1' : TRON_DEFAULT_PATH
  return wType === 'key' ? 'key/secp256k1' : DEFAULT_DERIVATION_PATH
}

const toPublicWallet = (wallet: Partial<Wallet> & Pick<Wallet, 'id' | 'label' | 'chain' | 'address' | 'createdAt'>, hasEncrypted: boolean): Wallet => {
  const wType = inferWalletType(wallet)
  const chainFamily = inferChainFamily(wallet)
  const canonicalChain = migrateWalletChainSlug({ ...wallet, chainFamily })
  const addressType = inferBitcoinAddressType({ ...wallet, chain: canonicalChain, chainFamily })
  const defaultPath = defaultDerivationPathForFamily(chainFamily, wType, addressType, canonicalChain)
  const chains = wallet.chains && wallet.chains.length > 0 ? mergeChainsList(wallet.chains, undefined, canonicalChain) : chainFamily === 'evm' ? getAllEvmChainSlugs() : [canonicalChain]
  const balances = wallet.balances ?? (wallet.balance ? { [canonicalChain]: wallet.balance } : {})
  const createdAt = wallet.createdAt && wallet.createdAt.trim() ? wallet.createdAt : new Date().toISOString()
  const updatedAt = wallet.updatedAt && wallet.updatedAt.trim() ? wallet.updatedAt : createdAt
  const cleanTags = sanitizeWalletTags(wallet.tags)
  return {
    id: wallet.id, label: wallet.label, ...(wallet.batchId ? { batchId: wallet.batchId } : {}), ...(wallet.batchTag ? { batchTag: wallet.batchTag } : {}),
    ...(wallet.runId ? { runId: wallet.runId } : {}),
    chain: canonicalChain, chains, chainFamily, ...(addressType ? { addressType } : {}),
    address: wallet.address, derivationPath: wallet.derivationPath || defaultPath,
    type: wType, createdAt, updatedAt, hasSecret: hasEncrypted || inMemorySecretMap.has(wallet.id),
    exportedAt: wallet.exportedAt ?? null, verifiedRestore: Boolean(wallet.verifiedRestore),
    ...(wallet.notes ? { notes: wallet.notes } : {}),
    ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
    ...(wallet.listIds?.length ? { listIds: wallet.listIds } : {}),
    ...(wallet.chainTypes && Object.keys(wallet.chainTypes).length > 0 ? { chainTypes: wallet.chainTypes } : {}),
    ...(wallet.balance !== undefined ? { balance: wallet.balance } : {}),
    ...(Object.keys(balances).length > 0 ? { balances } : {}),
  }
}

export const useWalletStore = create<WalletStoreState>()(
  persist(
    (rawSet, get, api) => {
      const set: typeof rawSet = (updater) => {
        const current = get()
        const resolved = typeof updater === 'function' ? updater(current) : updater
        if (resolved && typeof resolved === 'object' && 'wallets' in resolved) {
          checkWalletAdditionGuard(current.wallets, resolved.wallets)
        }
        rawSet(resolved)
      }
      api.setState = set

      return {
      wallets: [], trackedAddresses: [], batches: [], customChains: [], tokens: [...DEFAULT_PRELOADED_TOKENS], encryptedSecrets: {},
      vaultVerifier: null, isUnlocked: true, syncStatus: 'offline', syncError: null, hasUploadedInitialLocal: false, isRemoteCacheFresh: false, lastPostBodyLog: null, rpcUrls: getDefaultRpcUrls(),

      setupMasterPassword: async (password: string): Promise<void> => {
        const clean = password.trim(); if (clean.length < 8) throw new Error('Master password must be at least 8 characters')
        const verifier = await createVaultVerifier(clean); activeMasterPassword = clean; set({ vaultVerifier: verifier, isUnlocked: true }); await get().syncWithMongo({ force: true })
      },

      unlockVault: async (password: string): Promise<boolean> => {
        const verifier = get().vaultVerifier; if (!verifier || !(await verifyMasterPassword(verifier, password))) return false
        activeMasterPassword = password
        const walletMap = new Map(get().wallets.map((w) => [w.id, w]))
        const decrypted = await Promise.all(Object.entries(get().encryptedSecrets).map(async ([id, rec]): Promise<[string, string | null]> => { try { return [id, await decryptSecret(rec, password)] } catch { return [id, null] } }))
        inMemorySecretMap.clear(); for (const [id, plain] of decrypted) { const w = walletMap.get(id); if (plain) inMemorySecretMap.set(id, buildSecretPayload(id, plain, w?.type, w?.chainFamily)) }
        set((state) => ({ isUnlocked: true, wallets: state.wallets.map((w) => toPublicWallet(w, Boolean(state.encryptedSecrets[w.id]))) })); await get().syncWithMongo({ force: true }); return true
      },

      lockVault: (): void => { set({ isUnlocked: true }) },

      markRemoteCacheDirty: (): void => { set({ isRemoteCacheFresh: false }) },

      uploadLocalAddressesOnce: async (): Promise<void> => {
        if (hasCompletedInitialUpload(get().hasUploadedInitialLocal)) {
          set({ hasUploadedInitialLocal: true })
          return
        }
        markInitialUploadCompleted()
        const { wallets, trackedAddresses } = get()
        const bulkItems: BulkWalletSaveItem[] = []
        for (const w of wallets) {
          const sec = await getLocalSecretForWallet(w.id)
          if (!sec) continue
          const fam = w.chainFamily ?? inferChainFamily(w)
          const isKey = w.type === 'key'
          bulkItems.push({
            id: w.id, label: w.label, chain: w.chain, family: fam, address: w.address,
            batchId: w.batchId, ...(w.runId ? { runId: w.runId } : {}), tracked: false,
            type: w.type, secretType: isKey ? (fam === 'bitcoin' && isValidWif(sec) ? 'wif' : 'key') : 'seed',
            secret: sec, derivationPath: w.derivationPath, ...(w.tags ? { tags: w.tags } : {}),
          })
        }
        for (const t of trackedAddresses) {
          bulkItems.push({
            id: t.id, label: t.label, chain: t.chain, family: t.chainFamily ?? inferChainFamily(t),
            address: t.address, ...(t.runId ? { runId: t.runId } : {}), tracked: t.tracked,
            ...(t.trackedAt ? { trackedAt: t.trackedAt } : {}), type: 'watch',
            ...(t.tags ? { tags: t.tags } : {}),
          })
        }
        if (bulkItems.length > 0) {
          await getStorageBackend('manual').save(bulkItems, undefined, { source: 'manual', actionType: 'manual-save' }).catch(() => {})
        }
        set({ hasUploadedInitialLocal: true })
      },

      syncWithMongo: async (options?: { force?: boolean }): Promise<void> => {
        if (!options?.force && get().isRemoteCacheFresh) return
        if (inFlightSyncPromise) return inFlightSyncPromise
        inFlightSyncPromise = (async () => {
          set({ syncStatus: 'syncing', syncError: null })
          try {
            const [remoteDocs, remoteSettings] = await Promise.all([getStorageBackend().list(), fetchRemoteSettings()])
            if (!hasCompletedInitialUpload(get().hasUploadedInitialLocal)) {
              if (remoteDocs.length === 0 && (get().wallets.length > 0 || get().trackedAddresses.length > 0)) {
                await get().uploadLocalAddressesOnce()
              } else {
                markInitialUploadCompleted()
                set({ hasUploadedInitialLocal: true })
              }
            }
            void syncOfflineBalanceSnapshotsToRemote(get().wallets, get().trackedAddresses, remoteDocs); recordLastSyncAt()
            withAuthorizedLocalWalletWrite(() =>
              set((state) => {
                const { nextWallets, nextTracked } = mergeRemoteDocsIntoState({ remoteDocs, wallets: state.wallets, trackedAddresses: state.trackedAddresses, encryptedSecrets: state.encryptedSecrets, hasInMemorySecret: (id) => inMemorySecretMap.has(id) })
                return { wallets: nextWallets, trackedAddresses: nextTracked, customChains: remoteSettings.customChains.length > 0 ? remoteSettings.customChains : state.customChains, rpcUrls: mergeAllStoredRpcMapWithDefaults({ ...state.rpcUrls, ...remoteSettings.rpcUrls }, state.customChains), tokens: remoteSettings.tokens.length > 0 ? remoteSettings.tokens : state.tokens, syncStatus: 'online', syncError: null, isRemoteCacheFresh: true }
              }),
            )
          } catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline localStorage mode' }) }
        })().finally(() => { inFlightSyncPromise = null })
        return inFlightSyncPromise
      },

      addWallet: async (input: CreateWalletInput): Promise<Wallet> => {
        const effectiveActionType = input.actionType ?? (input.isAutoSave ? 'auto-save-on-match' : 'manual-save')
        const isAuto = effectiveActionType === 'auto-save-on-match' || Boolean(input.isAutoSave)
        const liveToggle = input.getAutoSaveToggle ? input.getAutoSaveToggle() : Boolean(input.autoSaveEnabled)
        if (isAuto && (!input.autoSaveEnabled || !liveToggle)) {
          throw new Error('Auto-save is OFF: refusing automatic wallet save.')
        }
        if (!get().isUnlocked) set({ isUnlocked: true })
        if (!activeMasterPassword) activeMasterPassword = DEFAULT_VAULT_PASSWORD
        const rawSecret = (input.wif ?? input.privateKey ?? input.seedPhrase ?? input.secret ?? '').trim()
        if (!rawSecret) throw new Error('Refusing to save wallet: Secret (seed phrase, WIF, or private key) is missing. Never saving a Watch record.')
        const chainFamily = inferChainFamily({ chainFamily: input.chainFamily, chain: input.chain, address: input.address })
        const effectiveChain = migrateWalletChainSlug({ chain: input.chain, chainFamily, address: input.address })
        const cleanAddress = input.address.trim()
        const addressType = inferBitcoinAddressType({ chainFamily, chain: effectiveChain, address: cleanAddress, addressType: input.addressType })
        const familyKey = getFamilyAddressKey(chainFamily, cleanAddress)
        const wType: WalletType = inferWalletType(input)
        let canonicalSecret = rawSecret

        if (wType === 'key') {
          if (chainFamily === 'bitcoin') {
            if (isValidWif(rawSecret)) canonicalSecret = rawSecret
            else if (isValidSecp256k1Scalar(rawSecret)) canonicalSecret = encodeWif(hexToBytes(rawSecret))
            else throw new Error('Refusing to save: Bitcoin key must be a valid WIF or 64-hex secp256k1 scalar')
          } else if (chainFamily === 'solana') {
            if (!isValidSolanaSecret(rawSecret)) throw new Error('Refusing to save: Solana key must be a valid 64-byte Base58 keypair or 32-byte seed')
            canonicalSecret = solanaAccountFromSecret(rawSecret).secretKeyBase58
          } else if (chainFamily === 'tron') {
            if (!isValidSecp256k1Scalar(rawSecret)) throw new Error('Refusing to save: Tron private key must be 64 hex chars in valid secp256k1 scalar range')
            canonicalSecret = rawSecret.toLowerCase().replace(/^0x/, '')
          } else {
            if (!isValidSecp256k1Scalar(rawSecret)) throw new Error('Refusing to save: private key must be 64 hex chars in valid secp256k1 scalar range')
            canonicalSecret = `0x${rawSecret.toLowerCase().replace(/^0x/, '')}`
          }
        } else {
          const cleanPhrase = normalizeMnemonic(rawSecret); if (!validate(cleanPhrase)) throw new Error('Refusing to save: mnemonic phrase failed BIP-39 validation')
          canonicalSecret = cleanPhrase
        }

        const nowIso = new Date().toISOString()
        const cleanInputTags = sanitizeWalletTags(input.tags)
        const existingW = get().wallets.find((w) => getFamilyAddressKey(w.chainFamily ?? inferChainFamily(w), w.address) === familyKey)

        if (existingW) {
          const mergedChains = mergeChainsList(existingW.chains, input.chains, effectiveChain)
          const mergedBalances = mergeBalancesMaps(existingW.balances, input.balances, existingW.balance, existingW.chain, input.balance, effectiveChain)
          const mergedNotes = mergeNotes(existingW.notes, input.notes)
          const mergedTags = sanitizeWalletTags(mergeTags(existingW.tags, cleanInputTags))
          const encryptedRecord: EncryptedSecretRecord = await encryptSecret(canonicalSecret, activeMasterPassword)
          inMemorySecretMap.set(existingW.id, buildSecretPayload(existingW.id, canonicalSecret, wType, chainFamily))
          const defaultPath = defaultDerivationPathForFamily(chainFamily, wType, addressType, effectiveChain)
          const resolvedRunId = input.runId?.trim() || existingW.runId

          const updated: Wallet = {
            ...existingW,
            label: input.label || existingW.label,
            ...(resolvedRunId ? { runId: resolvedRunId } : {}),
            createdAt: existingW.createdAt || nowIso,
            updatedAt: nowIso,
            chains: mergedChains,
            balances: mergedBalances,
            hasSecret: true,
            ...(mergedNotes ? { notes: mergedNotes } : {}),
            ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
          }
          withAuthorizedLocalWalletWrite(() =>
            set((state) => ({
              wallets: state.wallets.map((w) => (w.id === existingW.id ? updated : w)),
              encryptedSecrets: { ...state.encryptedSecrets, [existingW.id]: encryptedRecord },
            })),
          )
          if (!input.skipRemoteSync) {
            void postRemoteAddress({ id: updated.id, label: updated.label, ...(updated.runId ? { runId: updated.runId } : {}), chain: updated.chain, address: updated.address, type: wType, tracked: false, ...(updated.tags?.length ? { tags: updated.tags } : {}), balance: updated.balance ?? null, actionType: effectiveActionType, autoSaveEnabled: isAuto ? liveToggle : true }).catch(() => {})
            void postRemoteSecret({ walletId: existingW.id, type: wType === 'key' ? (chainFamily === 'bitcoin' && isValidWif(canonicalSecret) ? 'wif' : 'key') : 'seed', secret: canonicalSecret, expectedAddress: cleanAddress, chainFamily, addressType, derivationPath: input.derivationPath?.trim() || defaultPath }).catch(() => {})
          }
          return updated
        }

        const id = input.id?.trim() || createWalletEntityId('wlt')
        const encryptedRecord: EncryptedSecretRecord = await encryptSecret(canonicalSecret, activeMasterPassword)
        inMemorySecretMap.set(id, buildSecretPayload(id, canonicalSecret, wType, chainFamily))
        const createdAtIso = input.createdAt && input.createdAt.trim() ? input.createdAt : nowIso
        const updatedAtIso = input.updatedAt && input.updatedAt.trim() ? input.updatedAt : nowIso
        const canonical = ensureCanonicalWalletLabel({ label: input.label, labelPrefix: input.labelPrefix, batchId: input.batchId, batchTag: input.batchTag, index: input.index, existingCount: get().wallets.length })
        const defaultPath = defaultDerivationPathForFamily(chainFamily, wType, addressType, effectiveChain)
        const initialChains = chainFamily === 'evm' ? (input.chains?.length ? mergeChainsList(input.chains, undefined, effectiveChain) : getAllEvmChainSlugs()) : [effectiveChain]
        const initialBalances = mergeBalancesMaps(input.balances, undefined, input.balance, effectiveChain)

        const newWallet: Wallet = toPublicWallet({
          id, label: canonical.label, batchId: canonical.batchId, batchTag: canonical.batchName,
          ...(input.runId?.trim() ? { runId: input.runId.trim() } : {}),
          chain: effectiveChain, chains: initialChains, chainFamily, ...(addressType ? { addressType } : {}),
          address: cleanAddress, derivationPath: input.derivationPath?.trim() || defaultPath, type: wType, createdAt: createdAtIso, updatedAt: updatedAtIso,
          hasSecret: true, exportedAt: null, verifiedRestore: false, ...(input.notes ? { notes: input.notes } : {}),
          ...(cleanInputTags.length > 0 ? { tags: cleanInputTags } : {}), ...(input.balance ? { balance: input.balance } : {}),
          balances: initialBalances,
          ...(input.isInternalBatch !== undefined ? { isInternalBatch: input.isInternalBatch } : {}),
          ...(input.isVaultRecovery !== undefined ? { isVaultRecovery: input.isVaultRecovery } : {}),
        }, true)

        withAuthorizedLocalWalletWrite(() =>
          set((state) => ({
            wallets: [newWallet, ...state.wallets],
            trackedAddresses: state.trackedAddresses.filter((t) => getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) !== familyKey),
            batches: upsertBatchRecord(state.batches, { batchId: canonical.batchId, batchName: canonical.batchName, secretType: wType, chainFamily, addressType, createdAt: createdAtIso, countDelta: 1 }),
            encryptedSecrets: { ...state.encryptedSecrets, [id]: encryptedRecord },
            lastPostBodyLog: buildSafeAddressPostBody({ id: newWallet.id, label: newWallet.label, ...(newWallet.runId ? { runId: newWallet.runId } : {}), chain: newWallet.chain, address: newWallet.address, type: wType, tracked: false, ...(newWallet.tags?.length ? { tags: newWallet.tags } : {}), balance: newWallet.balance ?? null, actionType: effectiveActionType, autoSaveEnabled: isAuto ? liveToggle : true }),
          })),
        )

        if (!input.skipRemoteSync) {
          try {
            await postRemoteAddress({ id: newWallet.id, label: newWallet.label, ...(newWallet.runId ? { runId: newWallet.runId } : {}), chain: newWallet.chain, address: newWallet.address, type: wType, tracked: false, ...(newWallet.tags?.length ? { tags: newWallet.tags } : {}), balance: newWallet.balance ?? null, actionType: effectiveActionType, autoSaveEnabled: isAuto ? liveToggle : true })
            void postRemoteSecret({ walletId: newWallet.id, type: wType === 'key' ? (chainFamily === 'bitcoin' && isValidWif(canonicalSecret) ? 'wif' : 'key') : 'seed', secret: canonicalSecret, expectedAddress: cleanAddress, chainFamily, addressType, derivationPath: input.derivationPath?.trim() || defaultPath }).catch(() => {})
            recordLastSyncAt()
            set({ syncStatus: 'online', syncError: null })
          } catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Write-through failed' }) }
        }
        return newWallet
      },

      addWatchAddress: async ({ label, chain, chainFamily: rawFamily, addressType: rawAddrType, address, batchTag, runId, track = false, trackedAt, balance, tags, listIds, note, contractType, chainTypes, seenIn, sourceWalletId, isInternalBatch, isVaultRecovery }): Promise<TrackedAddress> => {
        const cleanAddr = address.trim()
        const chainFamily = inferChainFamily({ chainFamily: rawFamily, chain, address: cleanAddr })
        const cleanChain = migrateWalletChainSlug({ chain, chainFamily, address: cleanAddr })
        const addressType = inferBitcoinAddressType({ chainFamily, chain: cleanChain, address: cleanAddr, addressType: rawAddrType })
        const familyKey = getFamilyAddressKey(chainFamily, cleanAddr)
        const nowIso = new Date().toISOString()
        const cleanTags = sanitizeWalletTags(tags)
        const resolvedTrackedAt = track ? (trackedAt ?? nowIso) : null
        const resolvedIsInternalBatch = isInternalBatch !== undefined ? isInternalBatch : !resolvedTrackedAt
        const resolvedIsVaultRecovery = Boolean(isVaultRecovery)

        const existingT = get().trackedAddresses.find((t) => getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) === familyKey)
        if (existingT) {
          const mergedChains = mergeChainsList(existingT.chains, undefined, cleanChain)
          const mergedBalances = mergeBalancesMaps(existingT.balances, undefined, balance, cleanChain)
          const mergedTags = sanitizeWalletTags(mergeTags(existingT.tags, cleanTags))
          const mergedNote = mergeNotes(existingT.note, note)
          const mergedChainTypes = mergeChainTypesMaps(existingT.chainTypes, chainTypes, existingT.contractType, existingT.chain, contractType, cleanChain)
          const updatedT: TrackedAddress = {
            ...existingT, createdAt: existingT.createdAt || nowIso, updatedAt: nowIso,
            ...(runId ? { runId } : {}),
            tracked: track || existingT.tracked,
            ...(track ? { trackedAt: existingT.trackedAt ?? nowIso } : {}),
            chains: mergedChains, balances: mergedBalances, ...(mergedTags.length ? { tags: mergedTags } : {}), ...(mergedNote ? { note: mergedNote } : {}),
            ...(listIds?.length ? { listIds: Array.from(new Set([...(existingT.listIds ?? []), ...listIds])) } : {}),
            ...(contractType ? { contractType } : {}),
            ...(Object.keys(mergedChainTypes).length > 0 ? { chainTypes: mergedChainTypes } : {}),
            ...(isInternalBatch !== undefined ? { isInternalBatch } : {}),
            ...(isVaultRecovery !== undefined ? { isVaultRecovery } : {}),
          }
          set((state) => ({ trackedAddresses: state.trackedAddresses.map((t) => (t.id === existingT.id ? updatedT : t)) }))
          return updatedT
        }

        const watchPath = `watch:${(batchTag ?? 'Watch').trim() || 'Watch'}`
        const initialChains = chainFamily === 'evm' ? getAllEvmChainSlugs() : [cleanChain]
        const initialChainTypes = mergeChainTypesMaps(chainTypes, undefined, contractType, cleanChain)
        const nextT: TrackedAddress = {
          id: createWalletEntityId('trk'), label: label.trim() || `A-Watch-${cleanAddr.slice(0, 6)}`, chain: cleanChain, chains: initialChains,
          chainFamily, ...(addressType ? { addressType } : {}), address: cleanAddr, type: 'watch', derivationPath: watchPath,
          ...(runId ? { runId } : {}),
          ...(sourceWalletId ? { sourceWalletId } : {}), tracked: track, ...(resolvedTrackedAt ? { trackedAt: resolvedTrackedAt } : {}),
          isInternalBatch: resolvedIsInternalBatch, isVaultRecovery: resolvedIsVaultRecovery,
          createdAt: nowIso, updatedAt: nowIso,
          ...(cleanTags.length ? { tags: cleanTags } : {}), ...(listIds?.length ? { listIds } : {}), ...(note ? { note } : {}),
          ...(contractType ? { contractType } : {}), ...(Object.keys(initialChainTypes).length > 0 ? { chainTypes: initialChainTypes } : {}),
          ...(seenIn?.length ? { seenIn } : {}), ...(balance ? { balance, balances: { [cleanChain]: balance } } : {}),
        }
        set((state) => ({ trackedAddresses: [nextT, ...state.trackedAddresses], lastPostBodyLog: buildSafeAddressPostBody({ id: nextT.id, label: nextT.label, ...(nextT.runId ? { runId: nextT.runId } : {}), chain: nextT.chain, address: nextT.address, type: 'watch', tracked: nextT.tracked, ...(nextT.trackedAt ? { trackedAt: nextT.trackedAt } : {}), tags: nextT.tags, listIds: nextT.listIds, note: nextT.note, contractType: nextT.contractType, chainTypes: nextT.chainTypes, seenIn: nextT.seenIn, balance: nextT.balance ?? null }) }))
        try { await postRemoteAddress({ id: nextT.id, label: nextT.label, ...(nextT.runId ? { runId: nextT.runId } : {}), chain: nextT.chain, address: nextT.address, type: 'watch', tracked: nextT.tracked, ...(nextT.trackedAt ? { trackedAt: nextT.trackedAt } : {}), isInternalBatch: nextT.isInternalBatch, isVaultRecovery: nextT.isVaultRecovery, tags: nextT.tags, listIds: nextT.listIds, note: nextT.note, contractType: nextT.contractType, chainTypes: nextT.chainTypes, seenIn: nextT.seenIn, balance: nextT.balance ?? null }); recordLastSyncAt(); set({ syncStatus: 'online', syncError: null }) }
        catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline watch save' }) }
        return nextT
      },

      addWatchAddressesBulk: async (items: readonly WatchlistBulkItemInput[], options): Promise<WatchlistBulkSaveResult> => {
        return executeWatchlistBulkChunked({
          items,
          getTrackedAddresses: () => get().trackedAddresses,
          commitChunkToStore: (nextTrackedAddresses, succeeded, errorMsg) => {
            if (succeeded) recordLastSyncAt()
            set({
              trackedAddresses: nextTrackedAddresses,
              syncStatus: succeeded ? 'online' : 'offline',
              syncError: succeeded ? null : (errorMsg ?? 'Offline bulk watch save'),
            })
          },
          chunkSize: options?.chunkSize,
          enforceCap: options?.enforceCap,
          maxCap: options?.maxCap,
          customFetch: options?.customFetch,
          onProgress: options?.onProgress,
        })
      },

      updateWalletLabel: async (id: string, label: string): Promise<void> => {
        const cleanLabel = label.trim(); if (!cleanLabel) return
        const nowIso = new Date().toISOString()
        set((state) => ({
          wallets: state.wallets.map((w) => (w.id === id ? { ...w, label: cleanLabel, updatedAt: nowIso } : w)),
          trackedAddresses: state.trackedAddresses.map((t) => (t.id === id ? { ...t, label: cleanLabel, updatedAt: nowIso } : t)),
        }))
        try { await patchRemoteAddress({ id, label: cleanLabel }); recordLastSyncAt(); set({ syncStatus: 'online', syncError: null }) }
        catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline edit cached' }) }
      },

      updateWalletTags: async (id: string, tags: string[]): Promise<void> => {
        const cleanTags = sanitizeWalletTags(tags)
        const nowIso = new Date().toISOString()
        let targetAddr = '', targetChain = '', targetFamily: ChainFamily = 'evm'
        const stateBefore = get()
        const matchW = stateBefore.wallets.find((w) => w.id === id)
        const matchT = stateBefore.trackedAddresses.find((t) => t.id === id)
        if (matchW) { targetAddr = matchW.address; targetChain = matchW.chain; targetFamily = matchW.chainFamily }
        else if (matchT) { targetAddr = matchT.address; targetChain = matchT.chain; targetFamily = matchT.chainFamily ?? inferChainFamily(matchT) }
        const familyKey = targetAddr ? getFamilyAddressKey(targetFamily, targetAddr) : ''

        set((state) => ({
          wallets: state.wallets.map((w) => {
            if (w.id === id || (familyKey && getFamilyAddressKey(w.chainFamily, w.address) === familyKey)) {
              const next: Wallet = { ...w, updatedAt: nowIso, tags: cleanTags }
              if (cleanTags.length === 0) delete next.tags
              return next
            }
            return w
          }),
          trackedAddresses: state.trackedAddresses.map((t) => {
            if (t.id === id || (familyKey && getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) === familyKey)) {
              const next: TrackedAddress = { ...t, updatedAt: nowIso, tags: cleanTags }
              if (cleanTags.length === 0) delete next.tags
              return next
            }
            return t
          }),
        }))
        try {
          await patchRemoteAddress({ id, ...(targetChain ? { chain: targetChain } : {}), ...(targetAddr ? { address: targetAddr } : {}), tags: cleanTags, replaceTags: true })
          recordLastSyncAt(); set({ syncStatus: 'online', syncError: null })
        } catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline tags edit cached' }) }
      },

      updateAddressBalance: async ({ id, chain, address, label, balance }): Promise<RemoteAddressDto | null> => {
        const cleanChain = normalizeChainSlug(chain, undefined, address), cleanAddr = address.trim().toLowerCase()
        const nowIso = new Date().toISOString()
        let targetId = id?.trim() || '', targetLabel = label?.trim() || ''
        set((state) => ({
          wallets: state.wallets.map((w) => {
            if (w.id === targetId || w.address.trim().toLowerCase() === cleanAddr) {
              if (!targetId) targetId = w.id; if (!targetLabel) targetLabel = w.label
              const nextBalances = mergePerChainBalancesMap(w.balances, cleanChain, balance, w.balance, w.chain)
              return { ...w, updatedAt: nowIso, balance: applyLocalBalanceSnapshot(w.balance, balance), balances: nextBalances }
            }
            return w
          }),
          trackedAddresses: state.trackedAddresses.map((t) => {
            if (t.id === targetId || t.address.trim().toLowerCase() === cleanAddr) {
              if (!targetId) targetId = t.id; if (!targetLabel) targetLabel = t.label
              const nextBalances = mergePerChainBalancesMap(t.balances, cleanChain, balance, t.balance, t.chain)
              return { ...t, updatedAt: nowIso, balance: applyLocalBalanceSnapshot(t.balance, balance), balances: nextBalances }
            }
            return t
          }),
        }))
        try {
          const dto = await getStorageBackend().updateBalance({ id: targetId || createWalletEntityId('wlt'), chain: cleanChain, address: address.trim(), ...(targetLabel ? { label: targetLabel } : {}), balance })
          recordLastSyncAt(); set({ syncStatus: 'online', syncError: null }); return dto
        } catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline balance cached' }); return null }
      },

      setWalletChainType: ({ address, chainFamily, chain, contractType }): void => {
        const familyKey = getFamilyAddressKey(chainFamily, address)
        const cleanChain = normalizeChainSlug(chain, undefined, address)
        set((state) => ({
          wallets: state.wallets.map((w) => (getFamilyAddressKey(w.chainFamily, w.address) === familyKey ? { ...w, chainTypes: { ...(w.chainTypes ?? {}), [cleanChain]: contractType } } : w)),
          trackedAddresses: state.trackedAddresses.map((t) => (getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) === familyKey ? { ...t, contractType, chainTypes: { ...(t.chainTypes ?? {}), [cleanChain]: contractType } } : t)),
        }))
      },

      removeWallet: (id: string): void => {
        const found = get().wallets.find((w) => w.id === id)
        inMemorySecretMap.delete(id)
        set((state) => { const nextEnc = { ...state.encryptedSecrets }; delete nextEnc[id]; return { wallets: state.wallets.filter((w) => w.id !== id), encryptedSecrets: nextEnc } })
        void deleteRemoteAddress(id, found?.address).catch((err: unknown) => set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline delete' }))
      },

      softDeleteBulk: (walletIds: string[], trackedIds: string[], options?: { skipRemote?: boolean }): SoftDeletedWalletBatch => {
        const wSet = new Set(walletIds), tSet = new Set(trackedIds), state = get()
        const removedAddrSet = new Set<string>()
        for (const w of state.wallets) { if (wSet.has(w.id)) removedAddrSet.add(w.address.trim().toLowerCase()) }
        for (const t of state.trackedAddresses) { if (tSet.has(t.id)) removedAddrSet.add(t.address.trim().toLowerCase()) }
        const removedWallets = state.wallets.filter((w) => wSet.has(w.id) || removedAddrSet.has(w.address.trim().toLowerCase()))
        const removedTracked = state.trackedAddresses.filter((t) => tSet.has(t.id) || removedAddrSet.has(t.address.trim().toLowerCase()))
        const removedEnc: Record<string, EncryptedSecretRecord> = {}, removedRam: Record<string, WalletSecretPayload> = {}, nextEnc = { ...state.encryptedSecrets }
        for (const w of removedWallets) {
          if (nextEnc[w.id]) { removedEnc[w.id] = nextEnc[w.id]; delete nextEnc[w.id] }
          const ram = inMemorySecretMap.get(w.id); if (ram) { removedRam[w.id] = { ...ram }; inMemorySecretMap.delete(w.id) }
        }
        set({
          wallets: state.wallets.filter((w) => !wSet.has(w.id) && !removedAddrSet.has(w.address.trim().toLowerCase())),
          trackedAddresses: state.trackedAddresses.filter((t) => !tSet.has(t.id) && !removedAddrSet.has(t.address.trim().toLowerCase())),
          encryptedSecrets: nextEnc,
        })
        if (!options?.skipRemote) {
          const allIds = Array.from(new Set([...walletIds, ...trackedIds, ...removedWallets.map((w) => w.id), ...removedTracked.map((t) => t.id)]))
          const allAddrs = Array.from(new Set([...removedWallets.map((w) => w.address), ...removedTracked.map((t) => t.address)]))
          void (async () => {
            try {
              const total = Math.max(allIds.length, allAddrs.length)
              for (let i = 0; i < total; i += 500) {
                const chunkIds = allIds.slice(i, i + 500), chunkAddrs = allAddrs.slice(i, i + 500)
                await fetch('/api/addresses/bulk-delete', {
                  method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...(chunkIds.length > 0 ? { ids: chunkIds } : {}), ...(chunkAddrs.length > 0 ? { addresses: chunkAddrs } : {}) }),
                })
              }
              recordLastSyncAt(); set({ syncStatus: 'online', syncError: null })
            } catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline bulk delete' }) }
          })()
        }
        return { wallets: removedWallets, trackedAddresses: removedTracked, encryptedSecrets: removedEnc, ramSecrets: removedRam }
      },

      restoreSoftDeletedBulk: async (snapshot: SoftDeletedWalletBatch): Promise<void> => {
        for (const [id, ram] of Object.entries(snapshot.ramSecrets)) inMemorySecretMap.set(id, ram)
        withAuthorizedLocalWalletWrite(() =>
          set((state) => {
            const nextEnc = { ...state.encryptedSecrets, ...snapshot.encryptedSecrets }, existingWIds = new Set(state.wallets.map((w) => w.id)), existingTIds = new Set(state.trackedAddresses.map((t) => t.id))
            return { encryptedSecrets: nextEnc, wallets: [...snapshot.wallets.filter((w) => !existingWIds.has(w.id)).map((w) => toPublicWallet(w, Boolean(nextEnc[w.id]))), ...state.wallets], trackedAddresses: [...snapshot.trackedAddresses.filter((t) => !existingTIds.has(t.id)), ...state.trackedAddresses] }
          }),
        )
        try {
          await Promise.all([...snapshot.wallets.map((w) => postRemoteAddress({ id: w.id, label: w.label, ...(w.runId ? { runId: w.runId } : {}), chain: w.chain, address: w.address, tracked: false, balance: w.balance ?? null, actionType: 'manual-save' })), ...snapshot.trackedAddresses.map((t) => postRemoteAddress({ id: t.id, label: t.label, ...(t.runId ? { runId: t.runId } : {}), chain: t.chain, address: t.address, tracked: t.tracked, ...(t.trackedAt ? { trackedAt: t.trackedAt } : {}), balance: t.balance ?? null, actionType: 'manual-save' }))])
          recordLastSyncAt(); set({ syncStatus: 'online', syncError: null })
        } catch (err: unknown) { set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline restore' }) }
      },

      toggleTrackedAddress: (input): void => {
        const cleanAddr = input.address.trim().toLowerCase(), cleanChain = normalizeChainSlug(input.chain, undefined, input.address)
        const existing = get().trackedAddresses.find((t) => t.address.toLowerCase() === cleanAddr && t.chain === cleanChain)
        const nowIso = new Date().toISOString()
        const matchingWallet = get().wallets.find((w) => w.address.toLowerCase() === cleanAddr && (w.chain === cleanChain || w.chains?.includes(cleanChain)))
        const isInternalBatch = input.isInternalBatch ?? false
        const isVaultRecovery = input.isVaultRecovery ?? Boolean(matchingWallet?.isVaultRecovery)
        if (existing) {
          if (existing.tracked) {
            set((state) => ({ trackedAddresses: state.trackedAddresses.map((t) => (t.id === existing.id ? { ...t, tracked: false, trackedAt: null, updatedAt: nowIso } : t)) }))
            void patchRemoteAddress({ id: existing.id, tracked: false, trackedAt: null }).catch(() => set({ syncStatus: 'offline' }))
          } else {
            set((state) => ({ trackedAddresses: state.trackedAddresses.map((t) => (t.id === existing.id ? { ...t, tracked: true, trackedAt: nowIso, isInternalBatch, isVaultRecovery, updatedAt: nowIso } : t)) }))
            void patchRemoteAddress({ id: existing.id, tracked: true, trackedAt: nowIso, isInternalBatch, isVaultRecovery }).catch(() => set({ syncStatus: 'offline' }))
          }
          return
        }
        const chainFamily = inferChainFamily({ chain: cleanChain, address: input.address })
        const addressType = inferBitcoinAddressType({ chainFamily, chain: cleanChain, address: input.address })
        const nextT: TrackedAddress = {
          id: createWalletEntityId('trk'), label: input.label.trim(), chain: cleanChain, chainFamily,
          ...(addressType ? { addressType } : {}), address: input.address.trim(), type: 'watch',
          derivationPath: input.derivationPath, derivationIndex: input.derivationIndex,
          sourceWalletId: input.sourceWalletId ?? matchingWallet?.id,
          ...(input.runId ? { runId: input.runId } : {}),
          tracked: true, trackedAt: nowIso, isInternalBatch, isVaultRecovery,
          createdAt: nowIso, updatedAt: nowIso,
        }
        set((state) => ({ trackedAddresses: [nextT, ...state.trackedAddresses], lastPostBodyLog: buildSafeAddressPostBody({ id: nextT.id, label: nextT.label, ...(nextT.runId ? { runId: nextT.runId } : {}), chain: nextT.chain, address: nextT.address, tracked: true, trackedAt: nowIso, isInternalBatch, isVaultRecovery, actionType: 'manual-save' }) }))
        void postRemoteAddress({ id: nextT.id, label: nextT.label, ...(nextT.runId ? { runId: nextT.runId } : {}), chain: nextT.chain, address: nextT.address, tracked: true, trackedAt: nowIso, isInternalBatch, isVaultRecovery, actionType: 'manual-save' }).then(() => { recordLastSyncAt(); set({ syncStatus: 'online', syncError: null }) }).catch((err: unknown) => set({ syncStatus: 'offline', syncError: err instanceof Error ? err.message : 'Offline track' }))
      },

      removeTrackedAddress: (id: string): void => {
        const found = get().trackedAddresses.find((t) => t.id === id)
        set((state) => ({ trackedAddresses: state.trackedAddresses.filter((t) => t.id !== id) }))
        void deleteRemoteAddress(id, found?.address).catch(() => set({ syncStatus: 'offline' }))
      },

      untrackWatchlistIds: async (ids: readonly string[]): Promise<number> => {
        const idSet = new Set(ids), nowIso = new Date().toISOString()
        set((state) => ({
          trackedAddresses: state.trackedAddresses.map((t) => (idSet.has(t.id) ? { ...t, tracked: false, trackedAt: null, updatedAt: nowIso } : t)),
        }))
        for (let i = 0; i < ids.length; i += 200) {
          const chunk = ids.slice(i, i + 200)
          await Promise.all(chunk.map((id) => patchRemoteAddress({ id, tracked: false, trackedAt: null }).catch(() => {})))
        }
        return ids.length
      },

      markBackupExported: (batchId?: string): string => {
        const nowIso = recordBackupExportedNow()
        set((state) => ({
          batches: state.batches.map((b) => (!batchId || b.id === batchId || b.name === batchId ? { ...b, backupStatus: 'exported', exportedAt: nowIso } : b)),
          wallets: state.wallets.map((w) => (w.hasSecret && (!batchId || w.batchId === batchId || w.batchTag === batchId) ? { ...w, exportedAt: nowIso } : w)),
        }))
        return nowIso
      },

      setWalletVerifiedRestore: (walletId: string, verified: boolean): void => {
        set((state) => ({ wallets: state.wallets.map((w) => (w.id === walletId ? { ...w, verifiedRestore: verified } : w)) }))
      },

      addCustomChain: (c): void => {
        const id = c.id.trim().toLowerCase().replace(/\s+/g, '-'), nextChains: ChainConfig[] = [...get().customChains.filter((x) => x.id !== id), { ...c, id, family: 'evm', isCustom: true }], nextRpcUrls: ChainRpcMap = { ...get().rpcUrls, [id]: (c.rpcUrls?.length ? c.rpcUrls.join('\n') : c.defaultRpcUrl).trim() }
        set({ customChains: nextChains, rpcUrls: nextRpcUrls }); void putRemoteSettings({ customChains: nextChains, rpcUrls: nextRpcUrls, tokens: get().tokens }).catch(() => set({ syncStatus: 'offline' }))
      },
      removeCustomChain: (id: string): void => { const nextChains = get().customChains.filter((c) => c.id !== id); set({ customChains: nextChains }); void putRemoteSettings({ customChains: nextChains, rpcUrls: get().rpcUrls, tokens: get().tokens }).catch(() => set({ syncStatus: 'offline' })) },
      addToken: (t): void => {
        const clean = t.contractAddress.trim().toLowerCase(), nextTokens: Erc20TokenConfig[] = [...get().tokens.filter((x) => !(x.chain === t.chain && x.contractAddress.toLowerCase() === clean)), { ...t, id: createWalletEntityId('tok') }]
        set({ tokens: nextTokens }); void putRemoteSettings({ customChains: get().customChains, rpcUrls: get().rpcUrls, tokens: nextTokens }).catch(() => set({ syncStatus: 'offline' }))
      },
      removeToken: (id: string): void => { const nextTokens = get().tokens.filter((t) => t.id !== id); set({ tokens: nextTokens }); void putRemoteSettings({ customChains: get().customChains, rpcUrls: get().rpcUrls, tokens: get().tokens }).catch(() => set({ syncStatus: 'offline' })) },

      importBackup: async (payload: VaultBackupPayload, mode: 'merge' | 'replace', masterPassword: string): Promise<void> => {
        const effectivePassword = masterPassword.trim() || DEFAULT_VAULT_PASSWORD
        if (payload.encryptedVault.vaultVerifier && !(await verifyMasterPassword(payload.encryptedVault.vaultVerifier, effectivePassword))) throw new Error('Master password does not match backup vault ciphertext')
        const mergedSecrets = mode === 'replace' ? { ...payload.encryptedVault.encryptedSecrets } : { ...get().encryptedSecrets, ...payload.encryptedVault.encryptedSecrets }
        const incomingWallets = payload.wallets.map((w) => toPublicWallet(w, Boolean(mergedSecrets[w.id]))), walletLookup = new Map(incomingWallets.map((w) => [w.id, w]))
        for (const [wId, rec] of Object.entries(mergedSecrets)) { try { const plain = await decryptSecret(rec, effectivePassword); const w = walletLookup.get(wId); inMemorySecretMap.set(wId, buildSecretPayload(wId, plain, w?.type, w?.chainFamily)) } catch {} }
        activeMasterPassword = effectivePassword
        withAuthorizedLocalWalletWrite(() =>
          set((state) => ({ wallets: mode === 'replace' ? incomingWallets : [...incomingWallets.filter((pw) => !state.wallets.some((sw) => sw.id === pw.id)), ...state.wallets], trackedAddresses: mode === 'replace' ? payload.trackedAddresses : [...payload.trackedAddresses.filter((pt) => !state.trackedAddresses.some((st) => st.id === pt.id)), ...state.trackedAddresses], customChains: mode === 'replace' ? payload.customChains : [...state.customChains, ...payload.customChains], tokens: mode === 'replace' ? payload.tokens : [...state.tokens, ...payload.tokens], rpcUrls: mergeAllStoredRpcMapWithDefaults(mode === 'replace' ? payload.rpcUrls : { ...state.rpcUrls, ...payload.rpcUrls }, state.customChains), encryptedSecrets: mergedSecrets, vaultVerifier: payload.encryptedVault.vaultVerifier ?? state.vaultVerifier, isUnlocked: true })),
        )
      },

      revealSecret: (id: string): WalletSecretPayload | null => { if (!get().isUnlocked) return null; const entry = inMemorySecretMap.get(id); return entry ? { ...entry } : null },
      clearSecrets: (): void => { inMemorySecretMap.clear() },
      removeLocalSecrets: (walletIds: string[]): void => {
        const idSet = new Set(walletIds)
        for (const id of idSet) inMemorySecretMap.delete(id)
        set((state) => {
          const nextEnc = { ...state.encryptedSecrets }
          for (const id of idSet) delete nextEnc[id]
          return { encryptedSecrets: nextEnc }
        })
      },
      setRpcUrl: (chain: string, url: string): void => { const slug = normalizeChainSlug(chain), nextRpcUrls = { ...get().rpcUrls, [slug]: url.trim() }; set({ rpcUrls: nextRpcUrls }); void putRemoteSettings({ customChains: get().customChains, rpcUrls: nextRpcUrls, tokens: get().tokens }).catch(() => set({ syncStatus: 'offline' })) },
      resetRpcUrls: (): void => { const defaults = getDefaultRpcUrls(); set({ rpcUrls: defaults }); void putRemoteSettings({ customChains: get().customChains, rpcUrls: defaults, tokens: get().tokens }).catch(() => set({ syncStatus: 'offline' })) },
      }
    },
    {
      name: WALLET_STORAGE_KEY, storage: createJSONStorage(() => ledgerlyLocalStorage),
      partialize: (state) => ({
        wallets: state.wallets.map((w): PersistedWalletRecord => {
          const { chains: _chains, ...rest } = w
          return { ...rest, chain: migrateWalletChainSlug(w), chainFamily: inferChainFamily(w), type: inferWalletType(w), hasSecret: Boolean(state.encryptedSecrets[w.id]), encryptedSecret: null }
        }),
        trackedAddresses: state.trackedAddresses.map((t) => {
          const { chains: _chains, ...rest } = t
          return { ...rest, chain: migrateWalletChainSlug(t), chainFamily: inferChainFamily(t) }
        }),
        batches: state.batches.map((b) => ({ ...b, chainFamily: b.chainFamily ?? 'evm' })),
        customChains: state.customChains, tokens: state.tokens, encryptedSecrets: state.encryptedSecrets,
        vaultVerifier: state.vaultVerifier, hasUploadedInitialLocal: state.hasUploadedInitialLocal,
        lastPostBodyLog: null, rpcUrls: state.rpcUrls,
      }),
      merge: (persisted, current) => {
        const isObj = typeof persisted === 'object' && persisted !== null
        const persistedWallets: PersistedWalletRecord[] = isObj && 'wallets' in persisted && Array.isArray(persisted.wallets) ? persisted.wallets : []
        const persistedTracked: TrackedAddress[] = isObj && 'trackedAddresses' in persisted && Array.isArray(persisted.trackedAddresses) ? persisted.trackedAddresses : []
        const persistedBatches: WalletBatchRecord[] = isObj && 'batches' in persisted && Array.isArray(persisted.batches) ? persisted.batches : []
        const persistedCustomChains: ChainConfig[] = isObj && 'customChains' in persisted && Array.isArray(persisted.customChains) ? persisted.customChains : []
        const persistedTokens: Erc20TokenConfig[] = isObj && 'tokens' in persisted && Array.isArray(persisted.tokens) ? persisted.tokens : []
        const persistedEnc: Record<string, EncryptedSecretRecord> = isObj && 'encryptedSecrets' in persisted && typeof persisted.encryptedSecrets === 'object' && persisted.encryptedSecrets !== null ? { ...persisted.encryptedSecrets } : {}
        const rawVerifier = isObj && 'vaultVerifier' in persisted ? persisted.vaultVerifier : null
        const persistedVerifier: EncryptedSecretRecord | null = typeof rawVerifier === 'object' && rawVerifier !== null && 'version' in rawVerifier && rawVerifier.version === 1 && 'algorithm' in rawVerifier && rawVerifier.algorithm === 'AES-GCM' && 'kdf' in rawVerifier && rawVerifier.kdf === 'PBKDF2-SHA256' && 'iterations' in rawVerifier && typeof rawVerifier.iterations === 'number' && 'salt' in rawVerifier && typeof rawVerifier.salt === 'string' && 'iv' in rawVerifier && typeof rawVerifier.iv === 'string' && 'ciphertext' in rawVerifier && typeof rawVerifier.ciphertext === 'string' ? { version: 1, algorithm: 'AES-GCM', kdf: 'PBKDF2-SHA256', iterations: rawVerifier.iterations, salt: rawVerifier.salt, iv: rawVerifier.iv, ciphertext: rawVerifier.ciphertext } : null
        const persistedUploaded = isObj && 'hasUploadedInitialLocal' in persisted && Boolean(persisted.hasUploadedInitialLocal)
        const rawRpc = isObj && 'rpcUrls' in persisted && typeof persisted.rpcUrls === 'object' && persisted.rpcUrls !== null ? persisted.rpcUrls : null
        const persistedRpcUrls: ChainRpcMap | undefined = rawRpc ? Object.fromEntries(Object.entries(rawRpc).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : undefined

        const enc: Record<string, EncryptedSecretRecord> = { ...persistedEnc }
        for (const w of persistedWallets) {
          if (w.encryptedSecret && !enc[w.id]) enc[w.id] = w.encryptedSecret
        }
        const rawWallets = persistedWallets.map((w) => toPublicWallet(w, Boolean(enc[w.id])))
        const rawTracked = persistedTracked.map((t) => {
          const cf = inferChainFamily(t), chainSlug = migrateWalletChainSlug({ ...t, chainFamily: cf }), at = inferBitcoinAddressType({ ...t, chain: chainSlug, chainFamily: cf })
          const balances = t.balance ? mergePerChainBalancesMap(t.balances, chainSlug, t.balance, t.balance, chainSlug) : t.balances
          return { ...t, chain: chainSlug, chainFamily: cf, ...(at ? { addressType: at } : {}), ...(balances ? { balances } : {}) }
        })
        const hydratedWallets = migrateWalletsList(rawWallets).merged
        const hydratedTracked = migrateTrackedAddressesList(rawTracked).merged
        const hydratedBatches = persistedBatches.map((b) => ({ ...b, chainFamily: b.chainFamily ?? 'evm' }))
        if (typeof window !== 'undefined' && !persistedVerifier) {
          void Promise.all(Object.entries(enc).map(async ([wId, rec]) => { try { const plain = await decryptSecret(rec, DEFAULT_VAULT_PASSWORD); const hw = hydratedWallets.find((x) => x.id === wId); inMemorySecretMap.set(wId, buildSecretPayload(wId, plain, hw?.type, hw?.chainFamily)) } catch {} }))
        }
        return { ...current, wallets: hydratedWallets, trackedAddresses: hydratedTracked, batches: hydratedBatches, customChains: persistedCustomChains, tokens: persistedTokens.length > 0 ? persistedTokens : [...DEFAULT_PRELOADED_TOKENS], encryptedSecrets: enc, vaultVerifier: persistedVerifier, hasUploadedInitialLocal: persistedUploaded, lastPostBodyLog: null, isUnlocked: true, rpcUrls: mergeAllStoredRpcMapWithDefaults(persistedRpcUrls, persistedCustomChains) }
      },
    }
  )
)

export const selectWallets = (state: WalletStoreState): Wallet[] => state.wallets
export const selectTrackedAddresses = (state: WalletStoreState): TrackedAddress[] => state.trackedAddresses
export const selectBatches = (state: WalletStoreState): WalletBatchRecord[] => state.batches
export const selectCustomChains = (state: WalletStoreState): ChainConfig[] => state.customChains
export const selectTokens = (state: WalletStoreState): Erc20TokenConfig[] => state.tokens
export const selectRpcUrls = (state: WalletStoreState): ChainRpcMap => state.rpcUrls

export const getLocalSecretForWallet = async (walletId: string): Promise<string | null> => {
  const inMem = inMemorySecretMap.get(walletId)
  if (inMem?.secret) return inMem.secret
  const enc = useWalletStore.getState().encryptedSecrets[walletId]
  if (!enc) return null
  try {
    return await decryptSecret(enc, activeMasterPassword || DEFAULT_VAULT_PASSWORD)
  } catch {
    return null
  }
}
