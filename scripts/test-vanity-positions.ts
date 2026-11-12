// scripts/test-vanity-positions.ts — Unit tests with known answers for vanity positions & URL round-trip
import assert from 'node:assert/strict'
import { parseUrlStateForPage } from '../lib/url-state/parser'
import { compileVanityConfig } from '../lib/vanity-compile'
import {
  checkFixedPositionsMatch,
  validateFixedPositions,
  type FixedPositionMap,
} from '../lib/vanity-fixed-positions'
import {
  buildMaskedPreview,
  buildPositionalFrequencyTable,
  computeDigitPreferenceScore,
  computeEndsVisibilityScore,
  computeSelectionSmartScore,
  computeSlotUniquenessScore,
  feasibility,
  resolveOwnWalletAddress,
  selectBlockSlots,
  selectEndsSlots,
  selectManualSlots,
  selectPositions,
  selectRandomSlots,
  selectSpreadSlots,
  type PositionStrategy,
} from '../lib/vanity-positions'
import { buildVanityQuickUseUrl } from '../lib/vanity-quick-use'

const TEST_ADDR = '0x5ad5b4862e9210aedf458d356789abcdef123456'

// 1. Known answers for slot selectors
assert.deepEqual(selectEndsSlots(1), [0])
assert.deepEqual(selectEndsSlots(4), [0, 1, 38, 39])
assert.deepEqual(selectSpreadSlots(5), [0, 10, 20, 29, 39])
assert.deepEqual(selectBlockSlots(3, 5), [5, 6, 7])
assert.deepEqual(selectBlockSlots(3, 39), [37, 38, 39])

let mockStep = 0
const mockRng = () => {
  mockStep = (mockStep + 0.17) % 1
  return mockStep
}
const randSlots = selectRandomSlots(4, mockRng)
assert.equal(randSlots.length, 4)
for (const s of randSlots) {
  assert.ok(s >= 0 && s < 40)
}

assert.deepEqual(selectManualSlots(3, [10, 25, 99, -5, 10, 35]), [10, 25, 35])
assert.deepEqual(selectManualSlots(3, [5]), [0, 5, 39])

// 2. Known answers for scoring components
assert.equal(computeEndsVisibilityScore(0), 35)
assert.equal(computeEndsVisibilityScore(39), 35)
assert.equal(computeEndsVisibilityScore(5), 20)
assert.equal(computeEndsVisibilityScore(10), 12)
assert.equal(computeEndsVisibilityScore(20), 5)

assert.equal(computeDigitPreferenceScore('7', true), 25)
assert.equal(computeDigitPreferenceScore('a', true), 8)
assert.equal(computeDigitPreferenceScore('7', false), 15)
assert.equal(computeDigitPreferenceScore('a', false), 15)

const cohort = [
  '0x5000000000000000000000000000000000000001',
  '0x5000000000000000000000000000000000000002',
]
const freqTable = buildPositionalFrequencyTable(cohort)
assert.equal(computeSlotUniquenessScore(0, '5', { frequencyTable: freqTable }), 0)
assert.equal(computeSlotUniquenessScore(0, '9', { frequencyTable: freqTable }), 30)

const pureDigits: FixedPositionMap = { 0: '1', 1: '2' }
assert.equal(computeSelectionSmartScore(pureDigits).mixBonus, 0)
const mixedKinds: FixedPositionMap = { 0: '1', 1: 'a' }
assert.equal(computeSelectionSmartScore(mixedKinds).mixBonus, 10)

// 3. Known answers for feasibility & hard boundaries
const feas1 = feasibility({ 0: 'a' }, false, 100_000)
assert.equal(feas1.tries, 16)
assert.equal(feas1.band, 'green')
assert.equal(feas1.blocked, false)

const feas4 = feasibility({ 0: 'a', 1: 'b', 2: 'c', 3: 'd' }, false, 100_000)
assert.equal(feas4.tries, 65536)
assert.equal(feas4.band, 'green')

const feas4cs = feasibility({ 0: '1', 1: '2', 2: 'a', 3: 'b' }, true, 100_000)
assert.equal(feas4cs.tries, 262144)

const feas8 = feasibility(
  { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8' },
  false,
  100_000
)
assert.equal(feas8.tries, 4294967296)
assert.equal(feas8.band, 'yellow')

const feas9 = feasibility(
  { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8', 8: '9' },
  false,
  100_000
)
assert.equal(feas9.band, 'red')
assert.equal(feas9.blocked, false)

const tenPos: FixedPositionMap = {
  0: '0', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
}
const feas10 = feasibility(tenPos, false, 100_000)
assert.equal(feas10.blocked, true)
assert.equal(feas10.band, 'red')

// Validate that Start is blocked above 9 fixed positions in validator & compiler
const val10 = validateFixedPositions(tenPos, false)
assert.equal(val10.valid, false)
const compiled10 = compileVanityConfig({
  patterns: [{ id: 'p10', mode: 'fixed-positions', prefix: '0:0,1:1,2:2,3:3,4:4,5:5,6:6,7:7,8:8,9:9', suffix: '', fixedPositions: tenPos }],
})
assert.equal(compiled10.valid, false)

// 4. Own wallet guard & masked preview
const thirdParty = '0x9999999999999999999999999999999999999999'
assert.equal(resolveOwnWalletAddress(thirdParty, cohort), cohort[0])
assert.equal(resolveOwnWalletAddress(cohort[1], cohort), cohort[1])

const ends4 = selectPositions('ends', 4, TEST_ADDR)
assert.equal(
  buildMaskedPreview(TEST_ADDR, ends4.positions),
  '0x5a' + '·'.repeat(36) + '56'
)

// 5. selectPositions feeds existing fixed-positions pattern & URL round-trip
const allStrategies: readonly PositionStrategy[] = [
  'smart', 'ends', 'spread', 'block', 'random', 'manual',
]
for (const strat of allStrategies) {
  const res = selectPositions(strat, 4, TEST_ADDR, {
    wallets: cohort,
    caseSensitive: false,
    manualSlots: [0, 1, 2, 3],
  })
  assert.equal(Object.keys(res.positions).length, 4)
  assert.equal(res.pattern.mode, 'fixed-positions')
  assert.ok(res.pattern.prefix.length > 0)
  assert.equal(res.feasibility.blocked, false)
  assert.ok(res.smartScore.total > 0)

  const matchResult = checkFixedPositionsMatch(TEST_ADDR, res.positions, false)
  assert.equal(matchResult.matches, true)

  // Verify URL round-trip (Open in Vanity)
  const href = buildVanityQuickUseUrl(res.pattern)
  const query = href.split('?')[1] ?? ''
  const parsedUrl = parseUrlStateForPage('vanity', query)
  assert.equal(parsedUrl.state.patterns.length, 1)
  assert.equal(parsedUrl.state.patterns[0]?.mode, 'fixed-positions')
  assert.equal(parsedUrl.state.patterns[0]?.prefix, res.pattern.prefix)

  const compiledRoundTrip = compileVanityConfig({ patterns: parsedUrl.state.patterns })
  assert.equal(compiledRoundTrip.valid, true)
}

// Clamp bounds 1..9
assert.equal(Object.keys(selectPositions('ends', 0, TEST_ADDR).positions).length, 1)
assert.equal(Object.keys(selectPositions('ends', 15, TEST_ADDR).positions).length, 9)

console.log('[PASS] All vanity positions tests passed with known answers.')
