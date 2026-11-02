// scripts/test-analytics-math.ts — Unit tests for EIP-55 checksum-uniform probability, EIP-8117 leading zeros, lookalike poisoning, substring uniqueness, and Specialness Score
import { findLookalikeMatch, LOOKALIKE_WARNING_LABEL } from '../lib/address-book'
import { buildLeadingZeroGasContext, countLeadingZeroNibbles, formatAddressEip8117 } from '../lib/eip8117'
import { findAlternatingRuns } from '../lib/wallet-analytics-alternating'
import {
  analyzeEip55ChecksumUniformity,
  computeChecksumUniformProbability,
  computeEip55ChecksumBody,
  computeWordUniformChecksumProbability,
  detectChecksumTraits,
} from '../lib/wallet-analytics-checksum'
import { computeRealTraitProbabilityOneIn } from '../lib/wallet-analytics-descriptive'
import { buildWalletAddressProfile } from '../lib/wallet-analytics-profile'
import { detectSpecialTraits } from '../lib/wallet-analytics-traits'
import { computeSubstringUniqueness } from '../lib/wallet-analytics-uniqueness'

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

console.log('--- Testing Hand-Verifiable Probability Values & EIP-8117 Leading Zero Nibbles ---')
{
  const expectedNineZeros = Math.pow(16, 9)
  const actualOdds = computeRealTraitProbabilityOneIn('leading_zeros', 9, 40)
  assert(actualOdds === 68719476736, `9 leading zeros evaluates exactly to 16^9 = ${expectedNineZeros.toLocaleString('en-US')}`)
  assert(countLeadingZeroNibbles('0x000000000f38210abcdef1234567890abcdef123') === 9, 'countLeadingZeroNibbles counts 9 leading zeros after 0x')
  const formatted8117 = formatAddressEip8117('0x000000000f38210abcdef1234567890abcdef123', true)
  assert(formatted8117.startsWith('0x0‹9›f38210'), `ERC-8117 compressed format produces "0x0‹9›f38210..." (got ${formatted8117})`)
  const gasCtx = buildLeadingZeroGasContext(4)
  assert(gasCtx.includes('Uniswap V4') && gasCtx.includes('saves calldata gas'), 'Leading-zero gas context mentions Uniswap V4 and calldata gas savings')
}

console.log('\n--- Testing EIP-55 Checksum-Uniform Letters & Hex-Word Uniform Checksum Probability ---')
{
  // Official EIP-55 test vectors
  const vec1 = computeEip55ChecksumBody('5aaeb6053f3e94c9b9a09f33669435e7ef1beaed')
  assert(vec1 === '5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', `EIP-55 test vector 1 matches spec (${vec1})`)
  const vec2 = computeEip55ChecksumBody('fb6916095ca1df60bb79ce92ce3ea74c37c5d359')
  assert(vec2 === 'fB6916095ca1df60bB79Ce92cE3Ea74c37c5d359', `EIP-55 test vector 2 matches spec (${vec2})`)

  // Probability formula 2 * (1/2)^k = 1 / 2^(k-1)
  const probK10 = computeChecksumUniformProbability(10)
  assert(probK10.oneIn === 512 && Math.abs(probK10.probability - 2 / 1024) < 1e-12, `For k=10 letters, 2*(1/2)^10 = 1 in ${probK10.oneIn} (512)`)
  const probK15 = computeChecksumUniformProbability(15)
  assert(probK15.oneIn === 16384, `For k=15 letters, 2*(1/2)^15 = 1 in ${probK15.oneIn} (16,384)`)

  // Find a deterministic 40-hex body with 5 a-f letters ("deadf" + digits) whose EIP-55 checksum is uniform
  let uniformDeadBody: string | null = null
  for (let n = 0; n < 5000; n += 1) {
    const candidate = `deadf${n.toString(10).padStart(35, '0')}`
    const info = analyzeEip55ChecksumUniformity(candidate)
    if (info.isUniform) {
      uniformDeadBody = info.eip55Body
      break
    }
  }
  assert(uniformDeadBody !== null, `Found deterministic uniform-checksum address with 5 hex letters: 0x${uniformDeadBody}`)
  if (uniformDeadBody) {
    const info = analyzeEip55ChecksumUniformity(uniformDeadBody)
    assert(info.letterCount === 5 && info.oneIn === 16, `k=5 uniform EIP-55 letters has exact probability 2*(1/2)^5 = 1 in ${info.oneIn}`)
    const traits = detectChecksumTraits(uniformDeadBody)
    assert(traits.some((t) => t.kind === 'checksum_uniform'), 'detectChecksumTraits flags checksum_uniform trait')
    assert(traits.some((t) => t.kind === 'leet_word_uniform_checksum'), 'detectChecksumTraits flags combined leet_word_uniform_checksum trait for DEAD')
  }

  const wordUniformProb = computeWordUniformChecksumProbability(4, 4, 40)
  assert(wordUniformProb.combinedOneIn === 14176, `4-char hex word (4 letters) uniform checksum odds = ${wordUniformProb.wordOneIn} * ${wordUniformProb.caseOneIn} = 1 in ${wordUniformProb.combinedOneIn}`)
}

console.log('\n--- Testing Address-Poisoning Lookalike Warning & Substring Uniqueness Lookup ---')
{
  const known = [{ address: '0x000011112222333344445555666677778888cafe', label: 'Uniswap V4 Vault' }]
  const poisoned = '0x000099998888777766665555444433332222cafe'
  const match = findLookalikeMatch(poisoned, known)
  assert(match !== null && match.isLookalike, 'Detects address matching same leading-zero count (4) and last 4 chars (cafe) but differing in middle')
  assert(match?.warningLabel === LOOKALIKE_WARNING_LABEL, `Uses exact warning label: "${match?.warningLabel}"`)

  const p1 = buildWalletAddressProfile({ id: 'w1', label: 'Vault 1', address: '0xdeadbeef11112222333344445555666677778888', chain: 'ethereum', chainFamily: 'evm', source: 'vault' })
  const p2 = buildWalletAddressProfile({ id: 'w2', label: 'Vault 2', address: '0xdeadcafe999988887777666655554444deadbeef', chain: 'ethereum', chainFamily: 'evm', source: 'vault' })
  const p3 = buildWalletAddressProfile({ id: 'w3', label: 'Vault 3', address: '0x1234567890abcdef1234567890abcdef12345678', chain: 'ethereum', chainFamily: 'evm', source: 'vault' })
  const uniqDead = computeSubstringUniqueness(p1, [p1, p2, p3], 0, 8) // "deadbeef" at pos 0..8
  assert(uniqDead.anyPositionCount === 1 && uniqDead.exactPositionCount === 0, `"deadbeef" shared by 1 other wallet at ANY position and 0 at EXACT position 0`)
  const uniqUnique = computeSubstringUniqueness(p3, [p1, p2, p3], 0, 6)
  assert(uniqUnique.isUniqueAnywhere && uniqUnique.anyPositionCount === 0, 'Unique substring reports 0 other wallets sharing it')
}

console.log('\n--- Testing Alternating & Specialness Score Scaling ---')
{
  const bodyWithAlternating = '123448484567890abcdef1234567890abcdef12'
  const altRuns = findAlternatingRuns(bodyWithAlternating, 4)
  assert(altRuns.length === 1 && altRuns[0]?.matchedText === '48484', 'findAlternatingRuns detects alternating run "48484"')
  const traits = detectSpecialTraits(bodyWithAlternating, true)
  assert(traits.some((t) => t.kind === 'alternating'), 'detectSpecialTraits includes alternating trait')

  const walletCommon = buildWalletAddressProfile({ id: 'w-common', label: 'Common', address: '0x3a9f777e4b2d8c1a9f4e2b7c5d3a1f8e9b2c4d6a', chain: 'ethereum', chainFamily: 'evm', source: 'vault' })
  const walletMedium = buildWalletAddressProfile({ id: 'w-medium', label: 'Medium', address: '0x00003a9f77e4b2d8c1a9f4e2b7c5d3a1f8e9b2c4', chain: 'ethereum', chainFamily: 'evm', source: 'vault' })
  const walletRare = buildWalletAddressProfile({ id: 'w-rare', label: 'Rare', address: '0x000000000123456789abcdef0123456789abcdef', chain: 'ethereum', chainFamily: 'evm', source: 'vault' })
  assert(walletCommon.specialnessScore < walletMedium.specialnessScore && walletMedium.specialnessScore < walletRare.specialnessScore, 'Specialness score scales strictly with mathematical rarity')
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`)
if (failed > 0) process.exit(1)
