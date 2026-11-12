// scripts/test-vanity-positions.ts — Unit tests with known answers for vanity positions
import assert from 'node:assert/strict'
import {
  checkFixedPositionsMatch,
  type FixedPositionMap,
} from '../lib/vanity-fixed-positions'
import {
  buildPositionalFrequencyTable,
  computeDigitPreferenceScore,
  computeEndsVisibilityScore,
  computeSelectionSmartScore,
  computeSlotUniquenessScore,
  feasibility,
  selectBlockSlots,
  selectEndsSlots,
  selectManualSlots,
  selectPositions,
  selectRandomSlots,
  selectSpreadSlots,
  type PositionStrategy,
} from '../lib/vanity-positions'

const TEST_ADDR = '0x5ad5b4862e9210aedf458d356789abcdef123456'
// TEST_ADDR length without 0x: 40 chars
// Char at 0: '5', Char at 1: 'a', Char at 38: '5', Char at 39: '6'

// 1. Known answers for slot selectors
assert.deepEqual(selectEndsSlots(1), [0])
assert.deepEqual(selectEndsSlots(4), [0, 1, 38, 39])
assert.deepEqual(selectSpreadSlots(5), [0, 10, 20, 29, 39])
assert.deepEqual(selectBlockSlots(3, 5), [5, 6, 7])
assert.deepEqual(selectBlockSlots(3, 39), [37, 38, 39])

// Mock RNG returning pseudo-deterministic values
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
// Manual fills with ends if fewer than requested
assert.deepEqual(selectManualSlots(3, [5]), [0, 5, 39])

// 2. Known answers for scoring components
assert.equal(computeEndsVisibilityScore(0), 35)
assert.equal(computeEndsVisibilityScore(39), 35)
assert.equal(computeEndsVisibilityScore(5), 20)
assert.equal(computeEndsVisibilityScore(10), 12)
assert.equal(computeEndsVisibilityScore(20), 5)

// Digit preference when case sensitive
assert.equal(computeDigitPreferenceScore('7', true), 25)
assert.equal(computeDigitPreferenceScore('a', true), 8)
assert.equal(computeDigitPreferenceScore('7', false), 15)
assert.equal(computeDigitPreferenceScore('a', false), 15)

// Positional frequency & uniqueness vs cohort
const cohort = [
  '0x5000000000000000000000000000000000000001',
  '0x5000000000000000000000000000000000000002',
]
const freqTable = buildPositionalFrequencyTable(cohort)
assert.equal(computeSlotUniquenessScore(0, '5', { frequencyTable: freqTable }), 0)
assert.equal(computeSlotUniquenessScore(0, '9', { frequencyTable: freqTable }), 30)

// Char mix bonus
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

// Case sensitive: 2 letters out of 4 -> 16^4 * 2^2 = 262,144
const feas4cs = feasibility({ 0: '1', 1: '2', 2: 'a', 3: 'b' }, true, 100_000)
assert.equal(feas4cs.tries, 262144)

// Heavy search: yellow band
const feas8 = feasibility(
  { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8' },
  false,
  100_000
)
assert.equal(feas8.tries, 4294967296)
assert.equal(feas8.band, 'yellow')

// Very heavy search: red band
const feas9 = feasibility(
  { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8', 8: '9' },
  false,
  100_000
)
assert.equal(feas9.band, 'red')
assert.equal(feas9.blocked, false)

// Hard boundary from RULES.md: count > 9 blocks Start and gives red band
const feas10 = feasibility(
  {
    0: '0',
    1: '1',
    2: '2',
    3: '3',
    4: '4',
    5: '5',
    6: '6',
    7: '7',
    8: '8',
    9: '9',
  },
  false,
  100_000
)
assert.equal(feas10.blocked, true)
assert.equal(feas10.band, 'red')

// 4. selectPositions feeds existing fixed-positions pattern
const allStrategies: readonly PositionStrategy[] = [
  'smart',
  'ends',
  'spread',
  'block',
  'random',
  'manual',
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

  // Verify direct compatibility with existing match checker
  const matchResult = checkFixedPositionsMatch(TEST_ADDR, res.positions, false)
  assert.equal(matchResult.matches, true)
}

// Clamp bounds 1..9
const clampedLow = selectPositions('ends', 0, TEST_ADDR)
assert.equal(Object.keys(clampedLow.positions).length, 1)
const clampedHigh = selectPositions('ends', 15, TEST_ADDR)
assert.equal(Object.keys(clampedHigh.positions).length, 9)

console.log('[PASS] All vanity positions tests passed with known answers.')
