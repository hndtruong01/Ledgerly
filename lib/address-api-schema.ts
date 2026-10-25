// lib/address-api-schema.ts — Validation schemas, secret guard, seenIn merger (capped at 20), and balance snapshot merger for /api/addresses

import { z } from 'zod'
import { isValidBitcoinAddress } from '@/lib/btc'
import type { WalletAddressDocument } from '@/lib/db/mongo'
import type { PersistedBalanceSnapshot, PersistedBalanceStatus, RemoteAddressDto, SeenInEntry } from '@/types/wallet'

export const MAX_SEEN_IN_ENTRIES = 20

const FORBIDDEN_SECRET_KEYS = [
  'secret',
  'mnemonic',
  'seedPhrase',
  'privateKey',
  'wif',
  'seed',
  'encryptedSecret',
  'encryptedSecrets',
  'plaintextSecret',
]

const evmAddressRegex = /^0x[a-fA-F0-9]{40}$/

const isValidPublicChainAddress = (val: string): boolean => {
  const clean = val.trim()
  return evmAddressRegex.test(clean) || isValidBitcoinAddress(clean)
}

const tokenAmountSchema = z.union([
  z
    .object({
      raw: z.string().max(120),
      formatted: z.string().max(120),
    })
    .strict(),
  z.string().max(120).transform((val) => ({ raw: val, formatted: val })),
])

const statusSchema = z
  .enum(['ok', 'zero', 'error', 'rate_limited', 'OK', 'funded', 'Rate limited', 'Offline'])
  .transform((val): PersistedBalanceStatus => {
    if (val === 'OK' || val === 'funded' || val === 'ok') return 'ok'
    if (val === 'Rate limited' || val === 'rate_limited') return 'rate_limited'
    if (val === 'Offline' || val === 'error') return 'error'
    return 'zero'
  })

export const balanceSnapshotSchema = z
  .object({
    eth: tokenAmountSchema,
    usdt: tokenAmountSchema,
    usdc: tokenAmountSchema,
    status: statusSchema,
    endpoint: z.string().max(300),
    blockNumber: z.number().int().nonnegative().nullable(),
    checkedAt: z.string().min(1).max(64),
    lastErrorAt: z.string().min(1).max(64).optional(),
    confirmedSats: z.number().int().optional(),
    unconfirmedSats: z.number().int().optional(),
  })
  .strict()

export const seenInEntrySchema = z
  .object({
    hash: z.string().min(1).max(100),
    block: z.number().int().nonnegative(),
    time: z.string().min(1).max(64),
    value: z.string().max(120),
    symbol: z.string().min(1).max(32),
    direction: z.enum(['In', 'Out']),
    counterparty: z.string().max(120),
    gasPrice: z.string().max(64),
    source: z.literal('Activity').default('Activity'),
  })
  .strict()

export const createAddressSchema = z
  .object({
    id: z.string().min(1).optional(),
    label: z.string().min(1).max(120),
    chain: z.string().min(1).max(60),
    address: z.string().refine(isValidPublicChainAddress, 'Invalid EVM or Bitcoin address format'),
    type: z.enum(['watch', 'seed', 'key']).optional(),
    tracked: z.boolean().default(true),
    tags: z.array(z.string().max(40)).max(20).optional(),
    note: z.string().max(500).optional(),
    contractType: z.enum(['EOA', 'Contract']).optional(),
    seenIn: z.array(seenInEntrySchema).max(MAX_SEEN_IN_ENTRIES).optional(),
    balance: balanceSnapshotSchema.nullable().optional(),
  })
  .strict()

export const updateAddressSchema = z
  .object({
    id: z.string().min(1).optional(),
    chain: z.string().min(1).max(60).optional(),
    address: z.string().refine(isValidPublicChainAddress, 'Invalid EVM or Bitcoin address format').optional(),
    label: z.string().min(1).max(120).optional(),
    type: z.enum(['watch', 'seed', 'key']).optional(),
    tracked: z.boolean().optional(),
    tags: z.array(z.string().max(40)).max(20).optional(),
    note: z.string().max(500).optional(),
    contractType: z.enum(['EOA', 'Contract']).optional(),
    seenIn: z.array(seenInEntrySchema).max(MAX_SEEN_IN_ENTRIES).optional(),
    balance: balanceSnapshotSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.id?.trim() || data.address?.trim()), {
    message: 'Either id or address must be provided in PATCH payload',
  })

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

export const mergeAddressTags = (existing?: string[], incoming?: string[]): string[] => {
  const s = new Set<string>()
  for (const t of [...(existing ?? []), ...(incoming ?? [])]) {
    const clean = t.trim()
    if (clean) s.add(clean)
  }
  return Array.from(s).slice(0, 20)
}

export const hasForbiddenSecretField = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object') return false
  for (const key of FORBIDDEN_SECRET_KEYS) {
    if (key in obj) return true
  }
  const rec = obj as Record<string, unknown>
  if (rec.balance && typeof rec.balance === 'object') {
    return FORBIDDEN_SECRET_KEYS.some((k) => k in (rec.balance as Record<string, unknown>))
  }
  return false
}

export const mergePersistedBalanceSnapshot = (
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

export const toPublicDto = (doc: WalletAddressDocument): RemoteAddressDto => ({
  id: doc.id,
  label: doc.label,
  chain: doc.chain,
  address: doc.address,
  ...(doc.type ? { type: doc.type } : {}),
  tracked: doc.tracked,
  createdAt: doc.createdAt,
  ...(doc.tags && doc.tags.length > 0 ? { tags: doc.tags } : {}),
  ...(doc.note ? { note: doc.note } : {}),
  ...(doc.contractType ? { contractType: doc.contractType } : {}),
  ...(doc.seenIn && doc.seenIn.length > 0 ? { seenIn: doc.seenIn } : {}),
  ...(doc.balance ? { balance: doc.balance } : {}),
})

