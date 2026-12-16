// app/api/addresses/route.ts — Public wallet address CRUD endpoint enforcing writeWalletAddressRecord and watch-only non-overwrite rules
import { NextRequest, NextResponse } from 'next/server'
import {
  createAddressSchema, hasForbiddenSecretField, mergeAddressListIds, mergeAddressTags,
  mergePersistedBalanceSnapshot, mergeSeenInEntries, toPublicDto, updateAddressSchema,
} from '@/lib/address-api-schema'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { buildWalletUpsertUpdate, resolveMergedContractType } from '@/lib/addresses/contract-type-merge'
import { filterActiveMongoAddressDocs, recordDeletedWalletIds } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps } from '@/lib/wallet-family-migration'
import { createWalletEntityId, inferChainFamily, migrateWalletChainSlug } from '@/lib/wallet-store-helpers'

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const col = await getWalletAddressesCollection()
    const rawDocs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
    const { activeDocs, deletedIds, migratedIds } = await filterActiveMongoAddressDocs(rawDocs)
    return NextResponse.json({ addresses: activeDocs.map(toPublicDto), deletedIds, migratedIds })
  } catch {
    return NextResponse.json({ error: 'Failed to load addresses' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Invalid address payload' }, { status: 400 })
    const actionType: WalletWriteActionType = rawBody.actionType === 'auto-save-on-match' || rawBody.actionType === 'metadata-update' ? rawBody.actionType : 'manual-save'
    const { actionType: _a, autoSaveEnabled, ...schemaInput } = rawBody
    const parsed = createAddressSchema.safeParse(schemaInput)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Validation failed' }, { status: 400 })
    const d = parsed.data
    const incomingType = d.type ?? 'watch'
    const chain = migrateWalletChainSlug({ chain: d.chain, chainFamily: d.chainFamily, address: d.address })
    const family = inferChainFamily({ chain, chainFamily: d.chainFamily, address: d.address })
    const addressLower = d.address.trim().toLowerCase()
    const nowIso = nowVietnamIsoString()
    const col = await getWalletAddressesCollection()
    const ex = await col.findOne({ addressLower }, { projection: { _id: 0 } })
    if (ex && (ex.type === 'key' || ex.type === 'seed' || incomingType === 'watch')) return NextResponse.json({ address: toPublicDto(ex) })
    const mergedContractType = resolveMergedContractType(ex?.contractType, d.contractType)
    const doc: WalletAddressDocument = {
      id: ex?.id ?? d.id ?? createWalletEntityId('wal'), userId: auth.ctx.userId, family, chainFamily: family,
      ...(d.batchId || ex?.batchId ? { batchId: d.batchId ?? ex?.batchId } : {}),
      ...(d.runId || ex?.runId ? { runId: d.runId ?? ex?.runId } : {}),
      label: d.label.trim(), chain, chains: mergeChainsList(ex?.chains, d.chains, chain),
      address: d.address.trim(), addressLower, type: incomingType !== 'watch' ? incomingType : ex?.type ?? 'watch', ...(d.wordCount ?? ex?.wordCount ? { wordCount: d.wordCount ?? ex?.wordCount } : {}),
      tracked: d.tracked ?? ex?.tracked ?? false, trackedAt: d.trackedAt !== undefined ? d.trackedAt : ex?.trackedAt ?? null,
      createdAt: ex?.createdAt ?? nowIso, updatedAt: nowIso,
      tags: mergeAddressTags(ex?.tags, d.tags), listIds: mergeAddressListIds(ex?.listIds, d.listIds),
      ...(d.note ?? ex?.note ? { note: d.note ?? ex?.note } : {}), ...(mergedContractType ? { contractType: mergedContractType } : {}),
      chainTypes: mergeChainTypesMaps(ex?.chainTypes, d.chainTypes, ex?.contractType, ex?.chain, d.contractType, chain),
      seenIn: mergeSeenInEntries(ex?.seenIn, d.seenIn),
      balance: d.balance ? mergePersistedBalanceSnapshot(ex?.balance, d.balance) : ex?.balance ?? null,
      balances: mergeBalancesMaps(ex?.balances, d.balances, ex?.balance, ex?.chain, d.balance, chain),
      ...(d.isInternalBatch !== undefined ? { isInternalBatch: d.isInternalBatch } : {}), ...(d.isVaultRecovery !== undefined ? { isVaultRecovery: d.isVaultRecovery } : {}),
    }
    await writeWalletAddressRecord(col, { actionType, autoSaveEnabled: Boolean(autoSaveEnabled), execute: (c) => c.updateOne({ addressLower }, buildWalletUpsertUpdate(doc, Boolean(ex)), { upsert: true }) })
    return NextResponse.json({ address: toPublicDto(doc) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save address' }, { status: 400 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody) || hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Invalid PATCH payload' }, { status: 400 })
    const parsed = updateAddressSchema.safeParse(rawBody)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid PATCH fields' }, { status: 400 })
    const d = parsed.data
    const col = await getWalletAddressesCollection()
    const filter = d.id?.trim() ? { $or: [{ id: d.id.trim() }, ...(d.address ? [{ addressLower: d.address.trim().toLowerCase() }] : [])] } : { addressLower: (d.address ?? '').trim().toLowerCase() }
    const ex = await col.findOne(filter, { projection: { _id: 0 } })
    if (!ex) return NextResponse.json({ error: 'Wallet record not found for PATCH' }, { status: 404 })
    const targetChain = d.chain ? migrateWalletChainSlug({ chain: d.chain, address: ex.address }) : ex.chain
    const nextType = d.type === 'watch' && (ex.type === 'key' || ex.type === 'seed') ? ex.type : d.type ?? ex.type
    const nextContractType = resolveMergedContractType(ex.contractType, d.contractType)
    const updated: WalletAddressDocument = {
      ...ex, ...(d.label !== undefined ? { label: d.label.trim() } : {}), ...(d.runId !== undefined ? { runId: d.runId.trim() } : {}),
      ...(nextType ? { type: nextType } : {}), ...(d.wordCount !== undefined ? { wordCount: d.wordCount } : {}), ...(d.tracked !== undefined ? { tracked: d.tracked } : {}), ...(d.trackedAt !== undefined ? { trackedAt: d.trackedAt } : {}),
      tags: d.replaceTags ? (d.tags ?? []) : mergeAddressTags(ex.tags, d.tags), listIds: d.replaceListIds ? (d.listIds ?? []) : mergeAddressListIds(ex.listIds, d.listIds),
      ...(d.note !== undefined ? { note: d.note } : {}), ...(nextContractType ? { contractType: nextContractType } : {}),
      chainTypes: mergeChainTypesMaps(ex.chainTypes, d.chainTypes, ex.contractType, ex.chain, d.contractType, targetChain),
      seenIn: mergeSeenInEntries(ex.seenIn, d.seenIn), balance: d.balance ? mergePersistedBalanceSnapshot(ex.balance, d.balance) : ex.balance,
      balances: mergeBalancesMaps(ex.balances, d.balances, ex.balance, ex.chain, d.balance, targetChain), updatedAt: nowVietnamIsoString(),
    }
    await writeWalletAddressRecord(col, { actionType: 'metadata-update', execute: (c) => c.updateOne({ id: ex.id }, { $set: updated }, { upsert: false }) })
    return NextResponse.json({ address: toPublicDto(updated) })
  } catch {
    return NextResponse.json({ error: 'PATCH address failed' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const id = req.nextUrl.searchParams.get('id')?.trim() ?? ''
    const address = req.nextUrl.searchParams.get('address')?.trim() ?? ''
    if (!id && !address) return NextResponse.json({ error: 'Missing id or address' }, { status: 400 })
    const col = await getWalletAddressesCollection()
    const doc = await col.findOne(id ? { id } : { addressLower: address.toLowerCase() })
    await recordDeletedWalletIds({ ids: [id, doc?.id ?? ''].filter(Boolean), addresses: [address, doc?.address ?? ''].filter(Boolean), reason: 'deleted' })
    await col.deleteMany({ $or: [...(id ? [{ id }] : []), ...(address ? [{ addressLower: address.toLowerCase() }] : [])] })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to delete address' }, { status: 500 })
  }
}
