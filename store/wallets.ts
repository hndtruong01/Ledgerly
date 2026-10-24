// store/wallets.ts — Zustand store for Ledgerly with MongoDB address & settings sync, localStorage cache, and WebCrypto vault

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { normalizeMnemonic, validate } from '@/lib/bip39'
import { DEFAULT_DERIVATION_PATH } from '@/lib/derive'
import { getDefaultRpcUrls, mergeAllStoredRpcMapWithDefaults } from '@/lib/rpc'
import { LEDGERLY_STORAGE_KEY, ledgerlyLocalStorage } from '@/lib/storage'
import {
  buildSafeAddressPostBody,
  deleteRemoteAddress,
  fetchRemoteAddresses,
  fetchRemoteSettings,
  patchRemoteAddress,
  postRemoteAddress,
  putRemoteSettings,
} from '@/lib/sync'
import {
  createVaultVerifier,
  decryptSecret,
  encryptSecret,
  verifyMasterPassword,
} from '@/lib/vault'
import type {
  ChainConfig,
  ChainRpcMap,
  CreateWalletInput,
  EncryptedSecretRecord,
  Erc20TokenConfig,
  PersistedWalletRecord,
  TrackedAddress,
  VaultBackupPayload,
  Wallet,
  WalletSecretPayload,
  WalletStoreState,
} from '@/types/wallet'

export const WALLET_STORAGE_KEY = LEDGERLY_STORAGE_KEY

const inMemorySecretMap = new Map<string, WalletSecretPayload>()
let activeMasterPassword: string | null = 'ledgerly-unlocked-vault-key'

const toPublicWallet = (wallet: Wallet, hasEncrypted: boolean): Wallet => ({
  id: wallet.id,
  label: wallet.label,
  ...(wallet.batchTag ? { batchTag: wallet.batchTag } : {}),
  chain: wallet.chain,
  address: wallet.address,
  derivationPath: wallet.derivationPath || DEFAULT_DERIVATION_PATH,
  createdAt: wallet.createdAt,
  hasSecret: hasEncrypted || inMemorySecretMap.has(wallet.id),
})

const createId = (prefix: string): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`

export const DEFAULT_PRELOADED_TOKENS: Erc20TokenConfig[] = [
  {
    id: 'tok_usdt_ethereum',
    chain: 'ethereum',
    contractAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    symbol: 'USDT',
    decimals: 6,
    name: 'Tether USD',
  },
  {
    id: 'tok_usdc_ethereum',
    chain: 'ethereum',
    contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    symbol: 'USDC',
    decimals: 6,
    name: 'USD Coin',
  },
]

export const useWalletStore = create<WalletStoreState>()(
  persist(
    (set, get) => ({
      wallets: [],
      trackedAddresses: [],
      customChains: [],
      tokens: [...DEFAULT_PRELOADED_TOKENS],
      encryptedSecrets: {},
      vaultVerifier: null,
      isUnlocked: true,
      syncStatus: 'offline',
      syncError: null,
      hasUploadedInitialLocal: false,
      lastPostBodyLog: null,
      rpcUrls: getDefaultRpcUrls(),

      setupMasterPassword: async (password: string): Promise<void> => {
        const clean = password.trim()
        if (clean.length < 8) {
          throw new Error('Master password must be at least 8 characters')
        }
        const verifier = await createVaultVerifier(clean)
        activeMasterPassword = clean
        set({ vaultVerifier: verifier, isUnlocked: true })
        await get().syncWithMongo()
      },

      unlockVault: async (password: string): Promise<boolean> => {
        const verifier = get().vaultVerifier
        if (!verifier || !(await verifyMasterPassword(verifier, password))) {
          return false
        }
        activeMasterPassword = password
        const decrypted = await Promise.all(
          Object.entries(get().encryptedSecrets).map(async ([id, rec]) => {
            try {
              return [id, await decryptSecret(rec, password)] as const
            } catch {
              return [id, null] as const
            }
          })
        )
        inMemorySecretMap.clear()
        for (const [id, plain] of decrypted) {
          if (plain) {
            inMemorySecretMap.set(id, { id, secret: plain, seedPhrase: plain })
          }
        }
        set((state) => ({
          isUnlocked: true,
          wallets: state.wallets.map((w) =>
            toPublicWallet(w, Boolean(state.encryptedSecrets[w.id]))
          ),
        }))
        await get().syncWithMongo()
        return true
      },

      lockVault: (): void => {
        // Vault lock removed: retain unlocked state
        set({ isUnlocked: true })
      },

      uploadLocalAddressesOnce: async (): Promise<void> => {
        const { wallets, trackedAddresses } = get()
        const allItems = [
          ...wallets.map((w) => ({
            id: w.id,
            label: w.label,
            chain: w.chain,
            address: w.address,
            tracked: false,
          })),
          ...trackedAddresses.map((t) => ({
            id: t.id,
            label: t.label,
            chain: t.chain,
            address: t.address,
            tracked: t.tracked,
          })),
        ]
        await Promise.all(
          allItems.map(async (item) => {
            const { requestBodyJson } = await postRemoteAddress(item)
            set({ lastPostBodyLog: requestBodyJson })
          })
        )
        set({ hasUploadedInitialLocal: true })
      },

      syncWithMongo: async (): Promise<void> => {
        set({ syncStatus: 'syncing', syncError: null })
        try {
          if (!get().hasUploadedInitialLocal) {
            await get().uploadLocalAddressesOnce()
          }
          const [remoteDocs, remoteSettings] = await Promise.all([
            fetchRemoteAddresses(),
            fetchRemoteSettings(),
          ])
          set((state) => {
            const localMap = new Map(state.wallets.map((w) => [w.id, w]))
            const nextWallets: Wallet[] = [...state.wallets]
            const nextTracked: TrackedAddress[] = []
            for (const doc of remoteDocs) {
              const existingW = localMap.get(doc.id)
              if (existingW || state.encryptedSecrets[doc.id]) {
                const idx = nextWallets.findIndex((w) => w.id === doc.id)
                const mergedW = toPublicWallet(
                  {
                    id: doc.id,
                    label: doc.label,
                    batchTag: existingW?.batchTag,
                    chain: doc.chain,
                    address: doc.address,
                    derivationPath:
                      existingW?.derivationPath ?? DEFAULT_DERIVATION_PATH,
                    createdAt: doc.createdAt,
                    hasSecret: Boolean(state.encryptedSecrets[doc.id]),
                  },
                  Boolean(state.encryptedSecrets[doc.id])
                )
                if (idx >= 0) nextWallets[idx] = mergedW
                else nextWallets.push(mergedW)
              } else {
                nextTracked.push({
                  id: doc.id,
                  label: doc.label,
                  chain: doc.chain,
                  address: doc.address,
                  tracked: doc.tracked,
                  createdAt: doc.createdAt,
                })
              }
            }
            return {
              wallets: nextWallets,
              trackedAddresses: nextTracked,
              customChains:
                remoteSettings.customChains.length > 0
                  ? remoteSettings.customChains
                  : state.customChains,
              rpcUrls: mergeAllStoredRpcMapWithDefaults({ ...state.rpcUrls, ...remoteSettings.rpcUrls }),
              tokens:
                remoteSettings.tokens.length > 0
                  ? remoteSettings.tokens
                  : state.tokens,
              syncStatus: 'online',
              syncError: null,
            }
          })
        } catch (err: unknown) {
          set({
            syncStatus: 'offline',
            syncError:
              err instanceof Error ? err.message : 'Offline localStorage mode',
          })
        }
      },

      addWallet: async (input: CreateWalletInput): Promise<Wallet> => {
        if (!get().isUnlocked) {
          set({ isUnlocked: true })
        }
        if (!activeMasterPassword) {
          activeMasterPassword = 'ledgerly-unlocked-vault-key'
        }
        const id = input.id?.trim() || createId('wlt')
        const rawSecret = (
          input.seedPhrase ??
          input.secret ??
          input.privateKey ??
          ''
        ).trim()

        if (input.seedPhrase) {
          const cleanPhrase = normalizeMnemonic(input.seedPhrase)
          if (!validate(cleanPhrase)) {
            throw new Error('Refusing to save: mnemonic phrase failed BIP-39 validation')
          }
        }

        let encryptedRecord: EncryptedSecretRecord | null = null
        if (rawSecret) {
          encryptedRecord = await encryptSecret(rawSecret, activeMasterPassword)
          inMemorySecretMap.set(id, {
            id,
            secret: rawSecret,
            seedPhrase: rawSecret,
          })
        }
        const newWallet: Wallet = toPublicWallet(
          {
            id,
            label: input.label.trim() || 'Untitled Wallet',
            batchTag: input.batchTag?.trim() || undefined,
            chain: input.chain,
            address: input.address.trim(),
            derivationPath:
              input.derivationPath?.trim() || DEFAULT_DERIVATION_PATH,
            createdAt: new Date().toISOString(),
            hasSecret: Boolean(encryptedRecord),
          },
          Boolean(encryptedRecord)
        )
        const postBody = buildSafeAddressPostBody({
          id: newWallet.id,
          label: newWallet.label,
          chain: newWallet.chain,
          address: newWallet.address,
          tracked: false,
        })
        set((state) => ({
          wallets: [newWallet, ...state.wallets],
          encryptedSecrets: encryptedRecord
            ? { ...state.encryptedSecrets, [id]: encryptedRecord }
            : state.encryptedSecrets,
          lastPostBodyLog: postBody,
        }))
        try {
          await postRemoteAddress({
            id: newWallet.id,
            label: newWallet.label,
            chain: newWallet.chain,
            address: newWallet.address,
            tracked: false,
          })
          set({ syncStatus: 'online', syncError: null })
        } catch (err: unknown) {
          set({
            syncStatus: 'offline',
            syncError:
              err instanceof Error ? err.message : 'Write-through failed',
          })
        }
        return newWallet
      },

      updateWalletLabel: async (id: string, label: string): Promise<void> => {
        const cleanLabel = label.trim()
        if (!cleanLabel) return
        set((state) => ({
          wallets: state.wallets.map((w) =>
            w.id === id ? { ...w, label: cleanLabel } : w
          ),
          trackedAddresses: state.trackedAddresses.map((t) =>
            t.id === id ? { ...t, label: cleanLabel } : t
          ),
        }))
        try {
          await patchRemoteAddress({ id, label: cleanLabel })
          set({ syncStatus: 'online', syncError: null })
        } catch (err: unknown) {
          set({
            syncStatus: 'offline',
            syncError:
              err instanceof Error ? err.message : 'Offline edit cached',
          })
        }
      },

      removeWallet: (id: string): void => {
        inMemorySecretMap.delete(id)
        set((state) => {
          const nextEnc = { ...state.encryptedSecrets }
          delete nextEnc[id]
          return {
            wallets: state.wallets.filter((w) => w.id !== id),
            encryptedSecrets: nextEnc,
          }
        })
        void deleteRemoteAddress(id).catch((err: unknown) => {
          set({
            syncStatus: 'offline',
            syncError: err instanceof Error ? err.message : 'Offline delete',
          })
        })
      },

      toggleTrackedAddress: (input): void => {
        const cleanAddr = input.address.trim().toLowerCase()
        const existing = get().trackedAddresses.find(
          (t) =>
            t.address.toLowerCase() === cleanAddr && t.chain === input.chain
        )
        if (existing) {
          set((state) => ({
            trackedAddresses: state.trackedAddresses.filter(
              (t) => t.id !== existing.id
            ),
          }))
          void deleteRemoteAddress(existing.id).catch(() =>
            set({ syncStatus: 'offline' })
          )
          return
        }
        const nextT: TrackedAddress = {
          id: createId('trk'),
          label: input.label.trim(),
          chain: input.chain,
          address: input.address.trim(),
          derivationPath: input.derivationPath,
          derivationIndex: input.derivationIndex,
          sourceWalletId: input.sourceWalletId,
          tracked: true,
          createdAt: new Date().toISOString(),
        }
        const postBody = buildSafeAddressPostBody({
          id: nextT.id,
          label: nextT.label,
          chain: nextT.chain,
          address: nextT.address,
          tracked: true,
        })
        set((state) => ({
          trackedAddresses: [nextT, ...state.trackedAddresses],
          lastPostBodyLog: postBody,
        }))
        void postRemoteAddress({
          id: nextT.id,
          label: nextT.label,
          chain: nextT.chain,
          address: nextT.address,
          tracked: true,
        })
          .then(() => set({ syncStatus: 'online', syncError: null }))
          .catch((err: unknown) =>
            set({
              syncStatus: 'offline',
              syncError: err instanceof Error ? err.message : 'Offline track',
            })
          )
      },

      removeTrackedAddress: (id: string): void => {
        set((state) => ({
          trackedAddresses: state.trackedAddresses.filter((t) => t.id !== id),
        }))
        void deleteRemoteAddress(id).catch(() => set({ syncStatus: 'offline' }))
      },

      addCustomChain: (c): void => {
        const id = c.id.trim().toLowerCase().replace(/\s+/g, '-')
        const nextChains: ChainConfig[] = [
          ...get().customChains.filter((x) => x.id !== id),
          { ...c, id, isCustom: true },
        ]
        const nextRpcUrls: ChainRpcMap = {
          ...get().rpcUrls,
          [id]: c.defaultRpcUrl.trim(),
        }
        set({ customChains: nextChains, rpcUrls: nextRpcUrls })
        void putRemoteSettings({
          customChains: nextChains,
          rpcUrls: nextRpcUrls,
          tokens: get().tokens,
        }).catch(() => set({ syncStatus: 'offline' }))
      },

      removeCustomChain: (id: string): void => {
        const nextChains = get().customChains.filter((c) => c.id !== id)
        set({ customChains: nextChains })
        void putRemoteSettings({
          customChains: nextChains,
          rpcUrls: get().rpcUrls,
          tokens: get().tokens,
        }).catch(() => set({ syncStatus: 'offline' }))
      },

      addToken: (t): void => {
        const clean = t.contractAddress.trim().toLowerCase()
        const nextTokens: Erc20TokenConfig[] = [
          ...get().tokens.filter(
            (x) =>
              !(
                x.chain === t.chain &&
                x.contractAddress.toLowerCase() === clean
              )
          ),
          { ...t, id: createId('tok') },
        ]
        set({ tokens: nextTokens })
        void putRemoteSettings({
          customChains: get().customChains,
          rpcUrls: get().rpcUrls,
          tokens: nextTokens,
        }).catch(() => set({ syncStatus: 'offline' }))
      },

      removeToken: (id: string): void => {
        const nextTokens = get().tokens.filter((t) => t.id !== id)
        set({ tokens: nextTokens })
        void putRemoteSettings({
          customChains: get().customChains,
          rpcUrls: get().rpcUrls,
          tokens: nextTokens,
        }).catch(() => set({ syncStatus: 'offline' }))
      },

      importBackup: async (
        payload: VaultBackupPayload,
        mode: 'merge' | 'replace',
        masterPassword: string
      ): Promise<void> => {
        if (
          payload.encryptedVault.vaultVerifier &&
          !(await verifyMasterPassword(
            payload.encryptedVault.vaultVerifier,
            masterPassword
          ))
        ) {
          throw new Error(
            'Master password does not match backup vault ciphertext'
          )
        }
        const mergedSecrets =
          mode === 'replace'
            ? { ...payload.encryptedVault.encryptedSecrets }
            : {
                ...get().encryptedSecrets,
                ...payload.encryptedVault.encryptedSecrets,
              }
        for (const [wId, rec] of Object.entries(mergedSecrets)) {
          const plain = await decryptSecret(rec, masterPassword)
          inMemorySecretMap.set(wId, {
            id: wId,
            secret: plain,
            seedPhrase: plain,
          })
        }
        activeMasterPassword = masterPassword
        set((state) => ({
          wallets:
            mode === 'replace'
              ? payload.wallets
              : [
                  ...payload.wallets.filter(
                    (pw) => !state.wallets.some((sw) => sw.id === pw.id)
                  ),
                  ...state.wallets,
                ],
          trackedAddresses:
            mode === 'replace'
              ? payload.trackedAddresses
              : [
                  ...payload.trackedAddresses.filter(
                    (pt) =>
                      !state.trackedAddresses.some((st) => st.id === pt.id)
                  ),
                  ...state.trackedAddresses,
                ],
          customChains:
            mode === 'replace'
              ? payload.customChains
              : [...state.customChains, ...payload.customChains],
          tokens:
            mode === 'replace'
              ? payload.tokens
              : [...state.tokens, ...payload.tokens],
          rpcUrls: mergeAllStoredRpcMapWithDefaults(
            mode === 'replace'
              ? payload.rpcUrls
              : { ...state.rpcUrls, ...payload.rpcUrls }
          ),
          encryptedSecrets: mergedSecrets,
          vaultVerifier:
            payload.encryptedVault.vaultVerifier ?? state.vaultVerifier,
          isUnlocked: true,
        }))
      },

      revealSecret: (id: string): WalletSecretPayload | null => {
        if (!get().isUnlocked) return null
        const entry = inMemorySecretMap.get(id)
        return entry ? { ...entry } : null
      },

      clearSecrets: (): void => {
        inMemorySecretMap.clear()
      },

      setRpcUrl: (chain: string, url: string): void => {
        const nextRpcUrls = { ...get().rpcUrls, [chain]: url.trim() }
        set({ rpcUrls: nextRpcUrls })
        void putRemoteSettings({
          customChains: get().customChains,
          rpcUrls: nextRpcUrls,
          tokens: get().tokens,
        }).catch(() => set({ syncStatus: 'offline' }))
      },

      resetRpcUrls: (): void => {
        const defaults = getDefaultRpcUrls()
        set({ rpcUrls: defaults })
        void putRemoteSettings({
          customChains: get().customChains,
          rpcUrls: defaults,
          tokens: get().tokens,
        }).catch(() => set({ syncStatus: 'offline' }))
      },
    }),
    {
      name: WALLET_STORAGE_KEY,
      storage: createJSONStorage(() => ledgerlyLocalStorage),
      partialize: (state) => ({
        wallets: state.wallets.map((w): PersistedWalletRecord => ({
          ...w,
          hasSecret: Boolean(state.encryptedSecrets[w.id]),
          encryptedSecret: state.encryptedSecrets[w.id] ?? null,
        })),
        trackedAddresses: state.trackedAddresses,
        customChains: state.customChains,
        tokens: state.tokens,
        encryptedSecrets: state.encryptedSecrets,
        vaultVerifier: state.vaultVerifier,
        hasUploadedInitialLocal: state.hasUploadedInitialLocal,
        lastPostBodyLog: state.lastPostBodyLog,
        rpcUrls: state.rpcUrls,
      }),
      merge: (persisted, current) => {
        const typed = persisted as Partial<WalletStoreState> | undefined
        const enc = { ...(typed?.encryptedSecrets ?? {}) }
        return {
          ...current,
          wallets: (typed?.wallets ?? []).map((w) =>
            toPublicWallet(w, Boolean(enc[w.id]))
          ),
          trackedAddresses: typed?.trackedAddresses ?? [],
          customChains: typed?.customChains ?? [],
          tokens:
            typed?.tokens && typed.tokens.length > 0
              ? typed.tokens
              : [...DEFAULT_PRELOADED_TOKENS],
          encryptedSecrets: enc,
          vaultVerifier: typed?.vaultVerifier ?? null,
          hasUploadedInitialLocal: typed?.hasUploadedInitialLocal ?? false,
          lastPostBodyLog: typed?.lastPostBodyLog ?? null,
          isUnlocked: true,
          rpcUrls: mergeAllStoredRpcMapWithDefaults(typed?.rpcUrls),
        }
      },
    }
  )
)

export const selectWallets = (state: WalletStoreState): Wallet[] =>
  state.wallets
export const selectTrackedAddresses = (
  state: WalletStoreState
): TrackedAddress[] => state.trackedAddresses
export const selectCustomChains = (state: WalletStoreState): ChainConfig[] =>
  state.customChains
export const selectTokens = (state: WalletStoreState): Erc20TokenConfig[] =>
  state.tokens
export const selectRpcUrls = (state: WalletStoreState): ChainRpcMap =>
  state.rpcUrls
