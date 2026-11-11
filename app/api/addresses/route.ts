// app/api/addresses/route.ts — Public CRUD API for wallet_addresses collection with family-based uniqueness and multi-chain merging
import { NextRequest, NextResponse } from 'next/server'
import { createAddressSchema, hasForbiddenSecretField, mergeAddressListIds, mergePersistedBalanceSnapshot, mergeSeenInEntries, toPublicDto, updateAddressSchema } from '@/lib/address-api-schema'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { filterActiveMongoAddressDocs, getDeletedWalletKeySets, isDeletedOrNonMongoTarget, recordDeletedWalletIds } from '@/lib/db/deleted-wallets'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord, type WalletWriteActionType } from '@/lib/db/wallet-addresses-write-guard'
import { getAllEvmChainSlugs, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeNotes, mergeTags } from '@/lib/wallet-family-migration'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily } from '@/types/wallet'

const isWalletWriteActionType = (val: unknown): val is WalletWriteActionType =>
  val === 'manual-save' || val === 'auto-save-on-match' || val === 'metadata-update'

const extractWriteOptions = (
  raw: unknown,
  defaultActionType: WalletWriteActionType,
): {
  actionType: WalletWriteActionType
  autoSaveEnabled?: boolean
  payload: unknown
  error?: string
} => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { actionType: defaultActionType, payload: raw }
  }
  let actionType: WalletWriteActionType = defaultActionType
  if ('actionType' in raw && raw.actionType !== undefined) {
    if (!isWalletWriteActionType(raw.actionType)) {
      return { actionType: defaultActionType, payload: raw, error: 'Invalid actionType' }
    }
    actionType = raw.actionType
  }
  let autoSaveEnabled: boolean | undefined
  if ('autoSaveEnabled' in raw && raw.autoSaveEnabled !== undefined) {
    if (typeof raw.autoSaveEnabled !== 'boolean') {
      return { actionType: defaultActionType, payload: raw, error: 'Invalid autoSaveEnabled flag' }
    }
    autoSaveEnabled = raw.autoSaveEnabled
  }
  const payload: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (key !== 'actionType' && key !== 'autoSaveEnabled') {
      payload[key] = value
    }
  }
  return { actionType, autoSaveEnabled, payload }
}

const resolveWalletType = (
  existingType: 'watch' | 'seed' | 'key' | undefined,
  incomingType: 'watch' | 'seed' | 'key' | undefined,
): 'watch' | 'seed' | 'key' | undefined => {
  if (existingType === 'key' || existingType === 'seed') {
    return incomingType === 'key' || incomingType === 'seed' ? incomingType : existingType
  }
  return incomingType ?? existingType
}

export async function GET(): Promise<NextResponse> {
  try {
    const col = await getWalletAddressesCollection()
    const docs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
    const { activeDocs, deletedIds, migratedIds } = await filterActiveMongoAddressDocs(docs)
    return NextResponse.json({ addresses: activeDocs.map(toPublicDto), deletedIds, migratedIds })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Database query failed' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Security Violation: Secrets and keys are never accepted.' }, { status: 400 })
    const { actionType, autoSaveEnabled, payload, error: writeOptError } = extractWriteOptions(rawBody, 'manual-save')
    if (writeOptError) return NextResponse.json({ error: writeOptError }, { status: 400 })
    const parsed = createAddressSchema.safeParse(payload)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input payload' }, { status: 400 })

    const [col, deletedSets] = await Promise.all([getWalletAddressesCollection(), getDeletedWalletKeySets()])
    const userId = auth.ctx.userId
    const chainClean = parsed.data.chain.trim().toLowerCase()
    const addressTrimmed = parsed.data.address.trim()
    const family: ChainFamily = parsed.data.chainFamily ?? inferChainFamily({ chain: chainClean, address: addressTrimmed })
    const addressLower = family === 'evm' ? addressTrimmed.toLowerCase() : addressTrimmed
    if (isDeletedOrNonMongoTarget(deletedSets, { id: parsed.data.id, address: addressLower })) {
      return NextResponse.json({ skippedDeleted: true, address: null }, { status: 200 })
    }
    const duplicate = await col.findOne({
      $or: [
        ...(parsed.data.id?.trim() ? [{ id: parsed.data.id.trim() }] : []),
        { userId, family, address: addressTrimmed },
        { chainFamily: family, addressLower },
        { chain: chainClean, addressLower },
      ],
    })
    const nowIso = new Date().toISOString()

    if (duplicate) {
      const mergedChains = mergeChainsList(duplicate.chains, parsed.data.chains, chainClean)
      const mergedBalances = mergeBalancesMaps(duplicate.balances, parsed.data.balances, duplicate.balance, duplicate.chain, parsed.data.balance, chainClean)
      const mergedChainTypes = mergeChainTypesMaps(duplicate.chainTypes, parsed.data.chainTypes)
      const mergedTags = mergeTags(duplicate.tags, parsed.data.tags)
      const mergedListIds = mergeAddressListIds(duplicate.listIds, parsed.data.listIds)
      const mergedNote = mergeNotes(duplicate.note, parsed.data.note)
      const mergedSeenIn = parsed.data.seenIn ? mergeSeenInEntries(duplicate.seenIn, parsed.data.seenIn) : duplicate.seenIn
      const resolvedType = resolveWalletType(duplicate.type, parsed.data.type)
      const updates: Partial<WalletAddressDocument> = {
        userId, family, chains: mergedChains, chainFamily: family, address: addressTrimmed, addressLower,
        balances: mergedBalances, updatedAt: nowIso,
        ...(resolvedType ? { type: resolvedType } : {}),
        ...(parsed.data.batchId ? { batchId: parsed.data.batchId.trim() } : {}),
        ...(parsed.data.runId ? { runId: parsed.data.runId.trim() } : {}),
        ...(parsed.data.contractType ? { contractType: parsed.data.contractType } : {}),
        ...(mergedChainTypes ? { chainTypes: mergedChainTypes } : {}),
        ...(mergedTags.length ? { tags: mergedTags } : {}),
        ...(mergedListIds.length ? { listIds: mergedListIds } : {}),
        ...(mergedNote ? { note: mergedNote } : {}),
        ...(mergedSeenIn?.length ? { seenIn: mergedSeenIn } : {}),
        ...(parsed.data.balance ? { balance: parsed.data.balance } : {}),
      }
      await writeWalletAddressRecord(col, { actionType, autoSaveEnabled, execute: (c) => c.updateOne({ id: duplicate.id }, { $set: updates }) })
      const updated = await col.findOne({ id: duplicate.id }, { projection: { _id: 0 } })
      return NextResponse.json({ address: toPublicDto(updated ?? { ...duplicate, ...updates }) }, { status: 200 })
    }

    const initialChains = parsed.data.chains?.length ? parsed.data.chains : family === 'evm' ? getAllEvmChainSlugs() : [chainClean]
    const doc: WalletAddressDocument = {
      id: parsed.data.id?.trim() || crypto.randomUUID(),
      userId,
      family,
      label: parsed.data.label.trim(),
      chain: chainClean,
      ...(parsed.data.batchId ? { batchId: parsed.data.batchId.trim() } : {}),
      ...(parsed.data.runId ? { runId: parsed.data.runId.trim() } : {}),
      chains: initialChains,
      chainFamily: family,
      address: addressTrimmed,
      addressLower,
      ...(parsed.data.type ? { type: parsed.data.type } : {}),
      tracked: parsed.data.tracked,
      ...(parsed.data.trackedAt !== undefined ? { trackedAt: parsed.data.trackedAt } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
      ...(parsed.data.isInternalBatch !== undefined ? { isInternalBatch: parsed.data.isInternalBatch } : {}),
      ...(parsed.data.isVaultRecovery !== undefined ? { isVaultRecovery: parsed.data.isVaultRecovery } : {}),
      ...(parsed.data.tags ? { tags: mergeTags([], parsed.data.tags) } : {}),
      ...(parsed.data.listIds ? { listIds: mergeAddressListIds([], parsed.data.listIds) } : {}),
      ...(parsed.data.note ? { note: parsed.data.note.trim() } : {}),
      ...(parsed.data.contractType ? { contractType: parsed.data.contractType } : {}),
      ...(parsed.data.chainTypes ? { chainTypes: parsed.data.chainTypes } : {}),
      ...(parsed.data.seenIn ? { seenIn: mergeSeenInEntries([], parsed.data.seenIn) } : {}),
      ...(parsed.data.balance ? { balance: parsed.data.balance, balances: { [chainClean]: parsed.data.balance } } : {}),
      ...(parsed.data.balances ? { balances: parsed.data.balances } : {}),
    }
    await writeWalletAddressRecord(col, {
      actionType,
      autoSaveEnabled,
      execute: (c) => c.insertOne(doc),
    })
    return NextResponse.json({ address: toPublicDto(doc) }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Create address failed' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  const auth = await authenticateSecretRoute(req)
  if (!auth.success) return auth.response

  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Security Violation: Secrets are never accepted.' }, { status: 400 })
    const { actionType, autoSaveEnabled, payload, error: writeOptError } = extractWriteOptions(rawBody, 'metadata-update')
    if (writeOptError) return NextResponse.json({ error: writeOptError }, { status: 400 })
    const parsed = updateAddressSchema.safeParse(payload)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' }, { status: 400 })

    const col = await getWalletAddressesCollection()
    const userId = auth.ctx.userId
    const reqChain = parsed.data.chain?.trim().toLowerCase()
    const addressTrimmed = parsed.data.address?.trim()
    const lookupFamily: ChainFamily =
      parsed.data.chainFamily ??
      (addressTrimmed ? inferChainFamily({ chain: reqChain ?? 'ethereum', address: addressTrimmed }) : 'evm')
    const lookupAddressLower = addressTrimmed ? (lookupFamily === 'evm' ? addressTrimmed.toLowerCase() : addressTrimmed) : undefined
    const nowIso = new Date().toISOString()

    let existing = parsed.data.id ? await col.findOne({ id: parsed.data.id.trim() }) : null
    if (!existing && addressTrimmed && lookupAddressLower) {
      existing = await col.findOne({
        $or: [
          { userId, family: lookupFamily, address: addressTrimmed },
          { chainFamily: lookupFamily, addressLower: lookupAddressLower },
          ...(reqChain ? [{ chain: reqChain, addressLower: lookupAddressLower }] : []),
        ],
      })
    }

    if (!existing) {
      return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    }

    const chainClean = reqChain ?? existing.chain.trim().toLowerCase()
    const canonicalAddress = addressTrimmed ?? existing.address.trim()
    const family: ChainFamily =
      parsed.data.chainFamily ??
      existing.family ??
      existing.chainFamily ??
      inferChainFamily({ chain: chainClean, address: canonicalAddress })
    const addressLower = family === 'evm' ? canonicalAddress.toLowerCase() : canonicalAddress

    const mergedSingleBalance =
      parsed.data.balance !== undefined
        ? mergePersistedBalanceSnapshot(existing.balance, parsed.data.balance)
        : undefined
    const mergedChains = mergeChainsList(existing.chains, parsed.data.chains, chainClean)
    const mergedBalances = mergeBalancesMaps(existing.balances, parsed.data.balances, existing.balance, existing.chain, mergedSingleBalance, chainClean)
    const mergedChainTypes = mergeChainTypesMaps(existing.chainTypes, parsed.data.chainTypes)
    const resolvedTags = parsed.data.tags !== undefined
      ? (parsed.data.replaceTags ? mergeTags([], parsed.data.tags) : mergeTags(existing.tags, parsed.data.tags))
      : undefined
    const resolvedListIds = parsed.data.listIds !== undefined
      ? (parsed.data.replaceListIds ? mergeAddressListIds([], parsed.data.listIds) : mergeAddressListIds(existing.listIds, parsed.data.listIds))
      : undefined
    const resolvedType = resolveWalletType(existing.type, parsed.data.type)
    const updateFields: Partial<WalletAddressDocument> = {
      userId,
      family,
      chains: mergedChains,
      chainFamily: family,
      address: canonicalAddress,
      addressLower,
      balances: mergedBalances,
      updatedAt: nowIso,
      ...(parsed.data.batchId !== undefined ? { batchId: parsed.data.batchId.trim() } : {}),
      ...(parsed.data.runId !== undefined ? { runId: parsed.data.runId.trim() } : {}),
      ...(parsed.data.label !== undefined ? { label: parsed.data.label.trim() } : {}),
      ...(resolvedType ? { type: resolvedType } : {}),
      ...(parsed.data.tracked !== undefined ? { tracked: parsed.data.tracked } : {}),
      ...(parsed.data.trackedAt !== undefined ? { trackedAt: parsed.data.trackedAt } : {}),
      ...(parsed.data.isInternalBatch !== undefined ? { isInternalBatch: parsed.data.isInternalBatch } : {}),
      ...(parsed.data.isVaultRecovery !== undefined ? { isVaultRecovery: parsed.data.isVaultRecovery } : {}),
      ...(resolvedTags !== undefined ? { tags: resolvedTags } : {}),
      ...(resolvedListIds !== undefined ? { listIds: resolvedListIds } : {}),
      ...(parsed.data.note !== undefined ? { note: parsed.data.note.trim() } : {}),
      ...(parsed.data.contractType !== undefined ? { contractType: parsed.data.contractType } : {}),
      ...(mergedChainTypes ? { chainTypes: mergedChainTypes } : {}),
      ...(parsed.data.seenIn !== undefined ? { seenIn: mergeSeenInEntries(existing.seenIn, parsed.data.seenIn) } : {}),
      ...(mergedSingleBalance !== undefined ? { balance: mergedSingleBalance } : {}),
    }

    const updated = await writeWalletAddressRecord(col, {
      actionType,
      autoSaveEnabled,
      execute: (c) => c.findOneAndUpdate({ id: existing.id }, { $set: updateFields }, { returnDocument: 'after', projection: { _id: 0 } }),
    })
    if (!updated) return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    return NextResponse.json({ address: toPublicDto(updated) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const params = new URL(req.url).searchParams
    const id = params.get('id')?.trim()
    const addr = params.get('address')?.trim()
    if (!id && !addr) return NextResponse.json({ error: 'Missing id or address query parameter' }, { status: 400 })
    const col = await getWalletAddressesCollection()
    const orClauses: Array<Record<string, unknown>> = []
    if (id) orClauses.push({ id })
    if (addr) {
      orClauses.push({ address: addr })
      orClauses.push({ addressLower: addr.toLowerCase() })
    }
    const [result] = await Promise.all([
      col.deleteMany({ $or: orClauses }),
      recordDeletedWalletIds({ ids: id ? [id] : [], addresses: addr ? [addr] : [] }),
    ])
    return NextResponse.json({ success: true, id, deletedCount: result.deletedCount })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Delete failed' }, { status: 500 })
  }
}
