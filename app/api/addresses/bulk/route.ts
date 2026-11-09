// app/api/addresses/bulk/route.ts — Bulk upsert endpoint (max 500 items/request) by (userId, family, address) with batched bulkWrite and partial failure report
import { NextRequest, NextResponse } from 'next/server'
import type { AnyBulkWriteOperation } from 'mongodb'
import { createAddressSchema, hasForbiddenSecretField, mergeAddressListIds } from '@/lib/address-api-schema'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getDeletedWalletKeySets, isDeletedOrNonMongoTarget } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
import { getAllEvmChainSlugs, mergeTags } from '@/lib/wallet-family-migration'
import { MAX_BULK_ITEMS } from '@/lib/addresses/constants'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily } from '@/types/wallet'

const isWalletWriteActionType = (val: unknown): val is WalletWriteActionType =>
  val === 'manual-save' || val === 'auto-save-on-match' || val === 'metadata-update'

const getAddressHint = (val: unknown): string | undefined =>
  typeof val === 'object' && val !== null && 'address' in val && typeof val.address === 'string'
    ? val.address
    : undefined

const parseBulkRequestBody = (
  raw: unknown,
): {
  items: unknown[]
  actionType: WalletWriteActionType
  autoSaveEnabled?: boolean
  error?: string
} => {
  if (Array.isArray(raw)) {
    return { items: raw, actionType: 'manual-save' }
  }
  if (typeof raw !== 'object' || raw === null) {
    return { items: [], actionType: 'manual-save', error: 'Invalid bulk addresses payload' }
  }
  let actionType: WalletWriteActionType = 'manual-save'
  if ('actionType' in raw && raw.actionType !== undefined) {
    if (!isWalletWriteActionType(raw.actionType)) {
      return { items: [], actionType: 'manual-save', error: 'Invalid actionType' }
    }
    actionType = raw.actionType
  }
  let autoSaveEnabled: boolean | undefined
  if ('autoSaveEnabled' in raw && raw.autoSaveEnabled !== undefined) {
    if (typeof raw.autoSaveEnabled !== 'boolean') {
      return { items: [], actionType: 'manual-save', error: 'Invalid autoSaveEnabled flag' }
    }
    autoSaveEnabled = raw.autoSaveEnabled
  }
  const items: unknown[] = 'items' in raw && Array.isArray(raw.items) ? raw.items : []
  return { items, actionType, autoSaveEnabled }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const raw: unknown = await req.json()
    const { items, actionType, autoSaveEnabled, error: bodyError } = parseBulkRequestBody(raw)
    if (bodyError) {
      return NextResponse.json({ error: bodyError }, { status: 400 })
    }

    if (items.length === 0) {
      return NextResponse.json({ error: 'Items array must not be empty' }, { status: 400 })
    }
    if (items.length > MAX_BULK_ITEMS) {
      return NextResponse.json({ error: `Bulk limit exceeded: maximum ${MAX_BULK_ITEMS} items per request` }, { status: 400 })
    }

    const [col, deletedSets] = await Promise.all([getWalletAddressesCollection(), getDeletedWalletKeySets()])
    const userId = auth.ctx.userId
    const upsertedIds: string[] = []
    const failures: Array<{ index: number; address?: string; error: string }> = []
    const bulkOps: Array<AnyBulkWriteOperation<WalletAddressDocument>> = []
    const nowIso = new Date().toISOString()

    for (let i = 0; i < items.length; i += 1) {
      const rawItem = items[i]
      if (hasForbiddenSecretField(rawItem)) {
        failures.push({ index: i, error: 'Security Violation: Secrets are forbidden on /api/addresses/bulk' })
        continue
      }
      const parsed = createAddressSchema.safeParse(rawItem)
      if (!parsed.success) {
        failures.push({ index: i, address: getAddressHint(rawItem), error: parsed.error.issues[0]?.message ?? 'Invalid address item' })
        continue
      }
      const d = parsed.data
      const chainClean = d.chain.trim().toLowerCase()
      const addressTrimmed = d.address.trim()
      const family: ChainFamily = d.chainFamily ?? inferChainFamily({ chain: chainClean, address: addressTrimmed })
      const canonicalAddr = family === 'evm' ? addressTrimmed.toLowerCase() : addressTrimmed
      const batchId = d.batchId?.trim()
      const runId = d.runId?.trim()
      const docId = d.id?.trim() || crypto.randomUUID()
      if (isDeletedOrNonMongoTarget(deletedSets, { id: docId, address: canonicalAddr })) {
        continue
      }
      const initialChains = d.chains?.length ? d.chains : family === 'evm' ? getAllEvmChainSlugs() : [chainClean]
      const tracked = d.tracked ?? false
      const resolvedTrackedAt = tracked ? (d.trackedAt ?? nowIso) : null
      const cleanListIds = d.listIds ? mergeAddressListIds([], d.listIds) : []

      // Promote watch -> key/seed via $set; place watch in $setOnInsert so an existing key/seed is never overwritten
      const setFields: Partial<WalletAddressDocument> = {
        userId,
        family,
        chainFamily: family,
        label: d.label.trim(),
        chain: chainClean,
        chains: initialChains,
        address: addressTrimmed,
        addressLower: canonicalAddr,
        tracked,
        ...(resolvedTrackedAt ? { trackedAt: resolvedTrackedAt } : {}),
        updatedAt: nowIso,
        ...(batchId ? { batchId } : {}),
        ...(runId ? { runId } : {}),
        ...(d.type === 'key' || d.type === 'seed' ? { type: d.type } : {}),
        ...(d.tags ? { tags: mergeTags([], d.tags) } : {}),
        ...(d.note ? { note: d.note.trim() } : {}),
        ...(d.contractType ? { contractType: d.contractType } : {}),
        ...(d.chainTypes ? { chainTypes: d.chainTypes } : {}),
        ...(d.seenIn?.length ? { seenIn: d.seenIn } : {}),
        ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
        ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
      }

      const setOnInsertFields: Partial<WalletAddressDocument> = {
        id: docId,
        createdAt: nowIso,
        ...(d.type === 'watch' || !d.type ? { type: 'watch' } : {}),
      }

      bulkOps.push({
        updateOne: {
          filter: { chainFamily: family, addressLower: canonicalAddr },
          update: {
            $set: setFields,
            $setOnInsert: setOnInsertFields,
            ...(cleanListIds.length > 0 ? { $addToSet: { listIds: { $each: cleanListIds } } } : {}),
          },
          upsert: true,
        },
      })
      upsertedIds.push(docId)
    }

    if (bulkOps.length > 0) {
      await writeWalletAddressRecord(col, {
        actionType,
        autoSaveEnabled,
        execute: async (c) => {
          if (typeof c.bulkWrite === 'function') {
            return c.bulkWrite(bulkOps, { ordered: false })
          }
          for (const op of bulkOps) {
            if ('updateOne' in op && op.updateOne) {
              await c.updateOne(op.updateOne.filter, op.updateOne.update, { upsert: op.updateOne.upsert })
            }
          }
          return undefined
        },
      })
    }

    return NextResponse.json({
      ok: failures.length === 0,
      total: items.length,
      succeededCount: upsertedIds.length,
      failedCount: failures.length,
      upsertedIds,
      failures,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Bulk address upsert failed' }, { status: 500 })
  }
}
