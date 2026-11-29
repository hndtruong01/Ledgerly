// lib/address-api-helpers.ts — Sanitization, secret guarding, DTO mapping, and snapshot mergers for address API
import type { WalletAddressDocument } from '@/lib/db/mongo'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { PersistedBalanceSnapshot, RemoteAddressDto, SeenInEntry } from '@/types/wallet'

export const MAX_SEEN_IN_ENTRIES = 20

const FORBIDDEN_SECRET_KEYS = [
  'secret', 'mnemonic', 'seedPhrase', 'privateKey', 'wif', 'seed',
  'encryptedSecret', 'encryptedSecrets', 'plaintextSecret',
]

export const hasForbiddenSecretField = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object') return false
  for (const key of FORBIDDEN_SECRET_KEYS) {
    if (key in obj) return true
  }
  if ('balance' in obj && obj.balance && typeof obj.balance === 'object') {
    const bal = obj.balance
    return FORBIDDEN_SECRET_KEYS.some((k) => k in bal)
  }
  return false
}

export const mergeSeenInEntries = (
  existing: SeenInEntry[] | undefined,
  incoming: SeenInEntry[] | undefined
): SeenInEntry[] => {
  const combined = [...(incoming ?? []), ...(existing ?? [])]
  const seen = new Set<string>()
  const out: SeenInEntry[] = []
  for (const item of combined) {
    const key = `${item.hash.trim().toLowerCase()}:${item.direction}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      hash: item.hash.trim(),
      block: Number(item.block) || 0,
      time: item.time,
      value: item.value,
      symbol: item.symbol,
      direction: item.direction,
      counterparty: item.counterparty.trim(),
      gasPrice: item.gasPrice,
      source: 'Activity',
    })
    if (out.length >= MAX_SEEN_IN_ENTRIES) break
  }
  return out
}

export const mergePersistedBalanceSnapshot = (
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
      ...(incoming.symbol || existing?.symbol ? { symbol: incoming.symbol ?? existing?.symbol } : {}),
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

export const toPublicDto = (doc: WalletAddressDocument): RemoteAddressDto => ({
  id: doc.id,
  label: doc.label,
  ...(doc.runId ? { runId: doc.runId } : {}),
  chain: doc.chain,
  ...(doc.chains && doc.chains.length > 0 ? { chains: doc.chains } : {}),
  ...(doc.chainFamily ? { chainFamily: doc.chainFamily } : {}),
  address: doc.address,
  ...(doc.type ? { type: doc.type } : {}),
  ...(doc.wordCount ? { wordCount: doc.wordCount } : {}),
  storageOrigin: 'mongodb',
  tracked: doc.tracked,
  ...(doc.trackedAt ? { trackedAt: doc.trackedAt } : {}),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt ?? doc.createdAt,
  ...(doc.tags && doc.tags.length > 0 ? { tags: doc.tags } : {}),
  ...(doc.listIds && doc.listIds.length > 0 ? { listIds: doc.listIds } : {}),
  ...(doc.note ? { note: doc.note } : {}),
  ...(doc.contractType ? { contractType: doc.contractType } : {}),
  ...(doc.chainTypes && Object.keys(doc.chainTypes).length > 0 ? { chainTypes: doc.chainTypes } : {}),
  ...(doc.seenIn && doc.seenIn.length > 0 ? { seenIn: doc.seenIn } : {}),
  ...(doc.balance ? { balance: doc.balance } : {}),
  ...(doc.balances && Object.keys(doc.balances).length > 0 ? { balances: doc.balances } : {}),
  ...(doc.isInternalBatch !== undefined ? { isInternalBatch: doc.isInternalBatch } : {}),
  ...(doc.isVaultRecovery !== undefined ? { isVaultRecovery: doc.isVaultRecovery } : {}),
})

export const mergeAddressTags = (existing?: string[], incoming?: string[]): string[] => {
  const s = new Set<string>()
  for (const t of [...(existing ?? []), ...(incoming ?? [])]) {
    const clean = t.trim()
    if (clean) s.add(clean)
  }
  return Array.from(s).slice(0, 20)
}

export const mergeAddressListIds = (existing?: string[], incoming?: string[]): string[] => {
  const s = new Set<string>()
  for (const id of [...(existing ?? []), ...(incoming ?? [])]) {
    const clean = id.trim()
    if (clean) s.add(clean)
  }
  return Array.from(s)
}
