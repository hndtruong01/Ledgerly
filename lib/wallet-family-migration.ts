// lib/wallet-family-migration.ts — Unify wallets by (chainFamily, address), merge EVM duplicates, union chains, notes, tags & balances

import { getEvmRegistryChains, normalizeChainId } from '@/lib/chains/registry'
import { inferBitcoinAddressType, inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily, PersistedBalanceSnapshot, TrackedAddress, Wallet } from '@/types/wallet'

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

export const mergeNotes = (noteA?: string | null, noteB?: string | null): string | undefined => {
  const parts = [noteA?.trim(), noteB?.trim()].filter((p): p is string => Boolean(p && p.length > 0))
  if (parts.length === 0) return undefined
  const unique = Array.from(new Set(parts))
  return unique.join(' · ')
}

export const mergeTags = (tagsA?: string[], tagsB?: string[]): string[] => {
  const set = new Set<string>()
  for (const t of [...(tagsA ?? []), ...(tagsB ?? [])]) {
    const clean = t.trim()
    if (clean) set.add(clean)
  }
  return Array.from(set)
}

export const mergeChainsList = (existingChains?: string[], incomingChains?: string[], fallbackChain?: string): string[] => {
  const set = new Set<string>()
  for (const c of [...(existingChains ?? []), ...(incomingChains ?? []), fallbackChain ?? '']) {
    const clean = normalizeChainId(c)
    if (clean) set.add(clean)
  }
  return Array.from(set)
}

export const mergeBalancesMaps = (
  mapA?: Record<string, PersistedBalanceSnapshot>,
  mapB?: Record<string, PersistedBalanceSnapshot>,
  singleA?: PersistedBalanceSnapshot | null,
  chainA?: string,
  singleB?: PersistedBalanceSnapshot | null,
  chainB?: string
): Record<string, PersistedBalanceSnapshot> => {
  const out: Record<string, PersistedBalanceSnapshot> = { ...(mapA ?? {}) }
  if (singleA && chainA) out[normalizeChainId(chainA)] = singleA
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
  typesA?: Record<string, 'EOA' | 'Contract'>,
  typesB?: Record<string, 'EOA' | 'Contract'>,
  contractTypeA?: 'EOA' | 'Contract',
  chainA?: string,
  contractTypeB?: 'EOA' | 'Contract',
  chainB?: string
): Record<string, 'EOA' | 'Contract'> => {
  const out: Record<string, 'EOA' | 'Contract'> = { ...(typesA ?? {}) }
  if (contractTypeA && chainA) out[normalizeChainId(chainA)] = contractTypeA
  if (typesB) Object.assign(out, typesB)
  if (contractTypeB && chainB) out[normalizeChainId(chainB)] = contractTypeB
  return out
}

export const migrateWalletsList = (wallets: Wallet[]): { merged: Wallet[]; counts: MigrationResultCounts } => {
  const map = new Map<string, Wallet>()
  let mergedDuplicatesCount = 0

  for (const w of wallets) {
    const family = w.chainFamily ?? inferChainFamily(w)
    const normChain = normalizeChainId(w.chain)
    const key = getFamilyAddressKey(family, w.address)
    const existing = map.get(key)

    if (!existing) {
      const chains = family === 'evm' ? (w.chains && w.chains.length > 0 ? mergeChainsList(w.chains, undefined, normChain) : getAllEvmChainSlugs()) : [normChain]
      const balances = mergeBalancesMaps(w.balances, undefined, w.balance, normChain)
      map.set(key, {
        ...w,
        chainFamily: family,
        chain: normChain,
        chains,
        balances,
        addressType: inferBitcoinAddressType({ chainFamily: family, chain: normChain, address: w.address, addressType: w.addressType }),
      })
    } else {
      mergedDuplicatesCount += 1
      const mergedChains = mergeChainsList(existing.chains, w.chains, normChain)
      const mergedBalances = mergeBalancesMaps(existing.balances, w.balances, existing.balance, existing.chain, w.balance, normChain)
      const mergedNotes = mergeNotes(existing.notes, w.notes)
      const mergedTags = mergeTags(existing.tags, w.tags)
      const mergedChainTypes = mergeChainTypesMaps(existing.chainTypes, w.chainTypes)

      map.set(key, {
        ...existing,
        label: existing.label || w.label,
        chains: mergedChains,
        balances: mergedBalances,
        ...(mergedNotes ? { notes: mergedNotes } : {}),
        ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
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

  for (const t of tracked) {
    const family = t.chainFamily ?? inferChainFamily(t)
    const normChain = normalizeChainId(t.chain)
    const key = getFamilyAddressKey(family, t.address)
    const existing = map.get(key)

    if (!existing) {
      const chains = family === 'evm' ? (t.chains && t.chains.length > 0 ? mergeChainsList(t.chains, undefined, normChain) : getAllEvmChainSlugs()) : [normChain]
      const balances = mergeBalancesMaps(t.balances, undefined, t.balance, normChain)
      const chainTypes = mergeChainTypesMaps(t.chainTypes, undefined, t.contractType, normChain)
      map.set(key, {
        ...t,
        chainFamily: family,
        chain: normChain,
        chains,
        balances,
        ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
        addressType: inferBitcoinAddressType({ chainFamily: family, chain: normChain, address: t.address, addressType: t.addressType }),
      })
    } else {
      mergedDuplicatesCount += 1
      const mergedChains = mergeChainsList(existing.chains, t.chains, normChain)
      const mergedBalances = mergeBalancesMaps(existing.balances, t.balances, existing.balance, existing.chain, t.balance, normChain)
      const mergedNotes = mergeNotes(existing.note, t.note)
      const mergedTags = mergeTags(existing.tags, t.tags)
      const mergedChainTypes = mergeChainTypesMaps(existing.chainTypes, t.chainTypes, existing.contractType, existing.chain, t.contractType, normChain)

      map.set(key, {
        ...existing,
        label: existing.label || t.label,
        chains: mergedChains,
        balances: mergedBalances,
        tracked: existing.tracked || t.tracked,
        ...(mergedNotes ? { note: mergedNotes } : {}),
        ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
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
