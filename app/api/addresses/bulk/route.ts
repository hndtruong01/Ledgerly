// app/api/addresses/bulk/route.ts — Bulk upsert endpoint (max 500 items/request) by (userId, family, address) with batched bulkWrite and partial failure report
import { NextRequest, NextResponse } from 'next/server'
import type { AnyBulkWriteOperation } from 'mongodb'
import { createAddressSchema, hasForbiddenSecretField } from '@/lib/address-api-schema'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
import { getAllEvmChainSlugs, mergeTags } from '@/lib/wallet-family-migration'
import { MAX_BULK_ITEMS } from '@/lib/addresses/constants'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily } from '@/types/wallet'

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const raw: unknown = await req.json()
    if (!raw || typeof raw !== 'object') {
      return NextResponse.json({ error: 'Invalid bulk addresses payload' }, { status: 400 })
    }
    const items: unknown[] = Array.isArray((raw as { items?: unknown[] }).items)
      ? ((raw as { items: unknown[] }).items)
      : Array.isArray(raw) ? raw : []

    if (items.length === 0) {
      return NextResponse.json({ error: 'Items array must not be empty' }, { status: 400 })
    }
    if (items.length > MAX_BULK_ITEMS) {
      return NextResponse.json({ error: `Bulk limit exceeded: maximum ${MAX_BULK_ITEMS} items per request` }, { status: 400 })
    }

    const col = await getWalletAddressesCollection()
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
        const addrHint = typeof (rawItem as { address?: unknown })?.address === 'string' ? (rawItem as { address: string }).address : undefined
        failures.push({ index: i, address: addrHint, error: parsed.error.issues[0]?.message ?? 'Invalid address item' })
        continue
      }
      const d = parsed.data
      const chainClean = d.chain.trim().toLowerCase()
      const family: ChainFamily = d.chainFamily ?? inferChainFamily({ chain: chainClean, address: d.address })
      const canonicalAddr = family === 'evm' ? d.address.trim().toLowerCase() : d.address.trim()
      const batchId = d.batchId?.trim() || (typeof (rawItem as { batchId?: unknown })?.batchId === 'string' ? (rawItem as { batchId: string }).batchId.trim() : undefined)
      const runId = d.runId?.trim() || (typeof (rawItem as { runId?: unknown })?.runId === 'string' ? (rawItem as { runId: string }).runId.trim() : undefined)
      const docId = d.id?.trim() || crypto.randomUUID()
      const initialChains = d.chains?.length ? d.chains : family === 'evm' ? getAllEvmChainSlugs() : [chainClean]
      const tracked = d.tracked ?? false
      const resolvedTrackedAt = tracked ? (d.trackedAt ?? nowIso) : null

      const setFields: Partial<WalletAddressDocument> = {
        userId,
        family,
        chainFamily: family,
        label: d.label.trim(),
        chain: chainClean,
        chains: initialChains,
        address: d.address.trim(),
        addressLower: canonicalAddr,
        tracked,
        ...(resolvedTrackedAt ? { trackedAt: resolvedTrackedAt } : {}),
        updatedAt: nowIso,
        ...(batchId ? { batchId } : {}),
        ...(runId ? { runId } : {}),
        ...(d.type ? { type: d.type } : {}),
        ...(d.tags ? { tags: mergeTags([], d.tags) } : {}),
        ...(d.note ? { note: d.note.trim() } : {}),
        ...(d.contractType ? { contractType: d.contractType } : {}),
        ...(d.seenIn?.length ? { seenIn: d.seenIn } : {}),
        ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
        ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
      }

      bulkOps.push({
        updateOne: {
          filter: { userId, family, address: d.address.trim() },
          update: { $set: setFields, $setOnInsert: { id: docId, createdAt: nowIso } },
          upsert: true,
        },
      })
      upsertedIds.push(docId)
    }

    if (bulkOps.length > 0) {
      await writeWalletAddressRecord(col, {
        actionType: 'manual-save',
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
