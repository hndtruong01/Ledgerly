// lib/wallet-family-migration.ts — Unify wallets by (chainFamily, address), merge EVM duplicates, union chains, notes, tags & balances
import { getEvmRegistryChains, normalizeChainId, sortAndDedupeChainSlugs } from '@/lib/chains/registry'
import { inferBitcoinAddressType, inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily, PersistedBalanceSnapshot, StoredContractType, TrackedAddress, Wallet } from '@/types/wallet'

export interface MigrationResultCounts {
  inputCount: number
  uniqueCount: number
  mergedDuplicatesCount: number
  byFamily: Record<ChainFamily, number>
}

export const getFamilyAddressKey = (family: ChainFamily, address: string): string => {
  const clean = address.trim()
  return family === 'evm' ? `${family}:${clean.toLowerCase()}` : `${family}:${clean}`
}

export const getAllEvmChainSlugs = (): string[] =>
  getEvmRegistryChains().map((c) => c.id)

const LEGACY_AUTO_EVM_SET = new Set(['ethereum', 'bnb', 'polygon', 'arbitrum', 'base', 'optimism', 'avalanche'])

const sanitizeLegacyAutoExpandedChains = (
  chains: string[] | undefined,
  primaryChain: string,
  balances?: Record<string, PersistedBalanceSnapshot>,
  chainTypes?: Record<string, StoredContractType>
): string[] | undefined => {
  if (!chains || chains.length === 0) return undefined
  const normalized = sortAndDedupeChainSlugs(chains)
  // If chains matches the exact 7-chain legacy getAllEvmChainSlugs() auto-fill and has no balances/types on the extra chains, prune to actual tracked chains
  if (
    normalized.length === LEGACY_AUTO_EVM_SET.size &&
    normalized.every((c) => LEGACY_AUTO_EVM_SET.has(c))
  ) {
    const activeKeys = new Set<string>([
      normalizeChainId(primaryChain),
      ...Object.keys(balances ?? {}).map((k) => normalizeChainId(k)),
      ...Object.keys(chainTypes ?? {}).map((k) => normalizeChainId(k)),
    ])
    if (activeKeys.size < LEGACY_AUTO_EVM_SET.size) {
      return Array.from(activeKeys)
    }
  }
  return normalized
}

export const mergeNotes = (noteA?: string | null, noteB?: string | null): string | undefined => {
  const parts = [noteA?.trim(), noteB?.trim()].filter((p): p is string => Boolean(p && p.length > 0))
  if (parts.length === 0) return undefined
  return Array.from(new Set(parts)).join(' · ')
}

export const mergeTags = (tagsA?: string[], tagsB?: string[]): string[] => {
  const set = new Set<string>()
  for (const t of [...(tagsA ?? []), ...(tagsB ?? [])]) {
    const clean = t.trim()
    if (clean) set.add(clean)
  }
  return Array.from(set)
}

export const mergeListIds = (listA?: string[], listB?: string[]): string[] => {
  const set = new Set<string>()
  for (const id of [...(listA ?? []), ...(listB ?? [])]) {
    const clean = id.trim()
    if (clean) set.add(clean)
  }
  return Array.from(set)
}

export const mergeChainsList = (
  existingChains?: string[],
  incomingChains?: string[],
  fallbackChain?: string,
  extraChains?: string[]
): string[] =>
  sortAndDedupeChainSlugs([
    ...(existingChains ?? []),
    ...(incomingChains ?? []),
    ...(extraChains ?? []),
    fallbackChain ?? '',
  ])

export const mergeBalancesMaps = (
  mapA?: Record<string, PersistedBalanceSnapshot>,
  mapB?: Record<string, PersistedBalanceSnapshot>,
  singleA?: PersistedBalanceSnapshot | null,
  chainA?: string,
  singleB?: PersistedBalanceSnapshot | null,
  chainB?: string
): Record<string, PersistedBalanceSnapshot> => {
  const out: Record<string, PersistedBalanceSnapshot> = {}
  if (mapA) {
    for (const [k, v] of Object.entries(mapA)) {
      const cleanK = normalizeChainId(k)
      const existing = out[cleanK]
      if (!existing || Date.parse(v.checkedAt) >= Date.parse(existing.checkedAt)) out[cleanK] = v
    }
  }
  if (singleA && chainA) {
    const cleanA = normalizeChainId(chainA)
    const existing = out[cleanA]
    if (!existing || Date.parse(singleA.checkedAt) >= Date.parse(existing.checkedAt)) out[cleanA] = singleA
  }
  if (mapB) {
    for (const [k, v] of Object.entries(mapB)) {
      const cleanK = normalizeChainId(k)
      const existing = out[cleanK]
      if (!existing || Date.parse(v.checkedAt) >= Date.parse(existing.checkedAt)) out[cleanK] = v
    }
  }
  if (singleB && chainB) {
    const cleanB = normalizeChainId(chainB)
    const existing = out[cleanB]
    if (!existing || Date.parse(singleB.checkedAt) >= Date.parse(existing.checkedAt)) out[cleanB] = singleB
  }
  return out
}

export const mergeChainTypesMaps = (
  typesA?: Record<string, StoredContractType>,
  typesB?: Record<string, StoredContractType>,
  contractTypeA?: StoredContractType,
  chainA?: string,
  contractTypeB?: StoredContractType,
  chainB?: string
): Record<string, StoredContractType> => {
  const out: Record<string, StoredContractType> = {}
  if (typesA) {
    for (const [k, v] of Object.entries(typesA)) out[normalizeChainId(k)] = v
  }
  if (contractTypeA && chainA) out[normalizeChainId(chainA)] = contractTypeA
  if (typesB) {
    for (const [k, v] of Object.entries(typesB)) out[normalizeChainId(k)] = v
  }
  if (contractTypeB && chainB) out[normalizeChainId(chainB)] = contractTypeB
  return out
}

export const migrateWalletsList = (wallets: Wallet[]): { merged: Wallet[]; counts: MigrationResultCounts } => {
  const map = new Map<string, Wallet>()
  let mergedDuplicatesCount = 0
  const fallbackNow = new Date().toISOString()

  for (const w of wallets) {
    const family = w.chainFamily ?? inferChainFamily(w)
    const normChain = normalizeChainId(w.chain)
    const key = getFamilyAddressKey(family, w.address)
    const existing = map.get(key)
    const cleanedChains = sanitizeLegacyAutoExpandedChains(w.chains, normChain, w.balances, w.chainTypes)
    const wCreated = w.createdAt && w.createdAt.trim() ? w.createdAt : fallbackNow
    const wUpdated = w.updatedAt && w.updatedAt.trim() ? w.updatedAt : wCreated

    if (!existing) {
      const balances = mergeBalancesMaps(w.balances, undefined, w.balance, normChain)
      const chainTypes = mergeChainTypesMaps(w.chainTypes)
      const chains = family === 'evm'
        ? mergeChainsList(cleanedChains, Object.keys(balances), normChain, Object.keys(chainTypes))
        : [normChain]
      map.set(key, {
        ...w,
        createdAt: wCreated,
        updatedAt: wUpdated,
        chainFamily: family,
        chain: normChain,
        chains,
        balances,
        ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
        addressType: inferBitcoinAddressType({ chainFamily: family, chain: normChain, address: w.address, addressType: w.addressType }),
      })
    } else {
      mergedDuplicatesCount += 1
      const mergedBalances = mergeBalancesMaps(existing.balances, w.balances, existing.balance, existing.chain, w.balance, normChain)
      const mergedChainTypes = mergeChainTypesMaps(existing.chainTypes, w.chainTypes)
      const mergedChains = mergeChainsList(existing.chains, cleanedChains, normChain, [
        ...Object.keys(mergedBalances),
        ...Object.keys(mergedChainTypes),
      ])
      const mergedNotes = mergeNotes(existing.notes, w.notes)
      const mergedTags = mergeTags(existing.tags, w.tags)
      const mergedListIds = mergeListIds(existing.listIds, w.listIds)
      const earliestCreated = existing.createdAt <= wCreated ? existing.createdAt : wCreated
      const latestUpdated = (existing.updatedAt ?? existing.createdAt) >= wUpdated ? (existing.updatedAt ?? existing.createdAt) : wUpdated

      map.set(key, {
        ...existing,
        label: existing.label || w.label,
        ...(existing.runId || w.runId ? { runId: existing.runId ?? w.runId } : {}),
        createdAt: earliestCreated,
        updatedAt: latestUpdated,
        chains: mergedChains,
        balances: mergedBalances,
        ...(mergedNotes ? { notes: mergedNotes } : {}),
        ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
        ...(mergedListIds.length > 0 ? { listIds: mergedListIds } : {}),
        ...(Object.keys(mergedChainTypes).length > 0 ? { chainTypes: mergedChainTypes } : {}),
        hasSecret: existing.hasSecret || w.hasSecret,
      })
    }
  }

  const merged = Array.from(map.values())
  const byFamily: Record<ChainFamily, number> = { evm: 0, bitcoin: 0, solana: 0, tron: 0, ed25519: 0, cosmos: 0, xrp: 0 }
  for (const item of merged) byFamily[item.chainFamily] = (byFamily[item.chainFamily] ?? 0) + 1

  return {
    merged,
    counts: { inputCount: wallets.length, uniqueCount: merged.length, mergedDuplicatesCount, byFamily },
  }
}

export const migrateTrackedAddressesList = (tracked: TrackedAddress[]): { merged: TrackedAddress[]; counts: MigrationResultCounts } => {
  const map = new Map<string, TrackedAddress>()
  let mergedDuplicatesCount = 0
  const fallbackNow = new Date().toISOString()

  for (const t of tracked) {
    const family = t.chainFamily ?? inferChainFamily(t)
    const normChain = normalizeChainId(t.chain)
    const key = getFamilyAddressKey(family, t.address)
    const existing = map.get(key)
    const cleanedChains = sanitizeLegacyAutoExpandedChains(t.chains, normChain, t.balances, t.chainTypes)
    const tCreated = t.createdAt && t.createdAt.trim() ? t.createdAt : fallbackNow
    const tUpdated = t.updatedAt && t.updatedAt.trim() ? t.updatedAt : tCreated

    if (!existing) {
      const balances = mergeBalancesMaps(t.balances, undefined, t.balance, normChain)
      const chainTypes = mergeChainTypesMaps(t.chainTypes, undefined, t.contractType, normChain)
      const chains = family === 'evm'
        ? mergeChainsList(cleanedChains, Object.keys(balances), normChain, Object.keys(chainTypes))
        : [normChain]
      map.set(key, {
        ...t,
        createdAt: tCreated,
        updatedAt: tUpdated,
        chainFamily: family,
        chain: normChain,
        chains,
        balances,
        ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
        addressType: inferBitcoinAddressType({ chainFamily: family, chain: normChain, address: t.address, addressType: t.addressType }),
      })
    } else {
      mergedDuplicatesCount += 1
      const mergedBalances = mergeBalancesMaps(existing.balances, t.balances, existing.balance, existing.chain, t.balance, normChain)
      const mergedChainTypes = mergeChainTypesMaps(existing.chainTypes, t.chainTypes, existing.contractType, existing.chain, t.contractType, normChain)
      const mergedChains = mergeChainsList(existing.chains, cleanedChains, normChain, [
        ...Object.keys(mergedBalances),
        ...Object.keys(mergedChainTypes),
      ])
      const mergedNotes = mergeNotes(existing.note, t.note)
      const mergedTags = mergeTags(existing.tags, t.tags)
      const mergedListIds = mergeListIds(existing.listIds, t.listIds)
      const earliestCreated = existing.createdAt <= tCreated ? existing.createdAt : tCreated
      const latestUpdated = (existing.updatedAt ?? existing.createdAt) >= tUpdated ? (existing.updatedAt ?? existing.createdAt) : tUpdated

      map.set(key, {
        ...existing,
        label: existing.label || t.label,
        ...(existing.runId || t.runId ? { runId: existing.runId ?? t.runId } : {}),
        createdAt: earliestCreated,
        updatedAt: latestUpdated,
        chains: mergedChains,
        balances: mergedBalances,
        tracked: existing.tracked || t.tracked,
        ...(mergedNotes ? { note: mergedNotes } : {}),
        ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
        ...(mergedListIds.length > 0 ? { listIds: mergedListIds } : {}),
        ...(Object.keys(mergedChainTypes).length > 0 ? { chainTypes: mergedChainTypes } : {}),
      })
    }
  }

  const merged = Array.from(map.values())
  const byFamily: Record<ChainFamily, number> = { evm: 0, bitcoin: 0, solana: 0, tron: 0, ed25519: 0, cosmos: 0, xrp: 0 }
  for (const item of merged) {
    const fam = item.chainFamily ?? 'evm'
    byFamily[fam] = (byFamily[fam] ?? 0) + 1
  }

  return {
    merged,
    counts: { inputCount: tracked.length, uniqueCount: merged.length, mergedDuplicatesCount, byFamily },
  }
}
