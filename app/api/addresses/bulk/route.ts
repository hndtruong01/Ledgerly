// app/api/addresses/bulk/route.ts — Bulk public wallet address upsert endpoint enforcing writeWalletAddressRecord and watch-only non-overwrite rules
import { NextRequest, NextResponse } from 'next/server'
import {
  createAddressSchema, hasForbiddenSecretField, mergeAddressListIds, mergeAddressTags, mergeSeenInEntries,
} from '@/lib/address-api-schema'
import { MAX_BULK_ITEMS } from '@/lib/addresses/constants'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { getDeletedWalletKeySets, isDeletedOrNonMongoTarget } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { mergeChainsList, mergeChainTypesMaps } from '@/lib/wallet-family-migration'
import { createWalletEntityId, inferChainFamily, migrateWalletChainSlug } from '@/lib/wallet-store-helpers'

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || !Array.isArray(rawBody.items)) {
      return NextResponse.json({ error: 'items array is required' }, { status: 400 })
    }
    if (rawBody.items.length === 0 || rawBody.items.length > MAX_BULK_ITEMS) {
      return NextResponse.json({ error: `Items count must be between 1 and ${MAX_BULK_ITEMS}` }, { status: 400 })
    }
    const actionType: WalletWriteActionType =
      rawBody.actionType === 'auto-save-on-match' || rawBody.actionType === 'metadata-update' ? rawBody.actionType : 'manual-save'
    const autoSaveEnabled = Boolean(rawBody.autoSaveEnabled)
    if (actionType === 'auto-save-on-match' && !autoSaveEnabled) {
      return NextResponse.json({ error: 'Auto-save is OFF' }, { status: 400 })
    }
    const [col, deletedSets] = await Promise.all([getWalletAddressesCollection(), getDeletedWalletKeySets()])
    const candidateLowers = Array.from(new Set(rawBody.items.flatMap((it) => isRecord(it) && typeof it.address === 'string' ? [it.address.trim().toLowerCase()] : []).filter(Boolean)))
    const candidateRaw = Array.from(new Set(rawBody.items.flatMap((it) => isRecord(it) && typeof it.address === 'string' ? [it.address.trim()] : []).filter(Boolean)))
    const existingDocs = candidateLowers.length > 0
      ? await col.find({ $or: [{ addressLower: { $in: candidateLowers } }, { address: { $in: candidateRaw } }] }, { projection: { _id: 0 } }).toArray()
      : []
    const byAddressLower = new Map<string, WalletAddressDocument>()
    for (const d of existingDocs) byAddressLower.set(d.addressLower || d.address.toLowerCase(), d)

    const nowIso = nowVietnamIsoString()
    const ops: Array<{ updateOne: { filter: { addressLower: string }; update: { $set: WalletAddressDocument }; upsert: boolean } }> = []
    const failures: Array<{ address?: string; error: string }> = []
    let succeededCount = 0

    for (const rawItem of rawBody.items) {
      if (!isRecord(rawItem) || hasForbiddenSecretField(rawItem)) {
        failures.push({ error: 'Forbidden or malformed address item' })
        continue
      }
      const parsed = createAddressSchema.safeParse(rawItem)
      if (!parsed.success) {
        failures.push({ ...(typeof rawItem.address === 'string' ? { address: rawItem.address } : {}), error: parsed.error.issues[0]?.message ?? 'Invalid address item' })
        continue
      }
      const d = parsed.data
      const addrLower = d.address.trim().toLowerCase()
      const ex = byAddressLower.get(addrLower)
      if (isDeletedOrNonMongoTarget(deletedSets, { id: d.id, address: addrLower }) || (ex && d.type === 'watch' && (ex.type === 'key' || ex.type === 'seed'))) {
        succeededCount += 1
        continue
      }
      const chain = migrateWalletChainSlug({ chain: d.chain, chainFamily: d.chainFamily, address: d.address })
      const family = inferChainFamily({ chain, chainFamily: d.chainFamily, address: d.address })
      const doc: WalletAddressDocument = {
        id: ex?.id ?? d.id ?? createWalletEntityId('wal'), userId: auth.ctx.userId, family, chainFamily: family,
        ...(d.batchId || ex?.batchId ? { batchId: d.batchId ?? ex?.batchId } : {}),
        ...(d.runId || ex?.runId ? { runId: d.runId ?? ex?.runId } : {}),
        label: d.label.trim(), chain, chains: mergeChainsList(ex?.chains, d.chains, chain),
        address: d.address.trim(), addressLower: addrLower,
        type: d.type && d.type !== 'watch' ? d.type : ex?.type ?? d.type ?? 'watch',
        ...(d.wordCount ?? ex?.wordCount ? { wordCount: d.wordCount ?? ex?.wordCount } : {}),
        tracked: d.tracked ?? ex?.tracked ?? false, trackedAt: d.trackedAt !== undefined ? d.trackedAt : ex?.trackedAt ?? null,
        createdAt: ex?.createdAt ?? nowIso, updatedAt: nowIso,
        tags: mergeAddressTags(ex?.tags, d.tags), listIds: mergeAddressListIds(ex?.listIds, d.listIds),
        ...(d.note ?? ex?.note ? { note: d.note ?? ex?.note } : {}),
        ...(d.contractType ?? ex?.contractType ? { contractType: d.contractType ?? ex?.contractType } : {}),
        chainTypes: mergeChainTypesMaps(ex?.chainTypes, d.chainTypes, ex?.contractType, ex?.chain, d.contractType, chain),
        seenIn: mergeSeenInEntries(ex?.seenIn, d.seenIn),
        ...(ex?.balance ? { balance: ex.balance } : {}), ...(ex?.balances ? { balances: ex.balances } : {}),
        ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
        ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
      }
      ops.push({ updateOne: { filter: { addressLower: addrLower }, update: { $set: doc }, upsert: true } })
      succeededCount += 1
    }

    if (ops.length > 0) {
      await writeWalletAddressRecord(col, { actionType, autoSaveEnabled, execute: (c) => c.bulkWrite(ops, { ordered: false }) })
    }
    return NextResponse.json({ ok: failures.length === 0, succeededCount, failedCount: failures.length, failures })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Bulk address write failed' }, { status: 400 })
  }
}
