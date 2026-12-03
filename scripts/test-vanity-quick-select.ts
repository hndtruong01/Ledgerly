// scripts/test-vanity-quick-select.ts — Unit tests for Vanity Address Plan Pick from Wallets quick-select helper
import assert from 'node:assert/strict'
import { filterPickableWallets, type PickableWalletOption } from '../lib/pickable-wallets'
import {
  applyAddressesToPlanState,
  computeQuickSelectPlan,
  countSelectedVisibleOptions,
  parseCustomTopCount,
  QUICK_SELECT_TOP_PRESETS,
} from '../lib/vanity-plan'

const makeAddr = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`

const makeOption = (idx: number, overrides: Partial<PickableWalletOption> = {}): PickableWalletOption => ({
  rowKey: `evm:${makeAddr(idx)}`,
  walletId: `w-${idx}`,
  address: makeAddr(idx),
  label: `Wallet-${String(idx).padStart(3, '0')}`,
  chain: 'ethereum',
  chainFamily: 'evm',
  batchTag: idx % 2 === 0 ? 'BatchEven' : 'BatchOdd',
  isFunded: idx <= 3,
  isWatch: false,
  isTracked: idx % 5 === 0,
  listIds: idx % 3 === 0 ? ['vip'] : [],
  serverListIds: [],
  storageOrigin: 'mongodb',
  ...overrides,
})

// 1. Custom Top N parser validation
assert.deepEqual(QUICK_SELECT_TOP_PRESETS, [5, 10, 20], 'Presets should be 5, 10, 20')
assert.equal(parseCustomTopCount('15'), 15)
assert.equal(parseCustomTopCount('  42 '), 42)
assert.equal(parseCustomTopCount('0'), null)
assert.equal(parseCustomTopCount('-5'), null)
assert.equal(parseCustomTopCount('abc'), null)
assert.equal(parseCustomTopCount('12.5'), null)
assert.equal(parseCustomTopCount(''), null)

// 2. Top N respects current visible order (search + list filter + sort)
const rawPool: PickableWalletOption[] = [
  makeOption(10, { label: 'Alpha-Funded', isFunded: true, listIds: ['vip'] }),
  makeOption(11, { label: 'Beta-Funded', isFunded: true, listIds: ['vip'] }),
  makeOption(12, { label: 'Charlie-VIP', isFunded: false, listIds: ['vip'] }),
  makeOption(13, { label: 'Delta-Other', isFunded: false, listIds: [] }),
  makeOption(14, { label: 'Echo-VIP', isFunded: false, listIds: ['vip'] }),
  makeOption(15, { label: 'Foxtrot-VIP', isFunded: false, listIds: ['vip'] }),
]

// Active filter: list = 'vip', query = 'vip' -> visible order is [Charlie-VIP, Echo-VIP, Foxtrot-VIP]
const filteredVip = filterPickableWallets(rawPool, 'vip', 'vip')
assert.deepEqual(
  filteredVip.map((w) => w.label),
  ['Charlie-VIP', 'Echo-VIP', 'Foxtrot-VIP'],
  'filterPickableWallets should preserve sorted visible order',
)

const top2Filtered = computeQuickSelectPlan({
  visibleOptions: filteredVip,
  selectedAddresses: [],
  mode: 'top',
  count: 2,
})
assert.deepEqual(
  top2Filtered.toAdd.map((w) => w.label),
  ['Charlie-VIP', 'Echo-VIP'],
  'Top 2 must pick first 2 in current visible filtered order',
)
assert.equal(top2Filtered.selectedVisibleCount, 2)
assert.equal(top2Filtered.totalVisibleCount, 3)
assert.equal(top2Filtered.notice, null)

// 3. Skip already-selected addresses (case-insensitive)
const alreadySelected = [makeAddr(10).toUpperCase(), makeAddr(12)]
const top5Skip = computeQuickSelectPlan({
  visibleOptions: rawPool,
  selectedAddresses: alreadySelected,
  mode: 'top',
  count: 5,
})
assert.deepEqual(
  top5Skip.toAdd.map((w) => w.address),
  [makeAddr(11), makeAddr(13), makeAddr(14)],
  'Top 5 should inspect first 5 visible and skip already-added addresses',
)
assert.equal(top5Skip.skippedExistingCount, 2)
assert.equal(top5Skip.addedCount, 3)
assert.equal(top5Skip.selectedVisibleCount, 5)
assert.equal(top5Skip.totalVisibleCount, 6)

// 4. Respect maxSelect cap and emit short notice when capped
const cappedRun = computeQuickSelectPlan({
  visibleOptions: rawPool,
  selectedAddresses: [makeAddr(10)],
  mode: 'top',
  count: 5,
  maxSelect: 3,
})
assert.deepEqual(
  cappedRun.toAdd.map((w) => w.address),
  [makeAddr(11), makeAddr(12)],
  'Should cap additions at remaining maxSelect slots (3 - 1 = 2)',
)
assert.equal(cappedRun.cappedCount, 2)
assert.equal(cappedRun.nextAddresses.length, 3)
assert.ok(cappedRun.notice && cappedRun.notice.includes('capped at 3'), `Expected cap notice, got: ${cappedRun.notice}`)

// 5. Already at cap -> 0 added and short limit-reached notice
const atCapRun = computeQuickSelectPlan({
  visibleOptions: rawPool,
  selectedAddresses: [makeAddr(10), makeAddr(11), makeAddr(12)],
  mode: 'all',
  maxSelect: 3,
})
assert.equal(atCapRun.addedCount, 0)
assert.equal(atCapRun.cappedCount, 3)
assert.ok(atCapRun.notice && atCapRun.notice.includes('Plan limit (3) reached'), `Expected limit-reached notice, got: ${atCapRun.notice}`)

// 6. Clear mode resets selection and notice cleanly
const cleared = computeQuickSelectPlan({
  visibleOptions: rawPool,
  selectedAddresses: [makeAddr(10), makeAddr(11)],
  mode: 'clear',
})
assert.deepEqual(cleared.nextAddresses, [])
assert.equal(cleared.selectedVisibleCount, 0)
assert.equal(cleared.totalVisibleCount, 6)
assert.equal(cleared.notice, null)

// 7. 160 wallets All selection in a single batch state update (no lag)
const largePool: PickableWalletOption[] = Array.from({ length: 160 }, (_, idx) => makeOption(idx + 1))
const preSelected = [makeAddr(1), makeAddr(2), makeAddr(3)]
const t0 = performance.now()
const bulkAll = computeQuickSelectPlan({
  visibleOptions: largePool,
  selectedAddresses: preSelected,
  mode: 'all',
})
const knownLabels = new Map(largePool.map((w) => [w.address.toLowerCase(), w.label]))
const mergedState = applyAddressesToPlanState({
  addressesToAdd: bulkAll.toAdd.map((w) => w.address),
  prevAddresses: preSelected,
  prevConfigs: {},
  knownLabels,
  defaultKinds: [],
})
const elapsedMs = performance.now() - t0

assert.equal(bulkAll.addedCount, 157, 'Should add the 157 unselected wallets in one batch')
assert.equal(bulkAll.skippedExistingCount, 3)
assert.equal(bulkAll.selectedVisibleCount, 160)
assert.equal(bulkAll.totalVisibleCount, 160)
assert.equal(mergedState.nextAddresses.length, 160)
assert.equal(Object.keys(mergedState.nextConfigs).length, 157)
assert.deepEqual(countSelectedVisibleOptions(largePool, mergedState.nextAddresses), {
  selectedVisible: 160,
  totalVisible: 160,
})
assert.ok(elapsedMs < 250, `Expected single-batch 160-wallet merge <250ms, got ${elapsedMs.toFixed(2)}ms`)

console.log(
  `PASS: test-vanity-quick-select (7 assertions groups ok · 160-wallet single-batch merge in ${elapsedMs.toFixed(2)}ms)`,
)
