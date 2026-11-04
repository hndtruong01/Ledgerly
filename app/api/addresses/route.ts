// app/api/addresses/route.ts — Public CRUD API for wallet_addresses collection with family-based uniqueness and multi-chain merging
import { NextRequest, NextResponse } from 'next/server'
import { createAddressSchema, hasForbiddenSecretField, mergeSeenInEntries, toPublicDto, updateAddressSchema } from '@/lib/address-api-schema'
import { getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
import { getAllEvmChainSlugs, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeNotes, mergeTags } from '@/lib/wallet-family-migration'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import type { ChainFamily } from '@/types/wallet'

export async function GET(): Promise<NextResponse> {
  try {
    const col = await getWalletAddressesCollection()
    const docs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
    return NextResponse.json({ addresses: docs.map(toPublicDto) })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Database query failed' }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Security Violation: Secrets and keys are never accepted.' }, { status: 400 })
    const parsed = createAddressSchema.safeParse(rawBody)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input payload' }, { status: 400 })

    const col = await getWalletAddressesCollection()
    const chainClean = parsed.data.chain.trim().toLowerCase()
    const family: ChainFamily = parsed.data.chainFamily ?? inferChainFamily({ chain: chainClean, address: parsed.data.address })
    const addressLower = family === 'evm' ? parsed.data.address.trim().toLowerCase() : parsed.data.address.trim()
    const duplicate = await col.findOne({ $or: [{ id: parsed.data.id?.trim() }, { chainFamily: family, addressLower }, { chain: chainClean, addressLower }] })

    const nowIso = new Date().toISOString()

    if (duplicate) {
      const mergedChains = mergeChainsList(duplicate.chains, parsed.data.chains, chainClean)
      const mergedBalances = mergeBalancesMaps(duplicate.balances, parsed.data.balances, duplicate.balance, duplicate.chain, parsed.data.balance, chainClean)
      const mergedChainTypes = mergeChainTypesMaps(duplicate.chainTypes, parsed.data.chainTypes)
      const mergedTags = mergeTags(duplicate.tags, parsed.data.tags)
      const mergedNote = mergeNotes(duplicate.note, parsed.data.note)
      const mergedSeenIn = parsed.data.seenIn ? mergeSeenInEntries(duplicate.seenIn, parsed.data.seenIn) : duplicate.seenIn

      const updates: Partial<WalletAddressDocument> = {
        chains: mergedChains,
        chainFamily: family,
        balances: mergedBalances,
        updatedAt: nowIso,
        ...(parsed.data.runId ? { runId: parsed.data.runId.trim() } : {}),
        ...(mergedChainTypes ? { chainTypes: mergedChainTypes } : {}),
        ...(mergedTags.length ? { tags: mergedTags } : {}),
        ...(mergedNote ? { note: mergedNote } : {}),
        ...(mergedSeenIn?.length ? { seenIn: mergedSeenIn } : {}),
        ...(parsed.data.balance ? { balance: parsed.data.balance } : {}),
      }
      await writeWalletAddressRecord(col, {
        actionType: 'manual-save',
        execute: (c) => c.updateOne({ id: duplicate.id }, { $set: updates }),
      })
      const updated = await col.findOne({ id: duplicate.id }, { projection: { _id: 0 } })
      return NextResponse.json({ address: toPublicDto(updated ?? { ...duplicate, ...updates }) }, { status: 200 })
    }

    const initialChains = parsed.data.chains?.length ? parsed.data.chains : family === 'evm' ? getAllEvmChainSlugs() : [chainClean]
    const doc: WalletAddressDocument = {
      id: parsed.data.id ?? crypto.randomUUID(), label: parsed.data.label.trim(), chain: chainClean,
      ...(parsed.data.runId ? { runId: parsed.data.runId.trim() } : {}),
      chains: initialChains, chainFamily: family, address: parsed.data.address.trim(), addressLower,
      ...(parsed.data.type ? { type: parsed.data.type } : {}), tracked: parsed.data.tracked, createdAt: nowIso, updatedAt: nowIso,
      ...(parsed.data.isInternalBatch !== undefined ? { isInternalBatch: parsed.data.isInternalBatch } : {}),
      ...(parsed.data.isVaultRecovery !== undefined ? { isVaultRecovery: parsed.data.isVaultRecovery } : {}),
      ...(parsed.data.tags ? { tags: mergeTags([], parsed.data.tags) } : {}),
      ...(parsed.data.note ? { note: parsed.data.note.trim() } : {}),
      ...(parsed.data.contractType ? { contractType: parsed.data.contractType } : {}),
      ...(parsed.data.chainTypes ? { chainTypes: parsed.data.chainTypes } : {}),
      ...(parsed.data.seenIn ? { seenIn: mergeSeenInEntries([], parsed.data.seenIn) } : {}),
      ...(parsed.data.balance ? { balance: parsed.data.balance, balances: { [chainClean]: parsed.data.balance } } : {}),
      ...(parsed.data.balances ? { balances: parsed.data.balances } : {}),
    }
    await writeWalletAddressRecord(col, {
      actionType: 'manual-save',
      execute: (c) => c.insertOne(doc),
    })
    return NextResponse.json({ address: toPublicDto(doc) }, { status: 201 })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Create address failed' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenSecretField(rawBody)) return NextResponse.json({ error: 'Security Violation: Secrets are never accepted.' }, { status: 400 })
    const parsed = updateAddressSchema.safeParse(rawBody)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' }, { status: 400 })

    const col = await getWalletAddressesCollection()
    const chainClean = (parsed.data.chain ?? 'ethereum').trim().toLowerCase()
    const addressTrimmed = parsed.data.address?.trim()
    const family = parsed.data.chainFamily ?? (addressTrimmed ? inferChainFamily({ chain: chainClean, address: addressTrimmed }) : 'evm')
    const addressLower = addressTrimmed ? (family === 'evm' ? addressTrimmed.toLowerCase() : addressTrimmed) : undefined
    const nowIso = new Date().toISOString()

    let existing = parsed.data.id ? await col.findOne({ id: parsed.data.id.trim() }) : null
    if (!existing && addressLower) existing = await col.findOne({ $or: [{ chainFamily: family, addressLower }, { chain: chainClean, addressLower }] })

    if (!existing) {
      if (!addressTrimmed || !addressLower) return NextResponse.json({ error: 'Address not found and no address provided for upsert' }, { status: 404 })
      const initialChains = parsed.data.chains?.length ? parsed.data.chains : family === 'evm' ? getAllEvmChainSlugs() : [chainClean]
      const newDoc: WalletAddressDocument = {
        id: parsed.data.id?.trim() || crypto.randomUUID(), label: parsed.data.label?.trim() || `Wallet ${addressTrimmed.slice(0, 6)}`,
        chain: chainClean, chains: initialChains, chainFamily: family, address: addressTrimmed, addressLower,
        ...(parsed.data.type ? { type: parsed.data.type } : {}), tracked: parsed.data.tracked ?? false, createdAt: nowIso, updatedAt: nowIso,
        ...(parsed.data.tags ? { tags: mergeTags([], parsed.data.tags) } : {}),
        ...(parsed.data.note ? { note: parsed.data.note.trim() } : {}),
        ...(parsed.data.contractType ? { contractType: parsed.data.contractType } : {}),
        ...(parsed.data.chainTypes ? { chainTypes: parsed.data.chainTypes } : {}),
        ...(parsed.data.seenIn ? { seenIn: mergeSeenInEntries([], parsed.data.seenIn) } : {}),
        ...(parsed.data.balance ? { balance: parsed.data.balance, balances: { [chainClean]: parsed.data.balance } } : {}),
        ...(parsed.data.balances ? { balances: parsed.data.balances } : {}),
      }
      await writeWalletAddressRecord(col, {
        actionType: 'metadata-update',
        execute: (c) => c.insertOne(newDoc),
      })
      return NextResponse.json({ address: toPublicDto(newDoc), upserted: true })
    }

    const mergedChains = mergeChainsList(existing.chains, parsed.data.chains, chainClean)
    const mergedBalances = mergeBalancesMaps(existing.balances, parsed.data.balances, existing.balance, existing.chain, parsed.data.balance, chainClean)
    const mergedChainTypes = mergeChainTypesMaps(existing.chainTypes, parsed.data.chainTypes)
    const resolvedTags = parsed.data.tags !== undefined
      ? (parsed.data.replaceTags ? mergeTags([], parsed.data.tags) : mergeTags(existing.tags, parsed.data.tags))
      : undefined
    const updateFields: Partial<WalletAddressDocument> = {
      chains: mergedChains,
      chainFamily: family,
      balances: mergedBalances,
      updatedAt: nowIso,
      ...(parsed.data.label !== undefined ? { label: parsed.data.label.trim() } : {}),
      ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
      ...(parsed.data.tracked !== undefined ? { tracked: parsed.data.tracked } : {}),
      ...(parsed.data.isInternalBatch !== undefined ? { isInternalBatch: parsed.data.isInternalBatch } : {}),
      ...(parsed.data.isVaultRecovery !== undefined ? { isVaultRecovery: parsed.data.isVaultRecovery } : {}),
      ...(resolvedTags !== undefined ? { tags: resolvedTags } : {}),
      ...(parsed.data.note !== undefined ? { note: parsed.data.note.trim() } : {}),
      ...(parsed.data.contractType !== undefined ? { contractType: parsed.data.contractType } : {}),
      ...(mergedChainTypes ? { chainTypes: mergedChainTypes } : {}),
      ...(parsed.data.seenIn !== undefined ? { seenIn: mergeSeenInEntries(existing.seenIn, parsed.data.seenIn) } : {}),
      ...(parsed.data.balance !== undefined ? { balance: parsed.data.balance } : {}),
    }

    const updated = await writeWalletAddressRecord(col, {
      actionType: 'metadata-update',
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
    const result = await col.deleteMany({ $or: orClauses })
    if (result.deletedCount === 0) return NextResponse.json({ error: 'Address not found' }, { status: 404 })
    return NextResponse.json({ success: true, id, deletedCount: result.deletedCount })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Delete failed' }, { status: 500 })
  }
}
