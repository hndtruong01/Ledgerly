// scripts/test-vanity-indexed-matcher.ts — Offline equivalence, 500-cap, EVM case-insensitive vs EIP-55, and Base58 case-sensitive tests
import assert from 'node:assert/strict'
import { getAddress } from 'viem'
import { parseVanityPatterns, serializeVanityPatterns, validateSchemasAgainstSecretDenylist } from '../lib/url-state/parser'
import { vanityUrlSchema } from '../lib/url-state/schemas'
import { matchBase58Address } from '../lib/vanity-base58'
import { compileNibblePatterns, checkDigestIndexed, checkDigestSinglePattern, digestToAddressLowerBody, getCachedDigestLengthIndex } from '../lib/vanity-byte-matcher'
import { buildIndexedPatternLookup } from '../lib/vanity-indexed-matcher'
import { createPatternCounters, matchAddressAgainstRules, matchAddressAgainstRulesNaive, type MatchablePattern } from '../lib/vanity-matcher'
import { scoreDigestNibblePrefix, type CandidateScoreResult, type ScorableCompiledNibblePattern } from '../lib/vanity-prefix-scorer'
import { compileVanityConfig, MAX_VANITY_PATTERNS, type VanityPatternInput } from '../lib/vanity-rules'
import { MAX_PLAN_PATTERNS } from '../lib/vanity-plan/build-plan'

const createPrng = (seed: number) => {
  let state = seed >>> 0
  return (): number => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

const HEX = '0123456789abcdef'
const randomHex = (rng: () => number, len: number): string => {
  let out = ''
  for (let i = 0; i < len; i += 1) out += HEX[Math.floor(rng() * 16)]
  return out
}

const randomCaseMix = (rng: () => number, s: string): string =>
  s.split('').map((ch) => (rng() < 0.5 ? ch.toUpperCase() : ch.toLowerCase())).join('')

const bodyToDigest = (bodyLower: string): Uint8Array => {
  const digest = new Uint8Array(32)
  for (let i = 0; i < 20; i += 1) {
    digest[12 + i] = Number.parseInt(bodyLower.slice(i * 2, i * 2 + 2), 16)
  }
  return digest
}

const naiveScoreDigest = (digest: Uint8Array, compiled: ScorableCompiledNibblePattern[]): CandidateScoreResult => {
  const getNibble = (d: Uint8Array, idx: number): number => {
    const b = d[12 + (idx >> 1)]
    return (idx & 1) === 0 ? b >> 4 : b & 0x0f
  }
  let bestLen = -1, bestTarget = 4, bestStart = 0, bestEnd = 0, bestAltStart = -1, bestAltEnd = -1
  let bestCp: ScorableCompiledNibblePattern | null = null, bestIdx = -1
  for (let i = 0; i < compiled.length; i += 1) {
    const cp = compiled[i], mode = cp.raw.mode
    let m = 0, tLen = 0, rStart = 0, rEnd = 0, altStart = -1, altEnd = -1
    if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !cp.raw.freeChars)) {
      const pNibs = cp.prefixNibbles, sNibs = cp.suffixNibbles
      tLen = pNibs.length + sNibs.length; if (tLen === 0) continue
      let mp = 0, ms = 0
      while (mp < pNibs.length && getNibble(digest, mp) === pNibs[mp]) mp += 1
      while (ms < sNibs.length && getNibble(digest, 39 - ms) === sNibs[sNibs.length - 1 - ms]) ms += 1
      m = mp + ms
      if (mp >= ms) { rStart = 0; rEnd = mp; if (ms > 0) { altStart = 40 - ms; altEnd = 40 } }
      else { rStart = 40 - ms; rEnd = 40; if (mp > 0) { altStart = 0; altEnd = mp } }
    } else if (mode === 'suffix') {
      const sNibs = cp.suffixNibbles; tLen = sNibs.length; if (tLen === 0) continue
      while (m < tLen && getNibble(digest, 39 - m) === sNibs[tLen - 1 - m]) m += 1
      rStart = 40 - m; rEnd = 40
    } else if (mode === 'contains') {
      const pNibs = cp.prefixNibbles; tLen = pNibs.length; if (tLen === 0) continue
      for (let st = 0; st <= 40 - tLen; st += 1) {
        let cur = 0; while (cur < tLen && getNibble(digest, st + cur) === pNibs[cur]) cur += 1
        if (cur > m) { m = cur; rStart = st; rEnd = st + cur }
      }
    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      tLen = cp.length || 4; const first = getNibble(digest, 0)
      if (cp.fixedNibble < 0 || first === cp.fixedNibble) { m = 1; while (m < tLen && getNibble(digest, m) === first) m += 1 }
      rStart = 0; rEnd = m
    } else if ((mode === 'mirror' || mode === 'same-ends') && cp.raw.freeChars) {
      tLen = cp.length || 4
      while (m < tLen && getNibble(digest, m) === getNibble(digest, mode === 'mirror' ? 39 - m : 40 - tLen + m)) m += 1
      rStart = 0; rEnd = m
      if (m > 0) { altStart = mode === 'mirror' ? 40 - m : 40 - tLen; altEnd = mode === 'mirror' ? 40 : 40 - tLen + m }
    } else {
      const nibs = cp.prefixNibbles.length > 0 ? cp.prefixNibbles : cp.suffixNibbles; tLen = nibs.length; if (tLen === 0) continue
      while (m < tLen && getNibble(digest, m) === nibs[m]) m += 1
      rStart = 0; rEnd = m
    }
    if (m > bestLen || (m === bestLen && tLen < bestTarget) || bestCp === null) {
      bestLen = m; bestTarget = tLen; bestStart = rStart; bestEnd = rEnd
      bestAltStart = altStart; bestAltEnd = altEnd; bestCp = cp; bestIdx = cp.patternIndex ?? i
    }
  }
  const finalLen = bestLen < 0 ? 0 : bestLen
  const bestRange: [number, number] = [bestStart, bestEnd]
  const bestRanges: Array<[number, number]> = []
  if (finalLen > 0) { if (bestEnd > bestStart) bestRanges.push(bestRange); if (bestAltEnd > bestAltStart) bestRanges.push([bestAltStart, bestAltEnd]) }
  const lbl = bestCp ? (bestCp.raw.customLabel?.trim() ? `${bestCp.raw.customLabel.trim()} (${bestCp.raw.label})` : bestCp.raw.label) : undefined
  return {
    matchedPrefixLen: finalLen, targetLen: bestTarget, isNearMiss: bestTarget >= 2 && finalLen >= bestTarget - 1,
    highlightRange: bestRange, highlightRanges: bestRanges,
    ...(bestCp ? { matchedPatternId: bestCp.id, matchedPatternLabel: lbl, matchedPatternIndex: bestIdx } : {}),
  }
}

// Case 1: 500-pattern limit constants & schema bounds
{
  assert.equal(MAX_VANITY_PATTERNS, 500)
  assert.equal(MAX_PLAN_PATTERNS, 500)
  assert.equal(validateSchemasAgainstSecretDenylist().ok, true)

  const inputs500: VanityPatternInput[] = Array.from({ length: 500 }, (_, i) => ({
    id: `cap-${i}`,
    mode: i % 2 === 0 ? 'prefix' : 'suffix',
    prefix: i % 2 === 0 ? i.toString(16).padStart(4, '0') : '',
    suffix: i % 2 === 1 ? i.toString(16).padStart(4, '0') : '',
  }))
  const ok500 = compileVanityConfig({ patterns: inputs500 })
  assert.equal(ok500.valid, true)
  assert.equal(ok500.compiledPatterns.length, 500)

  const fail501 = compileVanityConfig({
    patterns: [...inputs500, { id: 'cap-500', mode: 'prefix', prefix: 'dead', suffix: '' }],
  })
  assert.equal(fail501.valid, false)
  assert.ok(fail501.error?.includes('500'))

  const urlItems = inputs500.map((p) => ({
    id: p.id, mode: p.mode ?? 'prefix', prefix: p.prefix, suffix: p.suffix,
  }))
  assert.equal(vanityUrlSchema.shape.patterns.safeParse(urlItems).success, true)
  assert.equal(vanityUrlSchema.shape.patterns.safeParse([...urlItems, urlItems[0]]).success, false)

  const rawChunks = inputs500.map((p) => (p.mode === 'prefix' ? `prefix:${p.prefix}` : `suffix:${p.suffix}`)).join('|')
  assert.equal(parseVanityPatterns(`${rawChunks}|prefix:ffff`).length, 500)
  assert.equal(serializeVanityPatterns(urlItems).split('|').length, 500)
  console.log('PASS: Case 1 — 500-pattern cap enforced across MAX_VANITY_PATTERNS, MAX_PLAN_PATTERNS, compiler, and URL schema/parser')
}

// Case 2: Indexed vs naive address matcher equivalence across 2,000 random inputs & all modes
{
  const rng = createPrng(0x5eed1234)
  const inputs: VanityPatternInput[] = []
  for (let i = 0; i < 420; i += 1) {
    const mode = i % 10 === 0 ? 'both' : i % 7 === 0 ? 'contains' : i % 2 === 0 ? 'prefix' : 'suffix'
    const len = 1 + (i % 4)
    const h = randomHex(rng, len)
    const h2 = randomHex(rng, 2)
    inputs.push({
      id: `eq-${i}`,
      mode,
      prefix: mode === 'suffix' ? '' : mode === 'prefix' && i % 8 === 0 ? randomCaseMix(rng, h) : h,
      suffix: mode === 'suffix' ? (i % 9 === 0 ? randomCaseMix(rng, h) : h) : mode === 'both' ? h2 : '',
      caseSensitive: (mode === 'prefix' || mode === 'suffix') && i % 11 === 0,
      label: i % 5 === 0 ? `Lbl-${i}` : undefined,
      sourceAddress: i % 6 === 0 ? `0x${randomHex(rng, 40)}` : undefined,
    })
  }
  inputs.push(
    { id: 'eq-dup-1', mode: 'prefix', prefix: 'aa', suffix: '' },
    { id: 'eq-dup-2', mode: 'prefix', prefix: 'aa', suffix: '' },
    { id: 'eq-rep-s', mode: 'repeat-start', prefix: '', suffix: '', length: 4, freeChars: true },
    { id: 'eq-rep-a', mode: 'repeat-anywhere', prefix: 'f', suffix: '', length: 4, freeChars: false },
    { id: 'eq-mir', mode: 'mirror', prefix: '', suffix: '', length: 3, freeChars: true },
    { id: 'eq-same', mode: 'same-ends', prefix: 'ab', suffix: '', length: 2, freeChars: false },
    { id: 'eq-cc', mode: 'char-count', prefix: '0:6', suffix: '' },
    { id: 'eq-pal', mode: 'palindrome-anywhere', prefix: '5', suffix: '', length: 5, freeChars: true, palindromeLengthMode: 'min' },
    { id: 'eq-mand', mode: 'multi-substring-and', prefix: '00+ff', suffix: '' },
    { id: 'eq-fix', mode: 'fixed-positions', prefix: '1:a,38:b', suffix: '' },
  )

  const compiled = compileVanityConfig({ patterns: inputs })
  assert.equal(compiled.valid, true)
  const rules: MatchablePattern[] = compiled.compiledPatterns
  const lookup = buildIndexedPatternLookup(rules)
  assert.ok(lookup.prefixBuckets.length <= 4, `Expected <= 4 distinct prefix lengths, got ${lookup.prefixBuckets.length}`)
  assert.ok(lookup.suffixBuckets.length <= 4, `Expected <= 4 distinct suffix lengths, got ${lookup.suffixBuckets.length}`)

  const cNaive = createPatternCounters(compiled.compiledPatterns)
  const cIndexed = createPatternCounters(compiled.compiledPatterns)
  let totalMatches = 0
  for (let i = 0; i < 2000; i += 1) {
    const body = randomHex(rng, 40)
    const full = i % 3 === 0 ? `0x${body}` : i % 3 === 1 ? `0x${randomCaseMix(rng, body)}` : body
    const readEip55 = () => getAddress(`0x${body}`).slice(2)
    const expected = matchAddressAgainstRulesNaive(full, rules, readEip55, cNaive)
    const actual = matchAddressAgainstRules(full, rules, readEip55, cIndexed)
    assert.deepEqual(actual, expected, `Address equivalence mismatch at iteration ${i}: ${full}`)
    if (actual !== null) totalMatches += 1
  }
  assert.deepEqual(cIndexed, cNaive)
  assert.ok(totalMatches > 100, `Expected substantial hit coverage in random test, got ${totalMatches}`)
  console.log(`PASS: Case 2 — Indexed matcher matches naive reference identically across 2,000 random EVM addresses (${totalMatches} hits verified)`)
}

// Case 3: Digest matcher + nibble prefix scorer equivalence across 500 random Keccak-like digests
{
  const rng = createPrng(0x99887766)
  const inputs: VanityPatternInput[] = [
    ...Array.from({ length: 120 }, (_, i) => ({
      id: `d-${i}`,
      mode: (i % 3 === 0 ? 'prefix' : i % 3 === 1 ? 'suffix' : 'both') as VanityPatternInput['mode'],
      prefix: i % 3 === 1 ? '' : randomHex(rng, 1 + (i % 4)),
      suffix: i % 3 === 0 ? '' : randomHex(rng, 1 + (i % 4)),
    })),
    { id: 'd-cnt', mode: 'contains', prefix: 'abcd', suffix: '' },
    { id: 'd-rep', mode: 'repeat-start', prefix: '', suffix: '', length: 4, freeChars: true },
    { id: 'd-mir', mode: 'mirror', prefix: 'a1', suffix: '', length: 2, freeChars: false },
  ]
  const compiled = compileVanityConfig({ patterns: inputs }).compiledPatterns
  const nibbles = compileNibblePatterns(compiled)
  const digestIdx = getCachedDigestLengthIndex(nibbles)

  for (let i = 0; i < 500; i += 1) {
    const body = randomHex(rng, 40)
    const digest = bodyToDigest(body)
    assert.equal(digestToAddressLowerBody(digest), body)

    const naiveAny = nibbles.some((cp) => checkDigestSinglePattern(digest, cp))
    const indexedAny = checkDigestIndexed(digest, digestIdx)
    assert.equal(indexedAny, naiveAny, `Digest index mismatch at iteration ${i}`)

    const expectedScore = naiveScoreDigest(digest, nibbles)
    const actualScore = scoreDigestNibblePrefix(digest, nibbles)
    assert.deepEqual(actualScore, expectedScore, `Scorer index mismatch at iteration ${i}`)
  }
  console.log('PASS: Case 3 — Digest length index and indexed digest scorer match naive implementations across 500 random digests')
}

// Case 4: EVM case-insensitivity vs EIP-55 caseSensitive rules
{
  const body = 'deadbeef00112233445566778899aabbccddeeff'
  const checksummed = getAddress(`0x${body}`)
  const eipBody = checksummed.slice(2)
  const ci = compileVanityConfig({ patterns: [{ id: 'evm-ci', mode: 'prefix', prefix: 'dead', suffix: '' }] }).compiledPatterns
  assert.ok(matchAddressAgainstRules(checksummed, ci, () => eipBody) !== null)
  assert.ok(matchAddressAgainstRules(`0x${body.toUpperCase()}`, ci, () => eipBody) !== null)

  const exactPre = eipBody.slice(0, 6)
  const flippedPre = exactPre.split('').map((c) => (/[a-f]/.test(c) ? c.toUpperCase() : c.toLowerCase())).join('')
  const cs = compileVanityConfig({
    patterns: [
      { id: 'cs-hit', mode: 'prefix', prefix: exactPre, suffix: '', caseSensitive: true },
      { id: 'cs-miss', mode: 'prefix', prefix: flippedPre, suffix: '', caseSensitive: true },
    ],
  }).compiledPatterns
  const hit = matchAddressAgainstRules(checksummed, cs, () => eipBody)
  assert.deepEqual(hit?.matchedPatternIds, ['cs-hit'])
  console.log('PASS: Case 4 — EVM prefix/suffix matching remains case-insensitive by default and enforces EIP-55 when caseSensitive=true')
}

// Case 5: Base58 case-sensitivity preserved on Solana & Tron
{
  const solAddr = 'DeadBeef111111111111111111111111111111111111'
  assert.deepEqual(
    matchBase58Address({ address: solAddr, chain: 'solana', mode: 'prefix', effectivePattern: 'Dead', caseSensitive: true }),
    [0, 4]
  )
  assert.equal(
    matchBase58Address({ address: solAddr, chain: 'solana', mode: 'prefix', effectivePattern: 'dead', caseSensitive: true }),
    null
  )
  assert.deepEqual(
    matchBase58Address({ address: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', chain: 'tron', mode: 'suffix', effectivePattern: 'Wwb', caseSensitive: true }),
    [31, 34]
  )
  assert.equal(
    matchBase58Address({ address: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', chain: 'tron', mode: 'suffix', effectivePattern: 'wwb', caseSensitive: true }),
    null
  )
  console.log('PASS: Case 5 — Base58 prefix/suffix matching remains strictly case-sensitive when caseSensitive=true')
}
