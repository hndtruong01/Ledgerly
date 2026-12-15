// lib/address-api-schema.ts — Validation schemas, secret guard, seenIn merger, and balance snapshot merger for /api/addresses
import { z } from 'zod'
import {
  hasForbiddenSecretField,
  MAX_SEEN_IN_ENTRIES,
  mergeAddressListIds,
  mergeAddressTags,
  mergePersistedBalanceSnapshot,
  mergeSeenInEntries,
  toPublicDto,
} from '@/lib/address-api-helpers'
import { isValidBitcoinAddress } from '@/lib/btc'
import { isValidSolanaAddress } from '@/lib/chains/solana'
import { isValidTronAddress } from '@/lib/chains/tron'
import type { PersistedBalanceStatus } from '@/types/wallet'

export {
  hasForbiddenSecretField,
  MAX_SEEN_IN_ENTRIES,
  mergeAddressListIds,
  mergeAddressTags,
  mergePersistedBalanceSnapshot,
  mergeSeenInEntries,
  toPublicDto,
}

const evmAddressRegex = /^0x[a-fA-F0-9]{40}$/

export const isValidPublicChainAddress = (val: string): boolean => {
  const clean = val.trim()
  return (
    evmAddressRegex.test(clean) ||
    isValidBitcoinAddress(clean) ||
    isValidSolanaAddress(clean) ||
    isValidTronAddress(clean)
  )
}

const tokenAmountSchema = z.union([
  z.object({ raw: z.string().max(120), formatted: z.string().max(120) }).strict(),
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

const storedContractTypeSchema = z.enum(['EOA', 'Contract', 'Address', 'Unchecked', 'pending', 'Unknown'])

export const balanceSnapshotSchema = z
  .object({
    eth: tokenAmountSchema,
    usdt: tokenAmountSchema,
    usdc: tokenAmountSchema,
    chain: z.string().max(60).optional(),
    symbol: z.string().max(32).optional(),
    status: statusSchema,
    endpoint: z.string().max(300),
    blockNumber: z.number().int().nonnegative().nullable(),
    checkedAt: z.string().min(1).max(64),
    lastErrorAt: z.string().min(1).max(64).optional(),
    confirmedSats: z.number().int().optional(),
    unconfirmedSats: z.number().int().optional(),
    nonce: z.number().int().nonnegative().optional(),
    hasCode: z.boolean().optional(),
    txCount: z.number().int().nonnegative().optional(),
    activityState: z.enum(['Fresh', 'Active']).optional(),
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
    batchId: z.string().max(80).optional(),
    runId: z.string().max(80).optional(),
    label: z.string().min(1).max(120),
    chain: z.string().min(1).max(60),
    chains: z.array(z.string().max(60)).max(20).optional(),
    chainFamily: z.enum(['evm', 'bitcoin', 'solana', 'tron']).optional(),
    address: z.string().refine(isValidPublicChainAddress, 'Invalid address format for supported chains'),
    type: z.enum(['watch', 'seed', 'key']).optional(),
    wordCount: z.union([z.literal(12), z.literal(24)]).optional(),
    tracked: z.boolean().default(false),
    trackedAt: z.string().max(64).nullable().optional(),
    tags: z.array(z.string().max(40)).max(20).optional(),
    listIds: z.array(z.string().min(1).max(80)).optional(),
    note: z.string().max(500).optional(),
    contractType: storedContractTypeSchema.optional(),
    chainTypes: z.record(z.string(), storedContractTypeSchema).optional(),
    seenIn: z.array(seenInEntrySchema).max(MAX_SEEN_IN_ENTRIES).optional(),
    balance: balanceSnapshotSchema.nullable().optional(),
    balances: z.record(z.string(), balanceSnapshotSchema).optional(),
    isInternalBatch: z.boolean().optional(),
    isVaultRecovery: z.boolean().optional(),
  })
  .strict()

export const updateAddressSchema = z
  .object({
    id: z.string().min(1).optional(),
    batchId: z.string().max(80).optional(),
    runId: z.string().max(80).optional(),
    chain: z.string().min(1).max(60).optional(),
    chains: z.array(z.string().max(60)).max(20).optional(),
    chainFamily: z.enum(['evm', 'bitcoin', 'solana', 'tron']).optional(),
    address: z.string().refine(isValidPublicChainAddress, 'Invalid address format for supported chains').optional(),
    label: z.string().min(1).max(120).optional(),
    type: z.enum(['watch', 'seed', 'key']).optional(),
    wordCount: z.union([z.literal(12), z.literal(24)]).optional(),
    tracked: z.boolean().optional(),
    trackedAt: z.string().max(64).nullable().optional(),
    isInternalBatch: z.boolean().optional(),
    isVaultRecovery: z.boolean().optional(),
    tags: z.array(z.string().max(40)).max(20).optional(),
    replaceTags: z.boolean().optional(),
    listIds: z.array(z.string().min(1).max(80)).optional(),
    replaceListIds: z.boolean().optional(),
    note: z.string().max(500).optional(),
    contractType: storedContractTypeSchema.optional(),
    chainTypes: z.record(z.string(), storedContractTypeSchema).optional(),
    seenIn: z.array(seenInEntrySchema).max(MAX_SEEN_IN_ENTRIES).optional(),
    balance: balanceSnapshotSchema.optional(),
    balances: z.record(z.string(), balanceSnapshotSchema).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.id?.trim() || data.address?.trim()), {
    message: 'Either id or address must be provided in PATCH payload',
  })
