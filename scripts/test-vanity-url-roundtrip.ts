// scripts/test-vanity-url-roundtrip.ts — Round-trip URL & multi-pattern (1, 10, 30 patterns with labels) verification
import assert from 'node:assert/strict'
import { parseUrlStateForPage, serializeUrlStateForPage } from '../lib/url-state/parser'
import type { VanityUrlState } from '../lib/url-state/schemas'
import { compileVanityConfig, MAX_VANITY_PATTERNS, type VanityPatternInput } from '../lib/vanity-rules'
import { createPatternCounters, matchAddressAgainstRules } from '../lib/vanity-matcher'
import { sanitizePatternListForStorage, formatVanityPatternSummary } from '../lib/vanity-presets'
import { buildVanityShareUrl, parseVanitySearchParams } from '../lib/vanity-url'

const buildPatternSet = (count: number): VanityUrlState['patterns'] => {
  const modes: Array<'prefix' | 'suffix' | 'both' | 'contains'> = ['prefix', 'suffix', 'both', 'contains']
  return Array.from({ length: count }, (_, idx) => {
    const mode = modes[idx % modes.length]
    const hexA = (0x1000 + idx + 1).toString(16).slice(0, 4)
    const hexB = (0x2000 + idx + 1).toString(16).slice(0, 4)
    const label = idx === 0 ? 'Daily spending' : idx % 3 === 0 ? `Cold Vault #${idx + 1}` : `Pattern Label ${idx + 1}`
    return {
      id: `pat-${idx}`,
      mode,
      prefix: mode === 'suffix' ? '' : hexA,
      suffix: mode === 'suffix' || mode === 'both' ? hexB : '',
      ...(idx % 2 === 1 ? { caseSensitive: true } : {}),
      label,
    }
  })
}

const runTests = (): void => {
  console.log('=== 1. MAX_VANITY_PATTERNS Cap Check ===')
  assert.ok(MAX_VANITY_PATTERNS >= 30, `MAX_VANITY_PATTERNS must be >= 30, got ${MAX_VANITY_PATTERNS}`)
  console.log(`PASS: MAX_VANITY_PATTERNS = ${MAX_VANITY_PATTERNS}`)

  console.log('\n=== 2. Single Pattern (1 Pattern Configured) Copy Link Debug & Fix Verification ===')
  const singlePatternInput: VanityUrlState['patterns'] = [
    { id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '', label: 'Daily spending' },
  ]
  const singleQuery = serializeUrlStateForPage('vanity', { patterns: singlePatternInput })
  const singleUrl = `https://ledgerly.local/vanity?${singleQuery}`
  const parsedSingle = parseUrlStateForPage('vanity', singleQuery)
  console.log('Generated URL (1 pattern):', singleUrl)
  console.log('Parsed-back pattern list (1 pattern):', JSON.stringify(parsedSingle.state.patterns))
  assert.equal(parsedSingle.state.patterns.length, 1, '1 pattern in form must round-trip to 1 pattern')
  assert.equal(parsedSingle.state.patterns[0].prefix, 'dead')
  assert.equal(parsedSingle.state.patterns[0].label, 'Daily spending')

  // Also test unlabeled 1-pattern default ("prefix:dead")
  const unlabeledSingle: VanityUrlState['patterns'] = [
    { id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' },
  ]
  const unlabeledQuery = serializeUrlStateForPage('vanity', { patterns: unlabeledSingle })
  const unlabeledUrl = `https://ledgerly.local/vanity?${unlabeledQuery}`
  const parsedUnlabeled = parseUrlStateForPage('vanity', unlabeledQuery)
  console.log('Generated URL (1 unlabeled default pattern):', unlabeledUrl)
  console.log('Parsed-back pattern list (1 unlabeled default pattern):', JSON.stringify(parsedUnlabeled.state.patterns))
  assert.equal(parsedUnlabeled.state.patterns.length, 1)

  console.log('\n=== 3. Round-Trip Tests for 1, 10, and 30 Patterns with Labels ===')
  for (const count of [1, 10, 30] as const) {
    const inputPatterns = buildPatternSet(count)
    const query = serializeUrlStateForPage('vanity', { patterns: inputPatterns })
    const url = `https://ledgerly.local/vanity?${query}`
    const parsed = parseUrlStateForPage('vanity', query)

    assert.equal(
      parsed.state.patterns.length,
      count,
      `Expected ${count} patterns after URL round-trip, got ${parsed.state.patterns.length}`
    )

    for (let i = 0; i < count; i += 1) {
      const inp = inputPatterns[i]
      const out = parsed.state.patterns[i]
      assert.equal(out.mode, inp.mode, `Pattern #${i + 1} mode mismatch`)
      assert.equal(out.prefix, inp.prefix, `Pattern #${i + 1} prefix mismatch`)
      assert.equal(out.suffix, inp.suffix, `Pattern #${i + 1} suffix mismatch`)
      assert.equal(Boolean(out.caseSensitive), Boolean(inp.caseSensitive), `Pattern #${i + 1} caseSensitive mismatch`)
      assert.equal(out.label, inp.label, `Pattern #${i + 1} label mismatch`)
    }

    // Also verify buildVanityShareUrl / parseVanitySearchParams round-trip
    const shareUrl = buildVanityShareUrl('https://ledgerly.local/vanity', {
      patterns: inputPatterns,
      workerCount: 4,
      stopMode: 'matches',
      targetMatches: 5,
      maxRunMinutes: 10,
      maxAttemptsCap: 50_000_000,
    })
    const sp = new URL(shareUrl).searchParams
    const legacyParsed = parseVanitySearchParams(sp)
    assert.equal(legacyParsed.patterns?.length, count, `vanity-url.ts round-trip count must equal ${count}`)
    assert.equal(legacyParsed.patterns?.[0].label, inputPatterns[0].label)

    console.log(
      `PASS [${count} pattern(s) with labels]: input=${inputPatterns.length} -> URL length=${url.length} chars -> output=${parsed.state.patterns.length} (first label="${parsed.state.patterns[0].label}", last label="${parsed.state.patterns[count - 1].label}")`
    )
  }

  console.log('\n=== 4. Combined Odds, Per-Pattern Tested/Hits Counters & Storage at 30 Patterns ===')
  const thirtyInputs: VanityPatternInput[] = buildPatternSet(30)
  const sanitized = sanitizePatternListForStorage(thirtyInputs)
  assert.equal(sanitized.length, 30, 'sanitizePatternListForStorage must preserve all 30 patterns')
  assert.equal(sanitized[0].label, 'Daily spending', 'sanitizePatternListForStorage must preserve pattern label')

  const validation = compileVanityConfig({ patterns: thirtyInputs })
  assert.equal(validation.valid, true, '30 patterns must compile as valid')
  assert.equal(validation.compiledPatterns.length, 30, 'compiledPatterns length must be 30')
  assert.equal(validation.compiledPatterns[0].customLabel, 'Daily spending')
  assert.ok(validation.combinedExpectedAttempts >= 1, 'combinedExpectedAttempts must be positive')

  const counters = createPatternCounters(validation.compiledPatterns)
  assert.equal(Object.keys(counters).length, 30, 'Per-pattern counters must initialize all 30 pattern IDs')

  const targetPrefix = validation.compiledPatterns[0].cleanPrefix
  const fakeAddrBody = `${targetPrefix}${'f'.repeat(40 - targetPrefix.length)}`
  const matchRes = matchAddressAgainstRules(fakeAddrBody, validation.compiledPatterns, () => fakeAddrBody, counters)
  assert.ok(matchRes, 'Expected candidate matching pattern #1 to produce a hit')
  assert.equal(matchRes.customLabel, 'Daily spending', 'Match result must carry customLabel "Daily spending"')
  assert.equal(counters['pat-0'].tested, 1)
  assert.equal(counters['pat-0'].hits, 1)
  assert.equal(counters['pat-29'].tested, 1)

  const summary = formatVanityPatternSummary(thirtyInputs.slice(0, 2))
  assert.ok(summary.includes('Daily spending'), 'Pattern summary must include custom label')
  console.log(`PASS [30-pattern compilation & counters]: combinedExpectedAttempts=1 in ${validation.combinedExpectedAttempts.toLocaleString()}, pat-0 tested=${counters['pat-0'].tested}, hits=${counters['pat-0'].hits}, customLabel="${matchRes.customLabel}"`)
}

runTests()
