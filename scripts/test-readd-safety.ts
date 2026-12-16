// scripts/test-readd-safety.ts — Offline verification of re-add safety, watch insert-only semantics, chunk deduplication, and write-guard invariants
import assert from 'node:assert/strict'
import type { AnyBulkWriteOperation, Filter } from 'mongodb'
import { executeBulkAddressesUpsert, type BulkWalletAddressesCollection } from '../lib/addresses/bulk-upsert'
import { resolveMergedContractType } from '../lib/addresses/contract-type-merge'
import type { DeletedWalletKeySets } from '../lib/db/deleted-wallets'
import type { WalletAddressDocument } from '../lib/db/mongo'
import { wrapWalletAddressesCollectionWithGuard, writeWalletAddressRecord } from '../lib/db/wallet-addresses-write-guard'
import { mergeChainTypesMaps } from '../lib/wallet-family-migration'

interface GuardedMockCollection extends BulkWalletAddressesCollection {
  updateOne: (
    filter: Filter<WalletAddressDocument>,
    update: Record<string, unknown>,
    options?: { upsert?: boolean },
  ) => Promise<{ matchedCount: number; modifiedCount: number }>
}

const emptyDeletedSets: DeletedWalletKeySets = {
  deletedIds: new Set<string>(),
  deletedAddresses: new Set<string>(),
  hardDeletedIds: [],
  migratedIds: [],
}

const isPlain = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const isWalletDoc = (v: unknown): v is WalletAddressDocument =>
  isPlain(v) && typeof v.id === 'string' && typeof v.addressLower === 'string' && typeof v.label === 'string'

const createMockGuardedStore = (initialDocs: readonly WalletAddressDocument[]): {
  col: GuardedMockCollection
  docs: Map<string, WalletAddressDocument>
  recordedBulkOps: AnyBulkWriteOperation<WalletAddressDocument>[]
} => {
  const docs = new Map<string, WalletAddressDocument>()
  for (const d of initialDocs) docs.set(d.addressLower, structuredClone(d))
  const recordedBulkOps: AnyBulkWriteOperation<WalletAddressDocument>[] = []

  const applyDocUpdate = (existing: WalletAddressDocument | undefined, update: unknown, isUpsert: boolean): WalletAddressDocument | null => {
    if (!isPlain(update)) return existing ?? null
    const seed = existing ? structuredClone(existing) : isUpsert && isWalletDoc(update.$setOnInsert) ? structuredClone(update.$setOnInsert) : null
    if (!seed) return null
    if (isPlain(update.$set)) Object.assign(seed, structuredClone(update.$set))
    return seed
  }

  const rawCol: GuardedMockCollection = {
    find: () => ({ toArray: async () => Array.from(docs.values()).map((d) => structuredClone(d)) }),
    bulkWrite: async (operations) => {
      for (const op of operations) {
        recordedBulkOps.push(op)
        if ('updateOne' in op && op.updateOne) {
          const filterRec = isPlain(op.updateOne.filter) ? op.updateOne.filter : {}
          const key = typeof filterRec.addressLower === 'string' ? filterRec.addressLower.toLowerCase() : ''
          const existing = docs.get(key)
          const next = applyDocUpdate(existing, op.updateOne.update, Boolean(op.updateOne.upsert))
          if (next && (existing || op.updateOne.upsert)) docs.set(key, next)
        }
      }
      return { ok: 1 }
    },
    updateOne: async () => ({ matchedCount: 0, modifiedCount: 0 }),
  }
  return { col: wrapWalletAddressesCollectionWithGuard(rawCol), docs, recordedBulkOps }
}

async function main(): Promise<void> {
  const eoaAddr = '0x1111111111111111111111111111111111111111'
  const seedAddr = '0x2222222222222222222222222222222222222222'
  const newAddr = '0x3333333333333333333333333333333333333333'
  const dupAddrLower = '0xaaaa444444444444444444444444444444444444'
  const dupAddrMixed = '0xAaAa444444444444444444444444444444444444'
  const dupCheckLower = '0xbbbb555555555555555555555555555555555555'
  const dupCheckMixed = '0xBbBb555555555555555555555555555555555555'

  const existingEoaDoc: WalletAddressDocument = {
    id: 'wal-eoa-1', userId: 'u1', family: 'evm', chainFamily: 'evm',
    label: 'Classified EOA', chain: 'ethereum', chains: ['ethereum'],
    address: eoaAddr, addressLower: eoaAddr.toLowerCase(), type: 'watch',
    tracked: true, trackedAt: '2026-12-10T00:00:00Z',
    createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z',
    contractType: 'EOA', chainTypes: { ethereum: 'EOA' }, tags: ['vip'], listIds: ['watchlist'],
  }
  const existingSeedDoc: WalletAddressDocument = {
    id: 'wal-seed-1', userId: 'u1', family: 'evm', chainFamily: 'evm',
    label: 'Primary Seed', chain: 'ethereum', chains: ['ethereum', 'base'],
    address: seedAddr, addressLower: seedAddr.toLowerCase(), type: 'seed', wordCount: 12,
    tracked: false, trackedAt: null,
    createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z',
    contractType: 'Contract', chainTypes: { ethereum: 'Contract' },
  }

  // Case 1: Existing EOA stays EOA
  const store1 = createMockGuardedStore([existingEoaDoc])
  const res1 = await executeBulkAddressesUpsert({
    rawBody: {
      actionType: 'manual-save',
      items: [
        { label: 'Re-add Pending', chain: 'ethereum', address: eoaAddr, type: 'watch', contractType: 'pending', chainTypes: { ethereum: 'pending' }, tracked: true },
        { label: 'Omitted Type', chain: 'ethereum', address: eoaAddr, contractType: 'Unchecked', tracked: true },
      ],
    },
    userId: 'u1', col: store1.col, deletedSets: emptyDeletedSets,
  })
  assert.equal(res1.status, 200)
  assert.equal(store1.recordedBulkOps.length, 0)
  assert.deepEqual(store1.docs.get(eoaAddr.toLowerCase()), existingEoaDoc)
  assert.equal(resolveMergedContractType('EOA', 'pending'), 'EOA')
  assert.equal(resolveMergedContractType('Contract', 'Unchecked'), 'Contract')
  assert.equal(resolveMergedContractType('Address', 'pending'), 'Address')
  assert.equal(resolveMergedContractType('Unknown', 'pending'), 'Unknown')
  assert.deepEqual(mergeChainTypesMaps({ ethereum: 'EOA' }, { ethereum: 'pending' }), { ethereum: 'EOA' })
  console.log('PASS: existing EOA stays EOA (re-adding pending never overwrites EOA/Contract/Address/Unknown)')

  // Case 2: Existing seed wallet untouched
  const store2 = createMockGuardedStore([existingSeedDoc])
  const res2 = await executeBulkAddressesUpsert({
    rawBody: {
      actionType: 'manual-save',
      items: [
        { label: 'Watch Attempt', chain: 'ethereum', address: seedAddr, type: 'watch', contractType: 'pending', tracked: true },
        { label: 'Omitted Attempt', chain: 'ethereum', address: seedAddr, contractType: 'pending', tracked: true },
      ],
    },
    userId: 'u1', col: store2.col, deletedSets: emptyDeletedSets,
  })
  assert.equal(res2.status, 200)
  assert.equal(store2.recordedBulkOps.length, 0)
  assert.deepEqual(store2.docs.get(seedAddr.toLowerCase()), existingSeedDoc)
  console.log('PASS: existing seed wallet untouched (watch and omitted-type re-adds emit zero writes and preserve seed record)')

  // Case 3: New address inserts as pending via insert-only $setOnInsert
  const store3 = createMockGuardedStore([])
  const res3 = await executeBulkAddressesUpsert({
    rawBody: {
      actionType: 'manual-save',
      items: [{ label: 'Fresh Pending', chain: 'ethereum', address: newAddr, type: 'watch', contractType: 'pending', chainTypes: { ethereum: 'pending' }, tracked: true }],
    },
    userId: 'u1', col: store3.col, deletedSets: emptyDeletedSets,
  })
  assert.equal(res3.status, 200)
  assert.equal(store3.recordedBulkOps.length, 1)
  const op3 = store3.recordedBulkOps[0]
  assert.ok('updateOne' in op3 && op3.updateOne && op3.updateOne.upsert === true)
  const upd3 = op3.updateOne.update
  assert.ok(isPlain(upd3) && !('$set' in upd3) && Boolean(upd3.$setOnInsert))
  assert.equal(store3.docs.get(newAddr.toLowerCase())?.contractType, 'pending')
  assert.equal(store3.docs.get(newAddr.toLowerCase())?.type, 'watch')
  console.log('PASS: new address inserts as pending via insert-only $setOnInsert watch op')

  // Case 4: Duplicates inside one chunk collapse to 1 bulkWrite op
  const store4 = createMockGuardedStore([])
  const res4 = await executeBulkAddressesUpsert({
    rawBody: {
      actionType: 'manual-save',
      items: [
        { label: 'Dup One', chain: 'ethereum', address: dupCheckLower, type: 'watch', contractType: 'pending', chainTypes: { ethereum: 'pending' }, tags: ['a'], tracked: true },
        { label: 'Dup Two', chain: 'base', address: dupCheckMixed, type: 'watch', contractType: 'pending', chainTypes: { base: 'pending' }, tags: ['b'], tracked: true },
        { label: 'Dup EOA Check', chain: 'ethereum', address: dupAddrLower, type: 'watch', contractType: 'EOA', chainTypes: { ethereum: 'EOA' }, tracked: true },
        { label: 'Dup EOA Pending', chain: 'ethereum', address: dupAddrMixed, type: 'watch', contractType: 'pending', chainTypes: { ethereum: 'pending' }, tracked: true },
      ],
    },
    userId: 'u1', col: store4.col, deletedSets: emptyDeletedSets,
  })
  assert.equal(res4.status, 200)
  assert.equal(store4.recordedBulkOps.length, 2)
  const collapsedPending = store4.docs.get(dupCheckLower.toLowerCase())
  assert.ok(collapsedPending && collapsedPending.contractType === 'pending')
  assert.deepEqual(collapsedPending.tags, ['a', 'b'])
  assert.ok(collapsedPending.chains?.includes('base'))
  assert.equal(store4.docs.get(dupAddrLower.toLowerCase())?.contractType, 'EOA')
  console.log('PASS: duplicates inside one chunk collapse to 1 bulkWrite op and 1 merged pending record')

  // Case 5: Runtime write guard enforcement
  await assert.rejects(async () => store4.col.bulkWrite([]), /Direct wallet_addresses\.bulkWrite/)
  await assert.rejects(
    async () => writeWalletAddressRecord(store4.col, { actionType: 'manual-save', execute: (c) => c.updateOne({ addressLower: newAddr.toLowerCase() }, { $set: { type: 'watch' } }, { upsert: true }) }),
    /cannot \$set type "watch"/,
  )
  await assert.rejects(
    async () => writeWalletAddressRecord(store4.col, { actionType: 'manual-save', execute: (c) => c.updateOne({ addressLower: newAddr.toLowerCase() }, { $set: { contractType: 'pending' } }, { upsert: false }) }),
    /cannot \$set unclassified contractType/,
  )
  console.log('PASS: write guard rejects unguarded writes, watch $set overwrites, and pending $set overwrites')
}

main()
