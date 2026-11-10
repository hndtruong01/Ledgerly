// lib/sheets/vault-sheet-helpers.ts — Sheet-mode wallet mapping, origin-aware row secret reveal helper, and next-address derivation helper for VaultList
import { BITCOIN_DEFAULT_PATHS, deriveBitcoinFromMnemonic } from '@/lib/btc'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { deriveEd25519Account } from '@/lib/chains/ed25519-family'
import { deriveSolanaFromMnemonic } from '@/lib/chains/solana'
import { deriveTronFromMnemonic } from '@/lib/chains/tron'
import { DEFAULT_DERIVATION_PATH, deriveNextIndexedWallet } from '@/lib/derive'
import { getCachedBatchSecret, storeBatchSecretInMemory } from '@/lib/secret-batch-client'
import { isWalletMarkedDeleted, isWalletOwnedByStore, recordWalletOrigins, resolveWalletStorageOrigin, revealRemoteSecretByOrigin } from '@/lib/sheets/wallet-origin'
import { getStorageBackend, type StorageBackendId } from '@/lib/storage-backend'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { CreateWalletInput, RemoteAddressDto, UnifiedWalletRow, Wallet, WalletSecretPayload } from '@/types/wallet'

export const mapSheetDtosToWallets = (
  sheetWallets: readonly RemoteAddressDto[],
): Wallet[] =>
  sheetWallets
    .filter((sw) => !isWalletMarkedDeleted({ walletId: sw.id, address: sw.address }))
    .map((sw) => {
      const fam = sw.chainFamily ?? inferChainFamily({ chain: sw.chain, address: sw.address })
      const defaultPath = fam === 'bitcoin' ? "m/84'/0'/0'/0/0" : DEFAULT_DERIVATION_PATH
      recordWalletOrigins([sw.id, sw.address], 'sheet')
      return {
        id: sw.id,
        label: sw.label,
        address: sw.address,
        chain: sw.chain,
        derivationPath: sw.derivationPath && sw.derivationPath.trim() ? sw.derivationPath.trim() : defaultPath,
        chainFamily: fam,
        type: sw.type === 'key' ? 'key' : 'seed',
        storageOrigin: 'sheet',
        hasSecret: sw.type !== 'watch',
        ...(sw.runId ? { runId: sw.runId } : {}),
        ...(sw.source ? { source: sw.source } : {}),
        ...(sw.balance ? { balance: sw.balance } : {}),
        createdAt: sw.createdAt,
        updatedAt: sw.updatedAt,
      }
    })

export const mergeEffectiveWalletsForList = (
  storageMode: StorageBackendId,
  wallets: readonly Wallet[],
  sheetWallets: readonly RemoteAddressDto[],
): Wallet[] => {
  const mappedSheet = mapSheetDtosToWallets(sheetWallets)
  const activeLocal = wallets.filter((w) => !isWalletMarkedDeleted({ walletId: w.id, address: w.address }))
  if (storageMode === 'sheet') {
    const seen = new Set(mappedSheet.map((w) => `${w.chain.toLowerCase()}:${w.address.toLowerCase()}`))
    const localSheetOnly = activeLocal.filter(
      (w) =>
        isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'sheet') &&
        !seen.has(`${w.chain.toLowerCase()}:${w.address.toLowerCase()}`),
    )
    return [...mappedSheet, ...localSheetOnly.map((w): Wallet => ({ ...w, storageOrigin: 'sheet' }))]
  }
  const taggedLocal: Wallet[] = activeLocal
    .filter((w) => isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb'))
    .map((w) => ({ ...w, storageOrigin: 'mongodb' }))
  if (mappedSheet.length === 0) return taggedLocal
  const seen = new Set(taggedLocal.map((w) => `${w.chain.toLowerCase()}:${w.address.toLowerCase()}`))
  const combined = [...taggedLocal]
  for (const sw of mappedSheet) {
    const k = `${sw.chain.toLowerCase()}:${sw.address.toLowerCase()}`
    if (!seen.has(k)) {
      seen.add(k)
      combined.push(sw)
    }
  }
  return combined
}

export const formatWalletRowSecretText = (
  row: UnifiedWalletRow,
  payload: { secret?: string; seedPhrase?: string; privateKey?: string; wif?: string },
): string | null => {
  const rawPhrase = (payload.seedPhrase ?? payload.secret ?? '').trim()
  if (row.chain.toLowerCase() === 'aptos' && rawPhrase) {
    try {
      const apt = deriveEd25519Account('aptos', rawPhrase, '')
      return `${rawPhrase} | Aptos Key (AIP-80): ${apt.privateKeyExport}`
    } catch {}
  }
  if (row.chain.toLowerCase() === 'ton' && rawPhrase) {
    try {
      const ton = deriveEd25519Account('ton', rawPhrase, '', {
        tonScheme: row.derivationPath.startsWith('ton-native') ? 'ton-native' : 'auto',
      })
      return `${rawPhrase} | ${ton.schemeLabel ?? 'TON'} · Key: ${ton.privateKeyExport}`
    } catch {}
  }
  const text =
    (row.chainFamily === 'bitcoin' && row.walletType === 'key' ? payload.wif : null) ??
    payload.privateKey ??
    payload.seedPhrase ??
    payload.secret ??
    null
  return text && text.trim() ? text.trim() : null
}

export const revealWalletRowSecret = async (
  row: UnifiedWalletRow,
  storageMode: StorageBackendId,
  localRevealFn: (id: string) => WalletSecretPayload | null,
): Promise<{ rowKey: string; secret: string } | null> => {
  if (!row.walletId) return null
  const origin = resolveWalletStorageOrigin({
    walletId: row.walletId,
    address: row.address,
    storageOrigin: row.storageOrigin,
  })
  const cachedBatch = getCachedBatchSecret(row.walletId, row.address)
  if (cachedBatch && (!origin || cachedBatch.origin === origin)) {
    const formatted = formatWalletRowSecretText(row, {
      secret: cachedBatch.secret,
      ...(cachedBatch.type === 'seed' ? { seedPhrase: cachedBatch.secret } : {}),
      ...(cachedBatch.type === 'key' ? { privateKey: cachedBatch.secret } : {}),
      ...(cachedBatch.type === 'wif' ? { wif: cachedBatch.secret } : {}),
    })
    if (formatted) return { rowKey: row.rowKey, secret: formatted }
  }
  if (origin !== 'sheet') {
    const localPayload = localRevealFn(row.walletId)
    if (localPayload) {
      const formatted = formatWalletRowSecretText(row, localPayload)
      if (formatted) return { rowKey: row.rowKey, secret: formatted }
    }
  }
  const remoteRes = await revealRemoteSecretByOrigin({
    walletId: row.walletId,
    address: row.address,
    storageOrigin: origin,
    activeMode: storageMode,
  })
  if (remoteRes) {
    const r = remoteRes.response
    storeBatchSecretInMemory({ walletId: r.walletId, type: r.type, secret: r.secret, origin: remoteRes.origin }, row.address)
    const formatted = formatWalletRowSecretText(row, {
      secret: r.secret,
      ...(r.type === 'seed' ? { seedPhrase: r.secret } : {}),
      ...(r.type === 'key' ? { privateKey: r.secret } : {}),
      ...(r.type === 'wif' ? { wif: r.secret } : {}),
    })
    if (formatted) return { rowKey: row.rowKey, secret: formatted }
  }
  if (origin === 'sheet') {
    const localPayload = localRevealFn(row.walletId)
    if (localPayload) {
      const formatted = formatWalletRowSecretText(row, localPayload)
      if (formatted) return { rowKey: row.rowKey, secret: formatted }
    }
  }
  return null
}

export const deriveAndSaveNextWalletRow = async (params: {
  row: UnifiedWalletRow
  storageMode: StorageBackendId
  wallets: readonly Wallet[]
  localRevealFn: (id: string) => WalletSecretPayload | null
  addWallet: (input: CreateWalletInput) => Promise<Wallet>
}): Promise<{ ok: boolean; message: string }> => {
  const { row, storageMode, wallets, localRevealFn, addWallet } = params
  if (!row.walletId || !row.isSeedWallet) return { ok: false, message: 'Not a seed wallet' }
  const localP = localRevealFn(row.walletId)
  const remoteP = !localP
    ? await revealRemoteSecretByOrigin({ walletId: row.walletId, address: row.address, storageOrigin: row.storageOrigin, activeMode: storageMode })
    : null
  const mnemonic = (localP?.seedPhrase ?? localP?.secret ?? remoteP?.response.secret ?? '').trim()
  if (!mnemonic) return { ok: false, message: 'Seed phrase unavailable for derivation' }

  const basePrefix = row.batchTag || row.label.replace(/[-_#\s]+\d+$/, '').trim() || 'Derived'
  const batchId = row.batchId || createBatchId()
  const siblingPaths = wallets.filter((w) => w.chain === row.chain && (w.batchId === batchId || w.batchTag === row.batchTag)).map((w) => w.derivationPath)
  const nextIdx = siblingPaths.length, walletId = crypto.randomUUID()
  const derivedSpec: { chain: string; family: 'bitcoin' | 'solana' | 'tron' | 'evm'; addressType?: 'p2wpkh' | 'p2tr' | 'p2sh-p2wpkh' | 'p2pkh'; address: string; path: string; idx: number } =
    row.chainFamily === 'bitcoin'
      ? (() => { const addrType = row.addressType ?? 'p2wpkh'; const d = deriveBitcoinFromMnemonic(mnemonic, { addressType: addrType, pathTemplate: BITCOIN_DEFAULT_PATHS[addrType], index: nextIdx }); return { chain: 'bitcoin', family: 'bitcoin', addressType: addrType, address: d.address, path: d.derivationPath, idx: nextIdx + 1 } })()
      : row.chainFamily === 'solana'
        ? (() => { const d = deriveSolanaFromMnemonic(mnemonic, { index: nextIdx }); return { chain: 'solana', family: 'solana', address: d.address, path: d.derivationPath, idx: nextIdx + 1 } })()
        : row.chainFamily === 'tron'
          ? (() => { const d = deriveTronFromMnemonic(mnemonic, { index: nextIdx }); return { chain: 'tron', family: 'tron', address: d.address, path: d.derivationPath, idx: nextIdx + 1 } })()
          : (() => { const d = deriveNextIndexedWallet({ mnemonic, currentPath: row.derivationPath, existingPaths: siblingPaths }); return { chain: row.chain, family: 'evm', address: d.address, path: d.path, idx: d.index + 1 } })()

  const canonicalLabel = formatCanonicalWalletLabel(basePrefix, batchId, derivedSpec.idx)
  const prog = await getStorageBackend('derive').save(
    [{ id: walletId, label: canonicalLabel, chain: derivedSpec.chain, family: derivedSpec.family, ...(derivedSpec.addressType ? { addressType: derivedSpec.addressType } : {}), address: derivedSpec.address, batchId, tracked: false, type: 'seed', secretType: 'seed', secret: mnemonic, derivationPath: derivedSpec.path }],
    undefined,
    { source: 'derive', actionType: 'manual-save' },
  )
  if (prog.failed > 0 || prog.succeeded === 0) return { ok: false, message: prog.failures[0]?.error ?? 'Not saved, retry' }
  const savedOrigin: StorageBackendId = 'mongodb'
  await addWallet({ id: walletId, label: canonicalLabel, labelPrefix: basePrefix, batchId, index: derivedSpec.idx, batchTag: basePrefix, chain: derivedSpec.chain, chainFamily: derivedSpec.family, ...(derivedSpec.addressType ? { addressType: derivedSpec.addressType } : {}), address: derivedSpec.address, derivationPath: derivedSpec.path, type: 'seed', storageOrigin: savedOrigin, seedPhrase: mnemonic, skipRemoteSync: true })
  return { ok: true, message: `Derived and saved ${canonicalLabel}` }
}
