// lib/wallet-store-helpers.ts — Balance snapshot merge, per-chain balances map, chain registry migration & write-through sync helpers
import { detectBitcoinAddressType } from '@/lib/btc'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { DEFAULT_DERIVATION_PATH } from '@/lib/derive'
import { isWalletSecretInDatabase } from '@/lib/secret-status-client'
import { isWalletMarkedDeleted, isWalletOwnedByStore, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import { patchRemoteAddress } from '@/lib/sync'
import { HARDCODED_CHAIN_TOKENS } from '@/lib/token-metadata'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { getFamilyAddressKey, mergeChainsList, mergeChainTypesMaps, mergeListIds, mergeNotes } from '@/lib/wallet-family-migration'
import type {
  BitcoinAddressType, ChainFamily, Erc20TokenConfig, PersistedBalanceSnapshot, RemoteAddressDto, SeenInEntry, TrackedAddress, Wallet,
} from '@/types/wallet'
export const DEFAULT_PRELOADED_TOKENS: Erc20TokenConfig[] = Object.values(HARDCODED_CHAIN_TOKENS).flat()
export const MAX_SEEN_IN_CAP = 20

export const createWalletEntityId = (prefix: string): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`

export const inferChainFamily = (item: { chainFamily?: ChainFamily; chain?: string; address?: string }): ChainFamily => {
  if (item.chainFamily) return item.chainFamily
  const slug = normalizeChainSlug(item.chain, undefined, item.address)
  if (slug === 'bitcoin' || slug === 'litecoin' || slug === 'dogecoin' || slug === 'bitcoincash') return 'bitcoin'
  if (slug === 'solana') return 'solana'
  if (slug === 'tron') return 'tron'
  if (slug === 'near' || slug === 'aptos' || slug === 'sui' || slug === 'ton' || slug === 'stellar') return 'ed25519'
  if (slug === 'cosmos') return 'cosmos'
  if (slug === 'xrp') return 'xrp'
  return 'evm'
}

export const inferBitcoinAddressType = (item: {
  chainFamily?: ChainFamily; chain?: string; address?: string; addressType?: BitcoinAddressType
}): BitcoinAddressType | undefined => {
  if (inferChainFamily(item) !== 'bitcoin') return undefined
  if (item.addressType) return item.addressType
  if (item.address) return detectBitcoinAddressType(item.address) ?? 'p2wpkh'
  return 'p2wpkh'
}

export const migrateWalletChainSlug = (item: {
  chain?: string
  chainFamily?: ChainFamily
  address?: string
}): string => {
  const family = inferChainFamily(item)
  return normalizeChainSlug(item.chain, family, item.address)
}

export const mergeSeenInList = (existing?: SeenInEntry[], incoming?: SeenInEntry[]): SeenInEntry[] => {
  const combined = [...(incoming ?? []), ...(existing ?? [])]
  const seen = new Set<string>()
  const out: SeenInEntry[] = []
  for (const item of combined) {
    const key = `${item.hash.trim().toLowerCase()}:${item.direction}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...item, source: 'Activity' })
    if (out.length >= MAX_SEEN_IN_CAP) break
  }
  return out
}

export const mergeTagList = (existing?: string[], incoming?: string[]): string[] => {
  const s = new Set<string>()
  for (const t of [...(existing ?? []), ...(incoming ?? [])]) {
    const clean = t.trim()
    if (clean) s.add(clean)
  }
  return Array.from(s).slice(0, 20)
}

export const applyLocalBalanceSnapshot = (
  existing: PersistedBalanceSnapshot | null | undefined,
  incoming: PersistedBalanceSnapshot
): PersistedBalanceSnapshot => {
  const isFailed = incoming.status === 'error' || incoming.status === 'rate_limited'
  if (isFailed) {
    const hasExisting = Boolean(existing && existing.eth.formatted.trim() !== '')
    const eth = hasExisting && existing ? { raw: existing.eth.raw, formatted: existing.eth.formatted } : { raw: '', formatted: '' }
    const usdt = hasExisting && existing ? { raw: existing.usdt.raw, formatted: existing.usdt.formatted } : { raw: '', formatted: '' }
    const usdc = hasExisting && existing ? { raw: existing.usdc.raw, formatted: existing.usdc.formatted } : { raw: '', formatted: '' }
    return {
      eth,
      usdt,
      usdc,
      ...(existing?.symbol || incoming.symbol ? { symbol: incoming.symbol ?? existing?.symbol } : {}),
      status: incoming.status,
      endpoint: existing?.endpoint || incoming.endpoint,
      blockNumber: existing?.blockNumber ?? incoming.blockNumber,
      checkedAt: existing?.checkedAt || incoming.checkedAt,
      lastErrorAt: incoming.lastErrorAt ?? formatVietnamIsoTimestamp(),
      ...(existing?.confirmedSats !== undefined ? { confirmedSats: existing.confirmedSats } : {}),
      ...(existing?.unconfirmedSats !== undefined ? { unconfirmedSats: existing.unconfirmedSats } : {}),
    }
  }
  return {
    eth: { raw: incoming.eth.raw, formatted: incoming.eth.formatted },
    usdt: { raw: incoming.usdt.raw, formatted: incoming.usdt.formatted },
    usdc: { raw: incoming.usdc.raw, formatted: incoming.usdc.formatted },
    ...(incoming.symbol ? { symbol: incoming.symbol } : {}),
    status: incoming.status,
    endpoint: incoming.endpoint,
    blockNumber: incoming.blockNumber,
    checkedAt: incoming.checkedAt,
    ...(incoming.confirmedSats !== undefined ? { confirmedSats: incoming.confirmedSats } : {}),
    ...(incoming.unconfirmedSats !== undefined ? { unconfirmedSats: incoming.unconfirmedSats } : {}),
    ...(incoming.lastErrorAt ? { lastErrorAt: incoming.lastErrorAt } : {}),
  }
}

export const mergePerChainBalancesMap = (
  existingMap: Record<string, PersistedBalanceSnapshot> | undefined,
  chainSlug: string,
  incoming: PersistedBalanceSnapshot,
  fallbackPrimary?: PersistedBalanceSnapshot | null,
  primaryChainSlug?: string
): Record<string, PersistedBalanceSnapshot> => {
  const base: Record<string, PersistedBalanceSnapshot> = { ...(existingMap ?? {}) }
  if (fallbackPrimary && primaryChainSlug && !base[primaryChainSlug]) {
    base[primaryChainSlug] = fallbackPrimary
  }
  const slug = normalizeChainSlug(chainSlug)
  const entry = getChainRegistryEntry(slug)
  base[slug] = applyLocalBalanceSnapshot(base[slug], {
    ...incoming,
    symbol: incoming.symbol ?? entry.symbol,
  })
  return base
}

const snapshotTimestampMs = (b?: PersistedBalanceSnapshot | null): number => {
  if (!b) return 0
  return Math.max(Date.parse(b.checkedAt) || 0, b.lastErrorAt ? Date.parse(b.lastErrorAt) || 0 : 0)
}

export const pickNewerBalanceSnapshot = (
  local?: PersistedBalanceSnapshot | null,
  remote?: PersistedBalanceSnapshot | null
): PersistedBalanceSnapshot | null => {
  if (!local && !remote) return null
  if (local && !remote) return local
  if (!local && remote) return remote
  return snapshotTimestampMs(local) > snapshotTimestampMs(remote) ? (local ?? null) : (remote ?? null)
}

export const syncOfflineBalanceSnapshotsToRemote = async (
  wallets: Wallet[],
  trackedAddresses: TrackedAddress[],
  remoteDocs: RemoteAddressDto[]
): Promise<void> => {
  const localByKey = new Map<string, PersistedBalanceSnapshot>()
  const trackedByKey = new Map<string, TrackedAddress>()
  for (const w of wallets) {
    const slug = migrateWalletChainSlug(w)
    if (w.balance) localByKey.set(`${slug}:${w.address.trim().toLowerCase()}`, w.balance)
  }
  for (const t of trackedAddresses) {
    const slug = migrateWalletChainSlug(t)
    const k = `${slug}:${t.address.trim().toLowerCase()}`
    trackedByKey.set(k, t)
    if (t.balance) localByKey.set(k, t.balance)
  }
  const tasks: Promise<unknown>[] = []
  for (const doc of remoteDocs) {
    const slug = normalizeChainSlug(doc.chain, undefined, doc.address)
    const key = `${slug}:${doc.address.trim().toLowerCase()}`
    const localSnap = localByKey.get(key)
    const localTrk = trackedByKey.get(key)
    const hasNewSeenIn = (localTrk?.seenIn?.length ?? 0) > (doc.seenIn?.length ?? 0)
    if ((localSnap && snapshotTimestampMs(localSnap) > snapshotTimestampMs(doc.balance)) || hasNewSeenIn) {
      tasks.push(
        patchRemoteAddress({
          id: doc.id, chain: slug, address: doc.address, label: doc.label,
          ...(localSnap ? { balance: localSnap } : {}),
          ...(localTrk?.seenIn ? { seenIn: localTrk.seenIn } : {}),
          ...(localTrk?.tags ? { tags: localTrk.tags } : {}),
          ...(localTrk?.listIds ? { listIds: localTrk.listIds } : {}),
          ...(localTrk?.note !== undefined ? { note: localTrk.note } : {}),
          ...(localTrk?.contractType ? { contractType: localTrk.contractType } : {}),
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
  const activeLocalWallets = wallets.filter((w) => !isWalletMarkedDeleted({ walletId: w.id, address: w.address }) && isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb'))
  const activeTracked = trackedAddresses.filter((t) => !isWalletMarkedDeleted({ walletId: t.id, address: t.address }) && isWalletOwnedByStore({ walletId: t.id, address: t.address }, 'mongodb'))
  const localMap = new Map(activeLocalWallets.map((w) => [w.id, w]))
  const localByFamilyAddr = new Map(activeLocalWallets.map((w) => [getFamilyAddressKey(w.chainFamily ?? inferChainFamily(w), w.address), w]))
  const trackedByFamilyAddr = new Map(activeTracked.map((t) => [getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address), t]))
  const nextWallets: Wallet[] = activeLocalWallets.filter((w) => Boolean(encryptedSecrets[w.id]) || hasInMemorySecret(w.id))
  const nextTracked: TrackedAddress[] = []
  const seenRemoteKeys = new Set<string>()

  for (const doc of remoteDocs) {
    if (isWalletMarkedDeleted({ walletId: doc.id, address: doc.address })) continue
    if (!isWalletOwnedByStore({ walletId: doc.id, address: doc.address, storageOrigin: doc.storageOrigin ?? 'mongodb' }, 'mongodb')) continue
    const chainSlug = normalizeChainSlug(doc.chain, doc.chainFamily, doc.address)
    const chainFamily = doc.chainFamily ?? inferChainFamily({ chain: chainSlug, address: doc.address })
    const familyKey = getFamilyAddressKey(chainFamily, doc.address)
    if (seenRemoteKeys.has(familyKey) && !doc.balance) continue
    seenRemoteKeys.add(familyKey)

    const existingW = localMap.get(doc.id) ?? localByFamilyAddr.get(familyKey)
    const existingT = trackedByFamilyAddr.get(familyKey)
    const mergedBalance = pickNewerBalanceSnapshot(existingW?.balance ?? existingT?.balance, doc.balance)
    const addressType = inferBitcoinAddressType({ chainFamily, chain: chainSlug, address: doc.address, addressType: existingW?.addressType ?? existingT?.addressType })
    const canonicalCreatedAt = doc.createdAt || existingW?.createdAt || existingT?.createdAt || formatVietnamIsoTimestamp()
    const canonicalUpdatedAt = doc.updatedAt ?? existingW?.updatedAt ?? existingT?.updatedAt ?? canonicalCreatedAt

    const hasRemoteSecret = isWalletSecretInDatabase({ walletId: doc.id, address: doc.address })
    const isWalletDoc = doc.type === 'key' || doc.type === 'seed' || hasRemoteSecret
    if (existingW || encryptedSecrets[doc.id] || isWalletDoc) {
      const targetId = existingW?.id ?? doc.id
      recordWalletOrigins([targetId, doc.address], 'mongodb')
      const idx = nextWallets.findIndex((w) => w.id === targetId)
      const hasSec = Boolean(encryptedSecrets[targetId]) || hasInMemorySecret(targetId) || hasRemoteSecret
      const mergedChains = mergeChainsList(existingW?.chains, doc.chains, chainSlug)
      const balances = mergedBalance
        ? mergePerChainBalancesMap(existingW?.balances, chainSlug, mergedBalance, existingW?.balance, existingW?.chain)
        : existingW?.balances
      const chainTypes = mergeChainTypesMaps(existingW?.chainTypes, doc.chainTypes, doc.contractType, chainSlug)
      const resolvedTags = doc.tags !== undefined ? doc.tags : existingW?.tags
      const resolvedListIds = mergeListIds(existingW?.listIds, doc.listIds)
      const resolvedRunId = doc.runId ?? existingW?.runId
      const mergedW: Wallet = {
        id: targetId, label: doc.label || existingW?.label || 'Wallet',
        ...(existingW?.batchId ? { batchId: existingW.batchId } : {}), ...(existingW?.batchTag ? { batchTag: existingW.batchTag } : {}),
        ...(resolvedRunId ? { runId: resolvedRunId } : {}), storageOrigin: 'mongodb',
        chain: chainSlug, chains: mergedChains, chainFamily, ...(addressType ? { addressType } : {}), address: doc.address,
        derivationPath: doc.derivationPath || existingW?.derivationPath || (chainFamily === 'bitcoin' ? "m/84'/0'/0'/0/0" : DEFAULT_DERIVATION_PATH),
        type: existingW?.type ?? (doc.type === 'key' ? 'key' : 'seed'), createdAt: canonicalCreatedAt, updatedAt: canonicalUpdatedAt, hasSecret: hasSec,
        ...(existingW?.exportedAt !== undefined ? { exportedAt: existingW.exportedAt } : {}),
        ...(existingW?.verifiedRestore !== undefined ? { verifiedRestore: existingW.verifiedRestore } : {}),
        ...(existingW?.notes || doc.note ? { notes: mergeNotes(existingW?.notes, doc.note) } : {}),
        ...(resolvedTags && resolvedTags.length > 0 ? { tags: resolvedTags } : {}),
        ...(resolvedListIds.length > 0 ? { listIds: resolvedListIds } : {}),
        ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
        ...(mergedBalance ? { balance: mergedBalance } : {}),
        ...(balances ? { balances } : {}),
        ...(existingW?.isInternalBatch !== undefined ? { isInternalBatch: existingW.isInternalBatch } : doc.isInternalBatch !== undefined ? { isInternalBatch: doc.isInternalBatch } : {}),
        ...(existingW?.isVaultRecovery !== undefined ? { isVaultRecovery: existingW.isVaultRecovery } : doc.isVaultRecovery !== undefined ? { isVaultRecovery: doc.isVaultRecovery } : {}),
      }
      if (idx >= 0) nextWallets[idx] = mergedW
      else nextWallets.push(mergedW)
    } else {
      const tIdx = nextTracked.findIndex((t) => getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) === familyKey)
      const mergedSeenIn = mergeSeenInList(existingT?.seenIn, doc.seenIn)
      const mergedTags = doc.tags !== undefined ? doc.tags : (existingT?.tags ?? [])
      const mergedListIds = mergeListIds(existingT?.listIds, doc.listIds)
      const mergedNote = mergeNotes(existingT?.note, doc.note)
      const defaultPath = mergedSeenIn.length > 0 ? 'watch:ActivityFeed' : 'watch:Watch'
      const mergedChains = mergeChainsList(existingT?.chains, doc.chains, chainSlug)
      const balances = mergedBalance
        ? mergePerChainBalancesMap(existingT?.balances, chainSlug, mergedBalance, existingT?.balance, existingT?.chain)
        : existingT?.balances
      const chainTypes = mergeChainTypesMaps(existingT?.chainTypes, doc.chainTypes, existingT?.contractType, existingT?.chain, doc.contractType, chainSlug)
      const resolvedRunId = doc.runId ?? existingT?.runId
      const resolvedTrackedAt = doc.trackedAt ?? existingT?.trackedAt ?? null
      const trackedEntry: TrackedAddress = {
        id: doc.id, label: doc.label, chain: chainSlug, chains: mergedChains, chainFamily, ...(addressType ? { addressType } : {}),
        address: doc.address, type: 'watch', derivationPath: existingT?.derivationPath ?? defaultPath,
        ...(resolvedRunId ? { runId: resolvedRunId } : {}),
        tracked: doc.tracked, ...(resolvedTrackedAt ? { trackedAt: resolvedTrackedAt } : {}),
        isInternalBatch: doc.isInternalBatch ?? existingT?.isInternalBatch ?? (!resolvedTrackedAt),
        isVaultRecovery: doc.isVaultRecovery ?? existingT?.isVaultRecovery ?? false,
        createdAt: canonicalCreatedAt, updatedAt: canonicalUpdatedAt,
        ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
        ...(mergedListIds.length > 0 ? { listIds: mergedListIds } : {}),
        ...(mergedNote ? { note: mergedNote } : {}),
        ...(Object.keys(chainTypes).length > 0 ? { chainTypes, contractType: chainTypes[chainSlug] ?? existingT?.contractType ?? doc.contractType } : {}),
        ...(mergedSeenIn.length > 0 ? { seenIn: mergedSeenIn } : {}),
        ...(mergedBalance ? { balance: mergedBalance } : {}),
        ...(balances ? { balances } : {}),
      }
      if (tIdx >= 0) nextTracked[tIdx] = trackedEntry
      else nextTracked.push(trackedEntry)
    }
  }
  return { nextWallets, nextTracked }
}
