// scripts/test-vanity-char-count.ts — Unit tests for Vanity "Character count" multinomial probability, binomial cross-check, validation, and match verification
import assert from 'node:assert/strict'
import {
  compileVanityConfig,
  computeMultinomialCharCountProbability,
  createVanityStepper,
  validateCharCountTargets,
  verifyAddressCharCounts,
  verifyAndFormatMatch,
} from '../lib/vanity'

// 1. Known probability calculation: exactly 3 of a specific hex digit ('a') in 40 positions
// Cross-checked against the binomial formula C(40, 3) * (1/16)^3 * (15/16)^37
const binom40Choose3 = (40 * 39 * 38) / (3 * 2 * 1) // 9880
const expectedBinomialProb = binom40Choose3 * Math.pow(1 / 16, 3) * Math.pow(15 / 16, 37)
const computedExact3Prob = computeMultinomialCharCountProbability([{ char: 'a', count: 3 }], 'exact', 40, false)

assert.equal(binom40Choose3, 9880)
assert.ok(
  Math.abs(computedExact3Prob - expectedBinomialProb) < 1e-15,
  `Expected ${expectedBinomialProb}, got ${computedExact3Prob}`
)

// 2. Single-character "at-least" 3 of 'a' in 40 positions cross-checked against 1 - sum_{k=0..2} C(40,k)*(1/16)^k*(15/16)^(40-k)
const p0 = 1 * Math.pow(15 / 16, 40)
const p1 = 40 * (1 / 16) * Math.pow(15 / 16, 39)
const p2 = ((40 * 39) / 2) * Math.pow(1 / 16, 2) * Math.pow(15 / 16, 38)
const expectedAtLeast3Prob = 1 - (p0 + p1 + p2)
const computedAtLeast3Prob = computeMultinomialCharCountProbability([{ char: 'a', count: 3 }], 'at-least', 40, false)

assert.ok(
  Math.abs(computedAtLeast3Prob - expectedAtLeast3Prob) < 1e-14,
  `Expected at-least probability ${expectedAtLeast3Prob}, got ${computedAtLeast3Prob}`
)

// 3. Multi-character multinomial exact probability: 5 of 'a', 4 of 'b', 6 of '9' in 40 positions
// Formula: 40! / (5! * 4! * 6! * 25!) * (1/16)^15 * (13/16)^25
const fact = (n: number): number => {
  let r = 1
  for (let i = 2; i <= n; i += 1) r *= i
  return r
}
const expectedMultinomialMulti =
  (fact(40) / (fact(5) * fact(4) * fact(6) * fact(25))) *
  Math.pow(1 / 16, 15) *
  Math.pow(13 / 16, 25)
const computedMultiExact = computeMultinomialCharCountProbability(
  [
    { char: 'a', count: 5 },
    { char: 'b', count: 4 },
    { char: '9', count: 6 },
  ],
  'exact',
  40,
  false
)
assert.ok(
  Math.abs(computedMultiExact - expectedMultinomialMulti) / expectedMultinomialMulti < 1e-12,
  `Expected multi-char multinomial ${expectedMultinomialMulti}, got ${computedMultiExact}`
)

// 4. Validation: sum > 40 rejected, near-impossible (e.g. 30 of one character) warns
const over40 = validateCharCountTargets(
  [
    { char: 'a', count: 25 },
    { char: 'b', count: 20 },
  ],
  'at-least'
)
assert.equal(over40.valid, false)
assert.ok(over40.error?.includes('exceeds the 40-character address length'))

const nearImpossible30 = validateCharCountTargets([{ char: 'a', count: 30 }], 'at-least')
assert.equal(nearImpossible30.valid, true)
assert.equal(nearImpossible30.isStatisticallyNearImpossible, true)
assert.ok(nearImpossible30.warning && nearImpossible30.warning.includes('Statistically near-impossible'))

// 5. Real secp256k1 search + privateKey recomputation + direct character counting verification
const config = compileVanityConfig({
  patterns: [
    {
      id: 'cc-test',
      mode: 'char-count',
      prefix: 'a:3+b:3',
      suffix: '',
      charCounts: [
        { char: 'a', count: 3 },
        { char: 'b', count: 3 },
      ],
      charCountComparator: 'at-least',
    },
  ],
})
assert.equal(config.valid, true)

const stepper = createVanityStepper(undefined, BigInt(123456789))
let foundMatch: { address: string; privateKey: `0x${string}` } | null = null
for (let batch = 0; batch < 25 && !foundMatch; batch += 1) {
  const res = stepper.stepBatch(config.compiledPatterns, 512)
  if (res.matches.length > 0) {
    foundMatch = { address: res.matches[0].address, privateKey: res.matches[0].privateKey }
  }
}
assert.ok(foundMatch, 'Expected to find an address with >=3 of a and >=3 of b within 12,800 steps')
const verifiedAddr = verifyAndFormatMatch(foundMatch.privateKey, foundMatch.address, config.compiledPatterns)
const directCheck = verifyAddressCharCounts(
  verifiedAddr,
  [
    { char: 'a', count: 3 },
    { char: 'b', count: 3 },
  ],
  'at-least',
  false
)
assert.equal(directCheck.matches, true)
assert.ok((directCheck.actualCounts.a ?? 0) >= 3)
assert.ok((directCheck.actualCounts.b ?? 0) >= 3)

process.stdout.write(
  `PASS: test-vanity-char-count.ts\n` +
    `  - Binomial C(40,3)*(1/16)^3*(15/16)^37 = ${expectedBinomialProb.toFixed(10)} (diff=${Math.abs(computedExact3Prob - expectedBinomialProb).toExponential(2)})\n` +
    `  - At-least 3 of 'a' tail probability  = ${computedAtLeast3Prob.toFixed(10)}\n` +
    `  - Multinomial (a:5, b:4, 9:6) exact   = ${computedMultiExact.toExponential(6)}\n` +
    `  - Verified match ${verifiedAddr} (a=${directCheck.actualCounts.a}, b=${directCheck.actualCounts.b})\n`
)
