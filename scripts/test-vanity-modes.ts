// scripts/test-vanity-modes.ts — Unit tests for fixed-positions, multi-substring AND, and per-pattern targets
import { checkFixedPositionsMatch, parseFixedPositionsSpec, validateFixedPositions } from '../lib/vanity-fixed-positions'
import { checkMultiSubstringAndMatch, parseMultiSubstrings, validateMultiSubstrings } from '../lib/vanity-multi-and'
import { compileVanityConfig } from '../lib/vanity-compile'
import { matchAddressAgainstRules } from '../lib/vanity-matcher'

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

console.log('--- Testing Fixed Positions Mode ---')
{
  const fixedSpec = '0:c,1:a,2:f,3:e,38:d,39:e'
  const parsed = parseFixedPositionsSpec(fixedSpec)
  assert(parsed[0] === 'c' && parsed[1] === 'a' && parsed[39] === 'e', 'parseFixedPositionsSpec parses string format correctly')

  const val = validateFixedPositions(parsed, false)
  assert(val.valid && val.count === 6, 'validateFixedPositions identifies 6 fixed positions')
  assert(val.probability === Math.pow(16, -6), 'Exact probability equals (1/16)^6')
  assert(val.oddsOneIn === Math.pow(16, 6), `Exact oddsOneIn is 16^6 = ${Math.pow(16, 6)}`)

  // Known address
  const knownAddress = '0xcafe0000000000000000000000000000000000de'
  const matchResult = checkFixedPositionsMatch(knownAddress, parsed, false)
  assert(matchResult.matches, 'Known fixed address matches fixed positions constraints')
  assert(matchResult.highlightRanges.length === 6, 'Highlights exact 6 positions')

  const nonMatching = '0xdead0000000000000000000000000000000000de'
  const noMatchResult = checkFixedPositionsMatch(nonMatching, parsed, false)
  assert(!noMatchResult.matches, 'Non-matching address correctly rejected')

  // Validation rejects invalid hex characters
  const invalidVal = validateFixedPositions({ 5: 'z' }, false)
  assert(!invalidVal.valid && invalidVal.error !== null, 'Rejects non-hex char in fixed positions')
}

console.log('\n--- Testing Multi-Substring AND Mode ---')
{
  const subSpec = 'cafe+babe'
  const parsed = parseMultiSubstrings(subSpec)
  assert(parsed.length === 2 && parsed[0] === 'cafe' && parsed[1] === 'babe', 'parseMultiSubstrings parses + delimited tokens')

  const val = validateMultiSubstrings(parsed, false)
  assert(val.valid && val.totalLen === 8, 'validateMultiSubstrings validates 2 substrings totaling 8 chars')
  assert(val.probability > 0 && val.oddsOneIn > 1, `Probability is valid (1 in ${val.oddsOneIn})`)

  // Known address with both substrings at arbitrary positions
  const knownAddress1 = '0x0000cafe0000000000000000000000000000babe'
  const matchRes1 = checkMultiSubstringAndMatch(knownAddress1, parsed, false)
  assert(matchRes1.matches, 'Known address containing both "cafe" and "babe" matches')
  assert(matchRes1.highlightRanges.length === 2, 'Highlights both substring ranges')

  // Address with only one substring
  const knownAddress2 = '0x0000cafe00000000000000000000000000000000'
  const matchRes2 = checkMultiSubstringAndMatch(knownAddress2, parsed, false)
  assert(!matchRes2.matches, 'Address containing only 1 of 2 required substrings is rejected')

  // Rejects invalid characters
  const invalidVal = validateMultiSubstrings(['cafe', 'xyz'], false)
  assert(!invalidVal.valid, 'Rejects substrings with non-hex characters')
}

console.log('\n--- Testing Per-Pattern Target Matches in Compiler ---')
{
  const config = compileVanityConfig({
    patterns: [
      { id: 'pat-1', mode: 'suffix', prefix: '', suffix: '123', targetMatches: 5 },
      { id: 'pat-2', mode: 'suffix', prefix: '', suffix: '456', targetMatches: 5 },
    ],
  })
  assert(config.valid, 'Config with per-pattern targets compiles successfully')
  assert(config.compiledPatterns[0].targetMatches === 5, 'Pattern 1 preserves targetMatches: 5')
  assert(config.compiledPatterns[1].targetMatches === 5, 'Pattern 2 preserves targetMatches: 5')
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`)
if (failed > 0) process.exit(1)
