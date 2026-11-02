// scripts/test-analytics-math.ts — Unit tests for probability formulas, alternating pattern detection, and Specialness Score
import { findAlternatingRuns } from '../lib/wallet-analytics-alternating'
import { computeRealTraitProbabilityOneIn } from '../lib/wallet-analytics-descriptive'
import { buildWalletAddressProfile } from '../lib/wallet-analytics-profile'
import { detectSpecialTraits } from '../lib/wallet-analytics-traits'

let passed = 0
let failed = 0

const assert = (condition: boolean, msg: string): void => {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${msg}`)
  } else {
    failed += 1
    console.error(`  ✗ FAIL: ${msg}`)
  }
}

console.log('--- Testing Hand-Verifiable Probability Values ---')

// 1. "000000000" (9 leading zeros): Math.round(16^9) = 68,719,476,736
{
  const expectedNineZeros = Math.pow(16, 9)
  const actualOdds = computeRealTraitProbabilityOneIn('leading_zeros', 9, 40)
  assert(actualOdds === 68719476736, `9 leading zeros evaluates exactly to 16^9 = ${expectedNineZeros.toLocaleString('en-US')}`)
  assert(actualOdds === expectedNineZeros, 'Matches Math.pow(16, 9) exactly')
}

// 2. Alternating pattern "48484": length 5, unit "48"
{
  const bodyWithAlternating = '123448484567890abcdef1234567890abcdef12'
  const altRuns = findAlternatingRuns(bodyWithAlternating, 4)
  assert(altRuns.length === 1, 'findAlternatingRuns detects alternating run')
  assert(altRuns[0].matchedText === '48484', 'Matched text is exactly "48484"')
  assert(altRuns[0].unit === '48', 'Identified unit is "48"')

  const traits = detectSpecialTraits(bodyWithAlternating, true)
  const altTrait = traits.find((t) => t.kind === 'alternating')
  assert(altTrait !== undefined, 'detectSpecialTraits includes trait of kind alternating')
  assert(altTrait?.label.includes('Alternating Run 48484 (Unit "48")') ?? false, `Explicit UI label: "${altTrait?.label}"`)
}

// 3. 1-in-8 traits: sliding 38 windows in 40-character address
{
  // A 3-character run (repeat, L=3, N=40)
  const repeatOdds = computeRealTraitProbabilityOneIn('repeat', 3, 40)
  assert(repeatOdds === 7 || repeatOdds === 8, `3-character repeat odds is 1 in ${repeatOdds} (~1 in 8)`)

  // A 3-character sequence (sequence_asc, L=3, N=40): windows=38, validStarts=14, prob = 532/4096 = 1/7.7 -> 8
  const seqOdds = computeRealTraitProbabilityOneIn('sequence_asc', 3, 40)
  assert(seqOdds === 8, `3-character sequence odds is exactly 1 in ${seqOdds}`)

  // A 5-character palindrome (palindrome, L=5, N=40): constrainedPairs=2, windows=36, prob = 33.75/256 = 1/7.58 -> 8
  const palOdds = computeRealTraitProbabilityOneIn('palindrome', 5, 40)
  assert(palOdds === 8, `5-character palindrome odds is exactly 1 in ${palOdds}`)
}

console.log('\n--- Testing Specialness Score Scaling (Rarity vs Conflation) ---')
{
  // Wallet A: Only has a common 1-in-8 trait
  const walletCommon = buildWalletAddressProfile({
    id: 'w-common',
    label: 'Common Wallet',
    address: '0x3a9f777e4b2d8c1a9f4e2b7c5d3a1f8e9b2c4d6a', // contains "777"
    chain: 'ethereum',
    chainFamily: 'evm',
    source: 'vault',
  })
  console.log(`Common wallet (1-in-8 trait) specialness score: ${walletCommon.specialnessScore}`)
  assert(walletCommon.specialnessScore <= 15, `Common wallet with 1-in-8 trait is appropriately scored low (${walletCommon.specialnessScore} <= 15)`)

  // Wallet B: Has a 1-in-65,536 trait (e.g. 4 leading zeros = 16^4 = 65,536)
  const walletMedium = buildWalletAddressProfile({
    id: 'w-medium',
    label: 'Medium Wallet',
    address: '0x00003a9f77e4b2d8c1a9f4e2b7c5d3a1f8e9b2c4', // 4 leading zeros
    chain: 'ethereum',
    chainFamily: 'evm',
    source: 'vault',
  })
  console.log(`Medium wallet (1-in-65,536 trait) specialness score: ${walletMedium.specialnessScore}`)
  assert(walletMedium.specialnessScore >= 35 && walletMedium.specialnessScore <= 55, `Medium wallet (1-in-65,536) scores appropriately (${walletMedium.specialnessScore} in [35, 55])`)

  // Wallet C: Astronomical wallet with 9 leading zeros (1 in 68,719,476,736)
  const walletRare = buildWalletAddressProfile({
    id: 'w-rare',
    label: 'Rare Wallet',
    address: '0x000000000123456789abcdef0123456789abcdef', // 9 leading zeros
    chain: 'ethereum',
    chainFamily: 'evm',
    source: 'vault',
  })
  console.log(`Astronomical wallet (1-in-68-billion trait) specialness score: ${walletRare.specialnessScore}`)
  assert(walletRare.specialnessScore >= 90, `Astronomical wallet scores >= 90 (${walletRare.specialnessScore})`)

  // Ensure common wallet cannot outscore rare wallet even with multiple 1-in-8 traits
  assert(walletCommon.specialnessScore < walletMedium.specialnessScore, 'Common wallet score < medium wallet score')
  assert(walletMedium.specialnessScore < walletRare.specialnessScore, 'Medium wallet score < rare wallet score')
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`)
if (failed > 0) process.exit(1)
