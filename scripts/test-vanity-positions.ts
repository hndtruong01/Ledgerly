// scripts/test-vanity-positions.ts — Unit tests with known answers for vanity positions, feasibility bar, & URL round-trip
import assert from 'node:assert/strict'
import { parseUrlStateForPage } from '../lib/url-state/parser'
import {
  computeEvmAddressSpaceCount,
  pickMagnitudeComparison,
} from '../lib/vanity-address-space'
import { validateBase58Pattern } from '../lib/vanity-base58'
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
  computePatternPositionCount,
  computeSelectionSmartScore,
  computeSlotUniquenessScore,
  feasibility,
  feasibilityForPattern,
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

// 3. Known answers for feasibility labels (Feasible, Hard, Unrealistic) & >9 confirmation
assert.equal(pickMagnitudeComparison(46), 'Feasible')
assert.equal(pickMagnitudeComparison(39), 'Hard')
assert.equal(pickMagnitudeComparison(35), 'Unrealistic')
assert.equal(computeEvmAddressSpaceCount({ oddsOneIn: 65536 }).magnitudeComparison, 'Feasible')

const feas1 = feasibility({ 0: 'a' }, false, 100_000)
assert.equal(feas1.tries, 16)
assert.equal(feas1.band, 'green')
assert.equal(feas1.label, 'Feasible')
assert.equal(feas1.blocked, false)

const feas8 = feasibility(
  { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8' },
  false,
  100_000
)
assert.equal(feas8.tries, 4294967296)
assert.equal(feas8.band, 'yellow')
assert.equal(feas8.label, 'Hard')

const feas9 = feasibility(
  { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 7: '8', 8: '9' },
  false,
  100_000
)
assert.equal(feas9.band, 'red')
assert.equal(feas9.label, 'Unrealistic')
assert.equal(feas9.blocked, false)

const tenPos: FixedPositionMap = {
  0: '0', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
}
const feas10Unconfirmed = feasibility(tenPos, false, 100_000, 10_000_000, false)
assert.equal(feas10Unconfirmed.blocked, false)
assert.equal(feas10Unconfirmed.label, 'Unrealistic')
assert.ok(feas10Unconfirmed.warning && feas10Unconfirmed.warning.includes('Start stays enabled'))

const feas10Confirmed = feasibility(tenPos, false, 100_000, 10_000_000, true)
assert.equal(feas10Confirmed.blocked, false)
assert.equal(feas10Confirmed.label, 'Unrealistic')

const val10 = validateFixedPositions(tenPos, false)
assert.equal(val10.valid, true)
assert.ok(val10.warning && val10.warning.includes('fixed positions require'))

// Substring & Base58 >9 position feasibility check
assert.equal(computePatternPositionCount({ id: 'p', mode: 'both', prefix: 'deadbeef', suffix: 'cafe' }), 12)
const b58Ten = validateBase58Pattern({
  rawPattern: '123456789A',
  chain: 'solana',
  mode: 'prefix',
  caseSensitive: true,
  effectiveSpeed: 2400,
})
assert.equal(b58Ten.valid, true)
const b58FeasWarn = feasibilityForPattern({
  probability: b58Ten.probability,
  positionCount: b58Ten.effectiveVariablePattern.length,
  speed: 2400,
  confirmed: false,
})
assert.equal(b58FeasWarn.blocked, false)
assert.equal(b58FeasWarn.band, 'red')
const b58FeasConfirmed = feasibilityForPattern({
  probability: b58Ten.probability,
  positionCount: b58Ten.effectiveVariablePattern.length,
  speed: 2400,
  confirmed: true,
})
assert.equal(b58FeasConfirmed.blocked, false)

// 4. Own wallet guard, masked preview, & URL round-trip
const thirdParty = '0x9999999999999999999999999999999999999999'
assert.equal(resolveOwnWalletAddress(thirdParty, cohort), cohort[0])
const ends4 = selectPositions('ends', 4, TEST_ADDR)
assert.equal(buildMaskedPreview(TEST_ADDR, ends4.positions), '0x5a' + '·'.repeat(36) + '56')

const allStrategies: readonly PositionStrategy[] = ['smart', 'ends', 'spread', 'block', 'random', 'manual']
for (const strat of allStrategies) {
  const res = selectPositions(strat, 4, TEST_ADDR, { wallets: cohort, caseSensitive: false, manualSlots: [0, 1, 2, 3] })
  assert.equal(Object.keys(res.positions).length, 4)
  assert.equal(res.feasibility.label, 'Feasible')
  assert.equal(checkFixedPositionsMatch(TEST_ADDR, res.positions, false).matches, true)
  const href = buildVanityQuickUseUrl(res.pattern)
  const parsedUrl = parseUrlStateForPage('vanity', href.split('?')[1] ?? '')
  assert.equal(compileVanityConfig({ patterns: parsedUrl.state.patterns }).valid, true)
}

console.log('[PASS] All vanity positions & feasibility tests passed with known answers.')
