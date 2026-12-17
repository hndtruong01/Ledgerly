// lib/addresses/bulk-upsert.ts — Guarded bulk address upsert processor enforcing chunk deduplication, key/seed protection, and watch insert-only writes
import { NextResponse } from 'next/server'
import type { AnyBulkWriteOperation, BulkWriteOptions, Filter } from 'mongodb'
import {
  createAddressSchema,
  hasForbiddenSecretField,
  mergeAddressListIds,
  mergeAddressTags,
  mergeSeenInEntries,
} from '@/lib/address-api-schema'
import { buildWalletUpsertUpdate, resolveMergedContractType } from '@/lib/addresses/contract-type-merge'
import { MAX_BULK_ITEMS } from '@/lib/addresses/constants'
import { isDeletedOrNonMongoTarget, type DeletedWalletKeySets } from '@/lib/db/deleted-wallets'
import type { WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { mergeChainsList, mergeChainTypesMaps, mergeNotes } from '@/lib/wallet-family-migration'
import { createWalletEntityId, inferChainFamily, migrateWalletChainSlug } from '@/lib/wallet-store-helpers'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

interface StagedBulkEntry {
  doc: WalletAddressDocument
  hasExisting: boolean
}

export interface BulkWalletAddressesCollection {
  find: (
    filter: Filter<WalletAddressDocument>,
    options?: { projection?: Record<string, 0 | 1> },
  ) => { toArray: () => Promise<WalletAddressDocument[]> }
  bulkWrite: (
    operations: ReadonlyArray<AnyBulkWriteOperation<WalletAddressDocument>>,
    options?: BulkWriteOptions,
  ) => Promise<unknown>
}

export const executeBulkAddressesUpsert = async (params: {
  rawBody: unknown
  userId: string
  col: BulkWalletAddressesCollection
  deletedSets: DeletedWalletKeySets
}): Promise<NextResponse> => {
  const { rawBody, userId, col, deletedSets } = params
  if (!isRecord(rawBody) || !Array.isArray(rawBody.items)) {
    return NextResponse.json({ error: 'items array is required' }, { status: 400 })
  }
  if (rawBody.items.length === 0 || rawBody.items.length > MAX_BULK_ITEMS) {
    return NextResponse.json({ error: `Items count must be between 1 and ${MAX_BULK_ITEMS}` }, { status: 400 })
  }
  const actionType: WalletWriteActionType =
    rawBody.actionType === 'auto-save-on-match' || rawBody.actionType === 'metadata-update'
      ? rawBody.actionType
      : 'manual-save'
  const autoSaveEnabled = Boolean(rawBody.autoSaveEnabled)
  if (actionType === 'auto-save-on-match' && !autoSaveEnabled) {
    return NextResponse.json({ error: 'Auto-save is OFF' }, { status: 400 })
  }

  const candidateLowers = Array.from(
    new Set(rawBody.items.flatMap((it) => (isRecord(it) && typeof it.address === 'string' ? [it.address.trim().toLowerCase()] : [])).filter(Boolean)),
  )
  const candidateRaw = Array.from(
    new Set(rawBody.items.flatMap((it) => (isRecord(it) && typeof it.address === 'string' ? [it.address.trim()] : [])).filter(Boolean)),
  )
  const existingDocs = candidateLowers.length > 0
    ? await col.find({ $or: [{ addressLower: { $in: candidateLowers } }, { address: { $in: candidateRaw } }] }, { projection: { _id: 0 } }).toArray()
    : []
  const byAddressLower = new Map<string, WalletAddressDocument>()
  for (const d of existingDocs) {
    byAddressLower.set((d.addressLower || d.address.trim()).toLowerCase(), d)
  }

  const nowIso = nowVietnamIsoString()
  const stagedByAddr = new Map<string, StagedBulkEntry>()
  const failures: Array<{ address?: string; error: string }> = []
  let succeededCount = 0

  for (const rawItem of rawBody.items) {
    if (!isRecord(rawItem) || hasForbiddenSecretField(rawItem)) {
      failures.push({ error: 'Forbidden or malformed address item' })
      continue
    }
    const parsed = createAddressSchema.safeParse(rawItem)
    if (!parsed.success) {
      failures.push({
        ...(typeof rawItem.address === 'string' ? { address: rawItem.address } : {}),
        error: parsed.error.issues[0]?.message ?? 'Invalid address item',
      })
      continue
    }
    const d = parsed.data
    const addrLower = d.address.trim().toLowerCase()
    const incomingType = d.type ?? 'watch'
    const ex = byAddressLower.get(addrLower)

    if (isDeletedOrNonMongoTarget(deletedSets, { id: d.id, address: addrLower })) {
      succeededCount += 1
      continue
    }
    if (ex && (ex.type === 'key' || ex.type === 'seed')) {
      succeededCount += 1
      continue
    }

    const chain = migrateWalletChainSlug({ chain: d.chain, chainFamily: d.chainFamily, address: d.address })
    const family = inferChainFamily({ chain, chainFamily: d.chainFamily, address: d.address })
    const staged = stagedByAddr.get(addrLower)
    if (staged) {
      const prev = staged.doc
      const mergedNote = mergeNotes(prev.note, d.note)
      const mergedType = d.type && d.type !== 'watch' ? d.type : prev.type ?? 'watch'
      const mergedContractType = resolveMergedContractType(prev.contractType, d.contractType)
      stagedByAddr.set(addrLower, {
        hasExisting: staged.hasExisting,
        doc: {
          ...prev,
          ...(d.batchId ? { batchId: prev.batchId ?? d.batchId } : {}),
          ...(d.runId ? { runId: prev.runId ?? d.runId } : {}),
          chains: mergeChainsList(prev.chains, d.chains, chain),
          type: mergedType,
          ...(d.wordCount ?? prev.wordCount ? { wordCount: d.wordCount ?? prev.wordCount } : {}),
          tracked: prev.tracked || d.tracked,
          trackedAt: prev.trackedAt ?? d.trackedAt ?? null,
          updatedAt: nowIso,
          tags: mergeAddressTags(prev.tags, d.tags),
          listIds: mergeAddressListIds(prev.listIds, d.listIds),
          ...(mergedNote ? { note: mergedNote } : {}),
          ...(mergedContractType ? { contractType: mergedContractType } : {}),
          chainTypes: mergeChainTypesMaps(prev.chainTypes, d.chainTypes, prev.contractType, prev.chain, d.contractType, chain),
          seenIn: mergeSeenInEntries(prev.seenIn, d.seenIn),
          ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
          ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
        },
      })
      succeededCount += 1
      continue
    }

    const resolvedContractType = resolveMergedContractType(ex?.contractType, d.contractType)
    const mergedNote = mergeNotes(ex?.note, d.note)
    const doc: WalletAddressDocument = {
      id: ex?.id ?? d.id ?? createWalletEntityId('wal'),
      userId,
      family,
      chainFamily: family,
      ...(d.batchId || ex?.batchId ? { batchId: d.batchId ?? ex?.batchId } : {}),
      ...(d.runId || ex?.runId ? { runId: d.runId ?? ex?.runId } : {}),
      label: ex && incomingType === 'watch' ? ex.label : d.label.trim(),
      chain,
      chains: mergeChainsList(ex?.chains, d.chains, chain),
      address: d.address.trim(),
      addressLower: addrLower,
      type: incomingType !== 'watch' ? incomingType : ex?.type ?? 'watch',
      ...(d.wordCount ?? ex?.wordCount ? { wordCount: d.wordCount ?? ex?.wordCount } : {}),
      tracked: d.tracked ?? ex?.tracked ?? false,
      trackedAt: d.trackedAt !== undefined ? d.trackedAt : ex?.trackedAt ?? null,
      createdAt: ex?.createdAt ?? nowIso,
      updatedAt: nowIso,
      tags: mergeAddressTags(ex?.tags, d.tags),
      listIds: mergeAddressListIds(ex?.listIds, d.listIds),
      ...(mergedNote ? { note: mergedNote } : {}),
      ...(resolvedContractType ? { contractType: resolvedContractType } : {}),
      chainTypes: mergeChainTypesMaps(ex?.chainTypes, d.chainTypes, ex?.contractType, ex?.chain, d.contractType, chain),
      seenIn: mergeSeenInEntries(ex?.seenIn, d.seenIn),
      ...(ex?.balance ? { balance: ex.balance } : {}),
      ...(ex?.balances ? { balances: ex.balances } : {}),
      ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}),
      ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
    }
    stagedByAddr.set(addrLower, { doc, hasExisting: Boolean(ex) })
    succeededCount += 1
  }

  const ops: AnyBulkWriteOperation<WalletAddressDocument>[] = Array.from(stagedByAddr.values()).map((entry) => {
    const isExistingWatch = entry.hasExisting && (entry.doc.type ?? 'watch') === 'watch'
    return {
      updateOne: {
        filter: isExistingWatch ? { addressLower: entry.doc.addressLower, type: 'watch' } : { addressLower: entry.doc.addressLower },
        update: buildWalletUpsertUpdate(entry.doc, entry.hasExisting),
        upsert: !isExistingWatch,
      },
    }
  })

  if (ops.length > 0) {
    await writeWalletAddressRecord(col, {
      actionType,
      autoSaveEnabled,
      execute: (c) => c.bulkWrite(ops, { ordered: false }),
    })
  }
  return NextResponse.json({ ok: failures.length === 0, succeededCount, failedCount: failures.length, failures })
}
