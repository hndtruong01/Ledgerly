// scripts/test-vanity-plan-sources.ts — Pure unit tests for Address Plan MongoDB/Sheet source counts/filter and pasted 0x addresses
import {
  buildPickableUnifiedRows,
  buildPickableWalletOptions,
  computePickableListCounts,
  filterPickableWallets,
  type PickableWalletOption,
} from '../lib/pickable-wallets'
import {
  applyAddressesToPlanState,
  applyKindsToAllConfigs,
  buildPlan,
  computePickableSourceCounts,
  filterPickableBySource,
  MAX_PLAN_ADDRESSES,
  parsePastedEvmAddresses,
  parseStoredPlanDefaultKinds,
  togglePlanKind,
} from '../lib/vanity-plan'
import type { Wallet } from '../types/wallet'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`FAIL: ${msg}`)
}

const makeOpt = (addr: string, label: string, storageOrigin?: 'mongodb' | 'sheet'): PickableWalletOption => ({
  rowKey: `evm:${addr.toLowerCase()}`,
  walletId: addr,
  address: addr,
  label,
  chain: 'ethereum',
  chainFamily: 'evm',
  batchTag: 'V',
  isFunded: false,
  isWatch: false,
  isTracked: false,
  listIds: [],
  ...(storageOrigin ? { storageOrigin } : {}),
})

const A1 = '0xdeadbeefcafebabe111122223333444455556666'
const A2 = '0x1234567890abcdef1234567890abcdef12345678'
const A3 = '0xaaaa0000bbbb1111cccc2222dddd3333eeee4444'
const A4 = '0xbbbb1111cccc2222dddd3333eeee4444ffff5555'

const options: PickableWalletOption[] = [
  makeOpt(A1, 'Mongo-1', 'mongodb'),
  makeOpt(A2, 'Sheet-1', 'sheet'),
  makeOpt(A3, 'Sheet-2', 'sheet'),
]

const counts = computePickableSourceCounts(options)
assert(counts.total === 3 && counts.mongodb === 1 && counts.sheet === 2, `Unexpected counts: ${JSON.stringify(counts)}`)
assert(filterPickableBySource(options, 'all').length === 3, 'All filter should return 3')
assert(filterPickableBySource(options, 'mongodb').length === 1, 'MongoDB filter should return 1')
assert(filterPickableBySource(options, 'sheet').length === 2, 'Sheet filter should return 2')

const makeStoreWallet = (id: string, addr: string, label: string, storageOrigin: 'mongodb' | 'sheet'): Wallet => ({
  id,
  label,
  address: addr,
  chain: 'ethereum',
  derivationPath: "m/44'/60'/0'/0/0",
  chainFamily: 'evm',
  type: 'key',
  hasSecret: true,
  storageOrigin,
  createdAt: '2026-01-01T00:00:00.000Z',
})

// Verify match-... wallet saved to MongoDB keeps storageOrigin: 'mongodb' and list/address-book records appear
const mongoOnlyRows = buildPickableUnifiedRows({
  wallets: [
    makeStoreWallet('match-1700000000-1', A1, 'Mongo-Vanity-Match', 'mongodb'),
    makeStoreWallet('w-sheet', A2, 'Sheet-Excluded', 'sheet'),
  ],
  sheetWallets: [],
  trackedAddresses: [],
  listMemberRecords: [
    { listId: 'list-eth-address', address: A3, chain: 'ethereum', label: 'ETH List Member' },
    { listId: 'watchlist', address: A1, chain: 'ethereum' },
  ],
  addressBookEntries: [
    { id: 'ab-1', address: A4, label: 'AB Entry', group: 'Address Book', note: '', source: 'manual', updatedAt: '2026-01-01T00:00:00.000Z' },
  ],
})
const mongoOnlyOptions = filterPickableBySource(
  buildPickableWalletOptions(mongoOnlyRows, { evmOnly: true }),
  'mongodb',
)
assert(
  mongoOnlyOptions.length === 3,
  `Expected 3 MongoDB pickable options (match- wallet + list member + address book), got ${mongoOnlyOptions.map((o) => o.label).join(',')}`,
)

const listCounts = computePickableListCounts(
  mongoOnlyOptions,
  [
    { id: 'watchlist', name: 'Watchlist', color: 'emerald', builtIn: true, createdAt: '2025-01-01T00:00:00.000Z' },
    { id: 'address-book', name: 'Address Book', color: 'sky', builtIn: true, createdAt: '2025-01-01T00:00:00.000Z' },
    { id: 'list-eth-address', name: 'ETH ADDRESS', color: 'violet', builtIn: false, createdAt: '2025-01-01T00:00:00.000Z' },
  ],
  new Set([A4.toLowerCase()]),
)
assert(listCounts['watchlist'] === 1, `Expected Watchlist count 1, got ${listCounts['watchlist']}`)
assert(listCounts['address-book'] === 1, `Expected Address Book count 1, got ${listCounts['address-book']}`)
assert(listCounts['list-eth-address'] === 1, `Expected ETH ADDRESS count 1, got ${listCounts['list-eth-address']}`)
assert(filterPickableWallets(mongoOnlyOptions, '', 'list-eth-address').length === 1, 'Filtering by ETH ADDRESS list should return 1 item')

const parsed = parsePastedEvmAddresses(`${A1}, badaddr ${A2.toUpperCase()}\n${A2} 0x123`, [A1], MAX_PLAN_ADDRESSES)
assert(parsed.validAddresses.length === 1 && parsed.validAddresses[0] === `0x${A2.slice(2).toUpperCase()}`, 'Should accept 1 new valid 0x address')
assert(parsed.duplicateCount === 2, `Expected 2 duplicates (existing + repeat in paste), got ${parsed.duplicateCount}`)
assert(parsed.invalidTokens.length === 2, `Expected 2 invalid tokens, got ${parsed.invalidTokens.length}`)

const knownLabels = new Map<string, string>([[A2.toLowerCase(), 'Sheet-1']])
const applied = applyAddressesToPlanState({
  addressesToAdd: [A2, A3],
  prevAddresses: [],
  prevConfigs: {},
  maxAddresses: MAX_PLAN_ADDRESSES,
  knownLabels,
})
assert(applied.nextAddresses.length === 2, 'Expected 2 addresses in plan state')
assert(applied.nextConfigs[A2.toLowerCase()]?.addressLabel === 'Sheet-1', 'Expected known Sheet label preserved')
assert(applied.nextConfigs[A3.toLowerCase()]?.addressLabel === 'Pasted address', 'Expected Pasted address fallback label')

const plan = buildPlan(applied.nextAddresses, applied.nextConfigs, { speed: 100_000 })
assert(plan.patterns.length > 0 && plan.patterns.every((p) => p.feasibility.positionCount <= 9 && !p.feasibility.blocked), 'Built plan must produce valid patterns obeying 9-pos block')

// Verify unlimited (>10) wallets can be added and included in buildPlan
const twentyFiveAddrs = Array.from({ length: 25 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, 'a')}`)
const parsedMany = parsePastedEvmAddresses(twentyFiveAddrs.join(' '), [])
assert(parsedMany.validAddresses.length === 25 && parsedMany.cappedCount === 0, `Expected all 25 addresses accepted, got ${parsedMany.validAddresses.length}`)
const appliedMany = applyAddressesToPlanState({ addressesToAdd: parsedMany.validAddresses, prevAddresses: [], prevConfigs: {} })
assert(appliedMany.nextAddresses.length === 25, `Expected 25 addresses in plan state, got ${appliedMany.nextAddresses.length}`)
const planMany = buildPlan(appliedMany.nextAddresses, appliedMany.nextConfigs, { speed: 100_000 })
assert(Object.keys(planMany.chipFeasibilityByAddress).length === 25, 'Expected chip feasibility computed for all 25 selected wallets')

// Verify user-controlled defaultKinds (empty [] selects none; custom kinds honored; bulk apply updates all)
const appliedNone = applyAddressesToPlanState({ addressesToAdd: [A1, A2], prevAddresses: [], prevConfigs: {}, defaultKinds: [] })
assert((appliedNone.nextConfigs[A1.toLowerCase()]?.enabledKinds.length ?? -1) === 0, 'Empty defaultKinds must leave enabledKinds empty')
const nonePlan = buildPlan(appliedNone.nextAddresses, appliedNone.nextConfigs, { speed: 100_000 })
assert(nonePlan.patterns.length === 0, `Expected 0 patterns when defaultKinds is [], got ${nonePlan.patterns.length}`)

const appliedCustom = applyAddressesToPlanState({ addressesToAdd: [A1], prevAddresses: [], prevConfigs: {}, defaultKinds: ['suffix', 'both'] })
assert(appliedCustom.nextConfigs[A1.toLowerCase()]?.enabledKinds.join(',') === 'suffix,both', 'Custom defaultKinds must apply on add')

const bulkUpdated = applyKindsToAllConfigs([A1, A2], appliedNone.nextConfigs, ['fixed-positions'])
assert(bulkUpdated[A1.toLowerCase()]?.enabledKinds.join(',') === 'fixed-positions', 'Bulk apply must update A1')
assert(bulkUpdated[A2.toLowerCase()]?.enabledKinds.join(',') === 'fixed-positions', 'Bulk apply must update A2')
assert(togglePlanKind(['suffix'], 'prefix').join(',') === 'prefix,suffix', 'togglePlanKind must keep canonical order')
assert(togglePlanKind(['prefix', 'suffix'], 'prefix').join(',') === 'suffix', 'togglePlanKind must remove existing kind')
assert(parseStoredPlanDefaultKinds('["suffix","invalid",123,"both"]')?.join(',') === 'suffix,both', 'parseStoredPlanDefaultKinds must filter invalid items')
assert(parseStoredPlanDefaultKinds('[]')?.length === 0, 'parseStoredPlanDefaultKinds must preserve empty array')
assert(parseStoredPlanDefaultKinds('bad-json') === null, 'parseStoredPlanDefaultKinds must return null on invalid JSON')

console.log('PASS: Address Plan MongoDB-only sourcing, unlimited wallet selection (25+), custom pick types, & multi-address paste unit tests passed.')
