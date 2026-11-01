// scripts/test-vanity-palindrome.ts — Unit tests for palindrome-anywhere Vanity mode, dictionary hex words, and Base58 validation

import assert from 'node:assert/strict'
import { compileVanityConfig } from '@/lib/vanity'
import { VALID_HEX_DICTIONARY_WORDS } from '@/lib/vanity-hex-words'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import { computePalindromeAnywhereProbability, findPalindromeSubstring } from '@/lib/vanity-palindrome'
import { validateBase58Pattern } from '@/lib/vanity-base58'

function runPalindromeTests(): void {
  console.log('=== Vanity Palindrome Anywhere & Hex Dictionary Unit Tests ===\n')

  // 1. Known palindrome address containing 7-char palindrome 'abcdcba' at index 10..17
  const body40 = '1234567890abcdcba9876543210fedcba9876543'
  assert.equal(body40.length, 40, 'Test address body must be 40 hex chars')

  const match7 = findPalindromeSubstring(body40, 7, 'exact')
  assert.ok(match7, 'Expected 7-char palindrome abcdcba to be detected')
  assert.equal(match7.start, 10)
  assert.equal(match7.end, 17)
  assert.equal(match7.substring, 'abcdcba')

  // 2. Compile via compileVanityConfig and verify matchAddressAgainstRules highlight range
  const compiled = compileVanityConfig({
    patterns: [
      {
        id: 'pal-7',
        mode: 'palindrome-anywhere',
        prefix: '',
        suffix: '',
        length: 7,
        palindromeLengthMode: 'exact',
      },
    ],
  })
  assert.equal(compiled.valid, true, 'Expected palindrome-anywhere L=7 config to compile cleanly')
  assert.equal(compiled.compiledPatterns.length, 1)

  const matchRes = matchAddressAgainstRules(body40, compiled.compiledPatterns)
  assert.ok(matchRes, 'Expected matchAddressAgainstRules to return a match for abcdcba')
  assert.deepEqual(matchRes.highlightRanges, [[10, 17]], 'Expected highlight range [[10, 17]] for abcdcba')

  // 3. Probability formula verification: (1/16)^floor((L-1)/2) * (40 - L + 1)
  const expectedProb7 = Math.pow(1 / 16, 3) * (40 - 7 + 1)
  const actualProb7 = computePalindromeAnywhereProbability(7, false)
  assert.ok(Math.abs(actualProb7 - expectedProb7) < 1e-15, 'Probability for L=7 must match (1/16)^3 * 34')

  // 4. Non-palindrome address must not match L=7
  const noPalBody = '0123456789abcdef0123456789abcdef01234567'
  assert.equal(findPalindromeSubstring(noPalBody, 7, 'min'), null, 'Non-palindrome address must return null')

  // 5. Verify dictionary hex words list
  assert.equal(VALID_HEX_DICTIONARY_WORDS.length, 102, 'Expected 102 English dictionary hex words (a-f only, length 3-8)')
  for (const w of VALID_HEX_DICTIONARY_WORDS) {
    assert.ok(/^[a-f]{3,8}$/.test(w), `Hex word ${w} must contain only a-f and have length 3-8`)
  }

  // 6. Verify Base58 validation rejects 0, O, I, l immediately
  const badB58 = validateBase58Pattern({
    rawPattern: '10OIl',
    chain: 'bitcoin-p2pkh',
    mode: 'prefix',
    caseSensitive: true,
    effectiveSpeed: 2000,
  })
  assert.equal(badB58.valid, false, 'Base58 pattern containing 0, O, I, l must be rejected')
  assert.equal(badB58.probability, 0, 'Invalid Base58 pattern must have 0 probability')

  console.log('[PASS] All palindrome-anywhere, dictionary hex words, and Base58 validation tests passed.')
}

runPalindromeTests()
