// lib/wallet-store-helpers.ts — Balance snapshot merge, chainFamily migration & write-through sync helpers for useWalletStore

import { detectBitcoinAddressType, isValidBitcoinAddress } from '@/lib/btc'
import { DEFAULT_DERIVATION_PATH } from '@/lib/derive'
import { patchRemoteAddress, postRemoteAddress } from '@/lib/sync'
import { HARDCODED_CHAIN_TOKENS } from '@/lib/token-metadata'
import type {
  BitcoinAddressType,
  ChainFamily,
  Erc20TokenConfig,
  PersistedBalanceSnapshot,
  RemoteAddressDto,
  TrackedAddress,
  Wallet,
} from '@/types/wallet'

export const DEFAULT_PRELOADED_TOKENS: Erc20TokenConfig[] = Object.values(HARDCODED_CHAIN_TOKENS).flat()

export const createWalletEntityId = (prefix: string): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`

export const inferChainFamily = (item: { chainFamily?: ChainFamily; chain?: string; address?: string }): ChainFamily => {
  if (item.chainFamily === 'bitcoin' || item.chainFamily === 'evm') return item.chainFamily
  const c = (item.chain ?? '').trim().toLowerCase()
  if (c === 'bitcoin' || c === 'btc') return 'bitcoin'
  if (item.address && isValidBitcoinAddress(item.address)) return 'bitcoin'
  return 'evm'
}

export const inferBitcoinAddressType = (item: {
  chainFamily?: ChainFamily
  chain?: string
  address?: string
  addressType?: BitcoinAddressType
}): BitcoinAddressType | undefined => {
  if (inferChainFamily(item) !== 'bitcoin') return undefined
  if (item.addressType) return item.addressType
  if (item.address) return detectBitcoinAddressType(item.address) ?? 'p2wpkh'
  return 'p2wpkh'
}

export const applyLocalBalanceSnapshot = (
  existing: PersistedBalanceSnapshot | null | undefined,
  incoming: PersistedBalanceSnapshot
): PersistedBalanceSnapshot => {
  const isFailed = incoming.status === 'error' || incoming.status === 'rate_limited'
  if (isFailed && existing) {
    return {
      eth: { raw: existing.eth.raw, formatted: existing.eth.formatted },
      usdt: { raw: existing.usdt.raw, formatted: existing.usdt.formatted },
      usdc: { raw: existing.usdc.raw, formatted: existing.usdc.formatted },
      status: incoming.status,
      endpoint: existing.endpoint || incoming.endpoint,
      blockNumber: existing.blockNumber ?? incoming.blockNumber,
      checkedAt: existing.checkedAt || incoming.checkedAt,
      lastErrorAt: incoming.lastErrorAt ?? new Date().toISOString(),
      ...(existing.confirmedSats !== undefined ? { confirmedSats: existing.confirmedSats } : {}),
      ...(existing.unconfirmedSats !== undefined ? { unconfirmedSats: existing.unconfirmedSats } : {}),
    }
  }
  return {
    eth: { raw: incoming.eth.raw, formatted: incoming.eth.formatted },
    usdt: { raw: incoming.usdt.raw, formatted: incoming.usdt.formatted },
    usdc: { raw: incoming.usdc.raw, formatted: incoming.usdc.formatted },
    status: incoming.status,
    endpoint: incoming.endpoint,
    blockNumber: incoming.blockNumber,
    checkedAt: incoming.checkedAt,
    ...(incoming.confirmedSats !== undefined ? { confirmedSats: incoming.confirmedSats } : {}),
    ...(incoming.unconfirmedSats !== undefined ? { unconfirmedSats: incoming.unconfirmedSats } : {}),
    ...(isFailed
      ? { lastErrorAt: incoming.lastErrorAt ?? new Date().toISOString() }
      : incoming.lastErrorAt
        ? { lastErrorAt: incoming.lastErrorAt }
        : {}),
  }
}

const snapshotTimestampMs = (b?: PersistedBalanceSnapshot | null): number => {
  if (!b) return 0
  const c = Date.parse(b.checkedAt) || 0
  const e = b.lastErrorAt ? Date.parse(b.lastErrorAt) || 0 : 0
  return Math.max(c, e)
}

export const pickNewerBalanceSnapshot = (
  local?: PersistedBalanceSnapshot | null,
  remote?: PersistedBalanceSnapshot | null
): PersistedBalanceSnapshot | null => {
  if (!local && !remote) return null
  if (local && !remote) return local
  if (!local && remote) return remote
  return snapshotTimestampMs(local) > snapshotTimestampMs(remote) ? local! : remote!
}

export const syncOfflineBalanceSnapshotsToRemote = async (
  wallets: Wallet[],
  trackedAddresses: TrackedAddress[],
  remoteDocs: RemoteAddressDto[]
): Promise<void> => {
  const remoteKeys = new Set<string>()
  const localByKey = new Map<string, PersistedBalanceSnapshot>()
  for (const w of wallets) {
    if (w.balance) localByKey.set(`${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`, w.balance)
  }
  for (const t of trackedAddresses) {
    if (t.balance) localByKey.set(`${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`, t.balance)
  }
  const tasks: Promise<unknown>[] = []
  for (const doc of remoteDocs) {
    const key = `${doc.chain.toLowerCase()}:${doc.address.trim().toLowerCase()}`
    remoteKeys.add(key)
    const localSnap = localByKey.get(key)
    if (localSnap && snapshotTimestampMs(localSnap) > snapshotTimestampMs(doc.balance)) {
      tasks.push(
        patchRemoteAddress({
          id: doc.id, chain: doc.chain, address: doc.address, label: doc.label, balance: localSnap,
        }).catch(() => {})
      )
    }
  }
  for (const w of wallets) {
    const key = `${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`
    if (!remoteKeys.has(key)) {
      remoteKeys.add(key)
      tasks.push(
        postRemoteAddress({
          id: w.id, label: w.label, chain: w.chain, address: w.address, tracked: false, balance: w.balance ?? null,
        }).catch(() => {})
      )
    }
  }
  for (const t of trackedAddresses) {
    const key = `${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`
    if (!remoteKeys.has(key)) {
      remoteKeys.add(key)
      tasks.push(
        postRemoteAddress({
          id: t.id, label: t.label, chain: t.chain, address: t.address, tracked: t.tracked, balance: t.balance ?? null,
        }).catch(() => {})
      )
    }
  }
  if (tasks.length > 0) await Promise.all(tasks)
}

export const mergeRemoteDocsIntoState = (params: {
  remoteDocs: RemoteAddressDto[]
  wallets: Wallet[]
  trackedAddresses: TrackedAddress[]
  encryptedSecrets: Record<string, unknown>
  hasInMemorySecret: (id: string) => boolean
}): { nextWallets: Wallet[]; nextTracked: TrackedAddress[] } => {
  const { remoteDocs, wallets, trackedAddresses, encryptedSecrets, hasInMemorySecret } = params
  const localMap = new Map(wallets.map((w) => [w.id, w]))
  const localByAddr = new Map(wallets.map((w) => [`${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`, w]))
  const trackedByAddr = new Map(trackedAddresses.map((t) => [`${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`, t]))
  const nextWallets: Wallet[] = [...wallets]
  const nextTracked: TrackedAddress[] = []
  const seenRemoteKeys = new Set<string>()

  for (const doc of remoteDocs) {
    const addrKey = `${doc.chain.toLowerCase()}:${doc.address.trim().toLowerCase()}`
    if (seenRemoteKeys.has(addrKey) && !doc.balance) continue
    seenRemoteKeys.add(addrKey)

    const existingW = localMap.get(doc.id) ?? localByAddr.get(addrKey)
    const existingT = trackedByAddr.get(addrKey)
    const mergedBalance = pickNewerBalanceSnapshot(existingW?.balance ?? existingT?.balance, doc.balance)
    const chainFamily = inferChainFamily({ chainFamily: existingW?.chainFamily ?? existingT?.chainFamily, chain: doc.chain, address: doc.address })
    const addressType = inferBitcoinAddressType({ chainFamily, chain: doc.chain, address: doc.address, addressType: existingW?.addressType ?? existingT?.addressType })

    if (existingW || encryptedSecrets[doc.id]) {
      const targetId = existingW?.id ?? doc.id
      const idx = nextWallets.findIndex((w) => w.id === targetId)
      const hasSec = Boolean(encryptedSecrets[targetId]) || hasInMemorySecret(targetId)
      const mergedW: Wallet = {
        id: targetId,
        label: doc.label || existingW?.label || 'Wallet',
        ...(existingW?.batchId ? { batchId: existingW.batchId } : {}),
        ...(existingW?.batchTag ? { batchTag: existingW.batchTag } : {}),
        chain: doc.chain,
        chainFamily,
        ...(addressType ? { addressType } : {}),
        address: doc.address,
        derivationPath: existingW?.derivationPath || (chainFamily === 'bitcoin' ? "m/84'/0'/0'/0/0" : DEFAULT_DERIVATION_PATH),
        type: existingW?.type ?? 'seed',
        createdAt: doc.createdAt,
        hasSecret: hasSec,
        ...(existingW?.exportedAt !== undefined ? { exportedAt: existingW.exportedAt } : {}),
        ...(existingW?.verifiedRestore !== undefined ? { verifiedRestore: existingW.verifiedRestore } : {}),
        ...(mergedBalance ? { balance: mergedBalance } : {}),
      }
      if (idx >= 0) nextWallets[idx] = mergedW
      else nextWallets.push(mergedW)
    } else {
      const tIdx = nextTracked.findIndex((t) => `${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}` === addrKey)
      const trackedEntry: TrackedAddress = {
        id: doc.id,
        label: doc.label,
        chain: doc.chain,
        chainFamily,
        ...(addressType ? { addressType } : {}),
        address: doc.address,
        derivationPath: existingT?.derivationPath,
        tracked: doc.tracked,
        createdAt: doc.createdAt,
        ...(mergedBalance ? { balance: mergedBalance } : {}),
      }
      if (tIdx >= 0) nextTracked[tIdx] = trackedEntry
      else nextTracked.push(trackedEntry)
    }
  }
  return { nextWallets, nextTracked }
}
