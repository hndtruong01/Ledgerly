// lib/sheets/vault-sheet-helpers.ts — Sheet-mode wallet mapping, sheetRevealSecret row reveal helper, and next-address derivation helper for VaultList
import { BITCOIN_DEFAULT_PATHS, deriveBitcoinFromMnemonic } from '@/lib/btc'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { deriveEd25519Account } from '@/lib/chains/ed25519-family'
import { deriveSolanaFromMnemonic } from '@/lib/chains/solana'
import { deriveTronFromMnemonic } from '@/lib/chains/tron'
import { deriveNextIndexedWallet } from '@/lib/derive'
import { sheetRevealSecret } from '@/lib/sheets/client'
import { getStorageBackend, type StorageBackendId } from '@/lib/storage-backend'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type {
  CreateWalletInput,
  RemoteAddressDto,
  UnifiedWalletRow,
  Wallet,
  WalletSecretPayload,
} from '@/types/wallet'

export const mapSheetDtosToWallets = (
  sheetWallets: readonly RemoteAddressDto[],
): Wallet[] =>
  sheetWallets.map((sw) => ({
    id: sw.id,
    label: sw.label,
    address: sw.address,
    chain: sw.chain,
    derivationPath: 'sheet',
    chainFamily: sw.chainFamily ?? inferChainFamily({ chain: sw.chain }),
    type: sw.type === 'key' ? 'key' : 'seed',
    hasSecret: sw.type === 'seed' || sw.type === 'key',
    ...(sw.runId ? { runId: sw.runId } : {}),
    ...(sw.balance ? { balance: sw.balance } : {}),
    createdAt: sw.createdAt,
    updatedAt: sw.updatedAt,
  }))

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
  if (storageMode === 'sheet') {
    const remote = await sheetRevealSecret(row.walletId)
    if (!remote || !remote.secret.trim()) return null
    const formatted = formatWalletRowSecretText(row, {
      secret: remote.secret,
      ...(remote.type === 'seed' ? { seedPhrase: remote.secret } : {}),
      ...(remote.type === 'key' ? { privateKey: remote.secret } : {}),
      ...(remote.type === 'wif' ? { wif: remote.secret } : {}),
    })
    return formatted ? { rowKey: row.rowKey, secret: formatted } : null
  }

  const localPayload = localRevealFn(row.walletId)
  if (localPayload) {
    const formatted = formatWalletRowSecretText(row, localPayload)
    if (formatted) return { rowKey: row.rowKey, secret: formatted }
  }

  if (storageMode === 'both') {
    const remote = await sheetRevealSecret(row.walletId)
    if (remote && remote.secret.trim()) {
      const formatted = formatWalletRowSecretText(row, { secret: remote.secret })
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
  const remoteP = !localP && storageMode !== 'mongodb' ? await sheetRevealSecret(row.walletId) : null
  const mnemonic = (localP?.seedPhrase ?? localP?.secret ?? remoteP?.secret ?? '').trim()
  if (!mnemonic) return { ok: false, message: 'Seed phrase unavailable for derivation' }

  const basePrefix = row.batchTag || row.label.replace(/[-_#\s]+\d+$/, '').trim() || 'Derived'
  const batchId = row.batchId || createBatchId()
  const siblingPaths = wallets
    .filter((w) => w.chain === row.chain && (w.batchId === batchId || w.batchTag === row.batchTag))
    .map((w) => w.derivationPath)
  const nextIdx = siblingPaths.length
  const walletId = crypto.randomUUID()
  const derivedSpec: {
    chain: string
    family: 'bitcoin' | 'solana' | 'tron' | 'evm'
    addressType?: 'p2wpkh' | 'p2tr' | 'p2sh-p2wpkh' | 'p2pkh'
    address: string
    path: string
    idx: number
  } =
    row.chainFamily === 'bitcoin'
      ? (() => {
          const addrType = row.addressType ?? 'p2wpkh'
          const d = deriveBitcoinFromMnemonic(mnemonic, {
            addressType: addrType,
            pathTemplate: BITCOIN_DEFAULT_PATHS[addrType],
            index: nextIdx,
          })
          return { chain: 'bitcoin', family: 'bitcoin', addressType: addrType, address: d.address, path: d.derivationPath, idx: nextIdx + 1 }
        })()
      : row.chainFamily === 'solana'
        ? (() => {
            const d = deriveSolanaFromMnemonic(mnemonic, { index: nextIdx })
            return { chain: 'solana', family: 'solana', address: d.address, path: d.derivationPath, idx: nextIdx + 1 }
          })()
        : row.chainFamily === 'tron'
          ? (() => {
              const d = deriveTronFromMnemonic(mnemonic, { index: nextIdx })
              return { chain: 'tron', family: 'tron', address: d.address, path: d.derivationPath, idx: nextIdx + 1 }
            })()
          : (() => {
              const d = deriveNextIndexedWallet({ mnemonic, currentPath: row.derivationPath, existingPaths: siblingPaths })
              return { chain: row.chain, family: 'evm', address: d.address, path: d.path, idx: d.index + 1 }
            })()

  const canonicalLabel = formatCanonicalWalletLabel(basePrefix, batchId, derivedSpec.idx)
  const prog = await getStorageBackend('wallets').save(
    [
      {
        id: walletId,
        label: canonicalLabel,
        chain: derivedSpec.chain,
        family: derivedSpec.family,
        ...(derivedSpec.addressType ? { addressType: derivedSpec.addressType } : {}),
        address: derivedSpec.address,
        batchId,
        tracked: false,
        type: 'seed',
        secretType: 'seed',
        secret: mnemonic,
        derivationPath: derivedSpec.path,
      },
    ],
    undefined,
    { source: 'wallets', actionType: 'manual-save' },
  )
  if (prog.failed > 0 || prog.succeeded === 0) {
    return { ok: false, message: prog.failures[0]?.error ?? 'Not saved, retry' }
  }
  await addWallet({
    id: walletId,
    label: canonicalLabel,
    labelPrefix: basePrefix,
    batchId,
    index: derivedSpec.idx,
    batchTag: basePrefix,
    chain: derivedSpec.chain,
    chainFamily: derivedSpec.family,
    ...(derivedSpec.addressType ? { addressType: derivedSpec.addressType } : {}),
    address: derivedSpec.address,
    derivationPath: derivedSpec.path,
    type: 'seed',
    seedPhrase: mnemonic,
    skipRemoteSync: true,
  })
  return { ok: true, message: `Derived and saved ${canonicalLabel}` }
}
