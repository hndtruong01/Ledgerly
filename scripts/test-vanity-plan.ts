// scripts/test-vanity-plan.ts — Unit tests for lib/vanity-plan/buildPlan and matcher speed benchmark at 1, 10, and 30 patterns
import { compileVanityConfig } from '../lib/vanity-compile'
import { matchAddressAgainstRules } from '../lib/vanity-matcher'
import {
  ALL_VANITY_PLAN_KINDS,
  buildPlan,
  MAX_PLAN_PATTERNS,
  mergePlanPatternsIntoRows,
  type TypesPerAddressMap,
} from '../lib/vanity-plan'

const assert = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`FAIL: ${message}`)
  }
}

const SAMPLE_WALLETS: readonly string[] = [
  '0xdeadbeefcafebabe111122223333444455556666',
  '0x1234567890abcdef1234567890abcdef12345678',
  '0xaaaa0000bbbb1111cccc2222dddd3333eeee4444',
  '0x7777777788888888999999990000000011111111',
  '0xcafebabe000011112222333344445555deadbeef',
  '0xf00dbabe123456789abcdef0123456789abcdef0',
  '0x0000111122223333444455556666777788889999',
  '0xabcdabcdabcdabcd1234123412341234abcdabcd',
  '0x9999888877776666555544443333222211110000',
  '0x13579bdf2468ace013579bdf2468ace013579bdf',
]

const runUnitTests = (): void => {
  // 1. All 6 kinds generated for a single wallet
  const addr0 = SAMPLE_WALLETS[0] ?? '0xdeadbeefcafebabe111122223333444455556666'
  const singleMap: TypesPerAddressMap = {
    [addr0]: {
      enabledKinds: [...ALL_VANITY_PLAN_KINDS],
      prefixLen: 4,
      suffixLen: 4,
      bothPrefixLen: 2,
      bothSuffixLen: 2,
      fixedCount: 4,
      fixedStrategy: 'smart',
      containsLen: 4,
      containsOffset: 8,
    },
  }
  const singlePlan = buildPlan([addr0], singleMap, { speed: 100_000 })
  assert(singlePlan.patterns.length >= 6, `Expected at least 6 patterns across all kinds, got ${singlePlan.patterns.length}`)
  const kindsProduced = new Set(singlePlan.patterns.map((p) => p.patternKind))
  for (const k of ALL_VANITY_PLAN_KINDS) {
    assert(kindsProduced.has(k), `Missing pattern kind ${k}`)
  }
  for (const pat of singlePlan.patterns) {
    assert(pat.sourceAddress === addr0.toLowerCase(), `Pattern sourceAddress mismatch: ${pat.sourceAddress}`)
    assert(Boolean(pat.label && pat.label.includes(pat.patternKind)), `Pattern label missing kind: ${pat.label}`)
    assert(Boolean(pat.label && pat.label.includes(pat.sourceShort)), `Pattern label missing short address: ${pat.label}`)
    assert(Boolean(pat.batchTag && pat.batchTag.startsWith('plan-')), `Pattern batchTag invalid: ${pat.batchTag}`)
    assert(!pat.feasibility.blocked, 'Active pattern must remain non-blocking')
  }

  // 2. Deduplication of identical patterns across addresses
  const dupAddrA = '0xdead000011112222333344445555666677778888'
  const dupAddrB = '0xdead999988887777666655554444333322221111'
  const dupPlan = buildPlan(
    [dupAddrA, dupAddrB],
    {
      [dupAddrA]: { enabledKinds: ['prefix'], prefixLen: 4 },
      [dupAddrB]: { enabledKinds: ['prefix'], prefixLen: 4 },
    },
    { speed: 100_000 }
  )
  assert(dupPlan.rawCandidateCount === 2, `Expected 2 raw candidates, got ${dupPlan.rawCandidateCount}`)
  assert(dupPlan.dedupedCount === 1, `Expected 1 deduped pattern for identical 0xdead prefix, got ${dupPlan.dedupedCount}`)

  // 3. >9-position feasibility is non-blocking warning (red band, included in plan)
  const over9Plan = buildPlan(
    [addr0],
    {
      [addr0]: { enabledKinds: ['prefix', 'suffix'], prefixLen: 10, suffixLen: 3 },
    },
    { speed: 100_000 }
  )
  const chipFeas = over9Plan.chipFeasibilityByAddress[addr0.toLowerCase()]
  assert(Boolean(chipFeas && !chipFeas.prefix.blocked && chipFeas.prefix.band === 'red'), '10-char prefix chip must be red and non-blocking')
  assert(over9Plan.patterns.length === 2, `Over-9 prefix must remain included with warning, got ${over9Plan.patterns.length}`)

  // 4. 500-pattern cap keeping easiest first + combined estimate (~1 / sum of probabilities)
  const manyWallets: string[] = [
    ...SAMPLE_WALLETS,
    ...Array.from({ length: 140 }, (_, i) => {
      const a = (0x2000 + i * 37).toString(16).padStart(4, '0')
      const b = (0x3000 + i * 53).toString(16).padStart(4, '0')
      const c = (0x4000 + i * 71).toString(16).padStart(4, '0')
      const d = (0x5000 + i * 97).toString(16).padStart(4, '0')
      const e = (0x6000 + i * 113).toString(16).padStart(4, '0')
      return `0x${a}${b}${c}abcdef12345678901234${e}${d}`
    }),
  ]
  const manyMap: TypesPerAddressMap = {}
  for (let i = 0; i < manyWallets.length; i += 1) {
    const w = manyWallets[i]
    if (!w) continue
    manyMap[w] = {
      enabledKinds: [...ALL_VANITY_PLAN_KINDS],
      prefixLen: 4,
      suffixLen: 4,
      bothPrefixLen: 2 + (i % 2),
      bothSuffixLen: 2,
      fixedCount: 4,
      fixedStrategy: i % 2 === 0 ? 'ends' : 'smart',
      containsLen: 4,
      containsOffset: 4 + (i % 16),
    }
  }
  const cappedPlan = buildPlan(manyWallets, manyMap, { speed: 100_000 })
  assert(cappedPlan.dedupedCount > MAX_PLAN_PATTERNS, `Expected >${MAX_PLAN_PATTERNS} deduped patterns to test cap, got ${cappedPlan.dedupedCount}`)
  assert(cappedPlan.cappedCount === MAX_PLAN_PATTERNS && cappedPlan.wasCapped, `Expected cappedCount === ${MAX_PLAN_PATTERNS}, got ${cappedPlan.cappedCount}`)
  for (let i = 1; i < cappedPlan.patterns.length; i += 1) {
    const prev = cappedPlan.patterns[i - 1]
    const curr = cappedPlan.patterns[i]
    if (prev && curr) {
      assert(prev.feasibility.tries <= curr.feasibility.tries, `Patterns not sorted easiest-first at index ${i}`)
    }
  }
  const sumProb = cappedPlan.patterns.reduce((acc, p) => acc + p.feasibility.probability, 0)
  const expectedCombined = Math.max(1, Math.round(1 / Math.min(1, sumProb)))
  assert(
    cappedPlan.combined.combinedExpectedAttempts === expectedCombined,
    `Combined estimate mismatch: got ${cappedPlan.combined.combinedExpectedAttempts}, expected ${expectedCombined}`
  )

  // 5. Appending plan patterns beyond 30 up to 500 with deduplication
  const firstThirty = cappedPlan.patterns.slice(0, 30)
  const nextTwenty = cappedPlan.patterns.slice(25, 45)
  const merged = mergePlanPatternsIntoRows({
    existingPatterns: firstThirty,
    existingGroups: [],
    incomingPatterns: nextTwenty,
    incomingGroups: [],
  })
  assert(merged.patterns.length === 45 && merged.addedCount === 15 && merged.skippedDuplicates === 5, `Expected 45 merged patterns (15 added, 5 dupes), got len=${merged.patterns.length}, added=${merged.addedCount}, dupes=${merged.skippedDuplicates}`)

  // 6. Source address, patternKind, and batchTag propagation through compileVanityConfig + matchAddressAgainstRules
  const compiled = compileVanityConfig({ patterns: singlePlan.patterns })
  assert(compiled.valid, 'Compiled plan patterns should be valid')
  const matchHit = matchAddressAgainstRules(addr0, compiled.compiledPatterns)
  assert(matchHit !== null, 'Source wallet address must match its own planned patterns')
  if (matchHit) {
    assert(matchHit.sourceAddress === addr0.toLowerCase(), `Matched sourceAddress mismatch: ${matchHit.sourceAddress}`)
    assert(Boolean(matchHit.patternKind), `Matched patternKind missing: ${matchHit.patternKind}`)
    assert(Boolean(matchHit.batchTag), `Matched batchTag missing: ${matchHit.batchTag}`)
  }

  console.log(`PASS: All lib/vanity-plan unit tests passed (6 kinds, dedupe, 9-pos block, ${MAX_PLAN_PATTERNS}-cap easiest first, append >30, combined estimate, source tagging).`)
}

const benchmarkMatcherSpeed = (): void => {
  const manyMap: TypesPerAddressMap = {}
  for (let i = 0; i < SAMPLE_WALLETS.length; i += 1) {
    const w = SAMPLE_WALLETS[i]
    if (!w) continue
    manyMap[w] = {
      enabledKinds: ['prefix', 'suffix', 'both', 'fixed-positions', 'contains'],
      prefixLen: 4,
      suffixLen: 4,
      bothPrefixLen: 2,
      bothSuffixLen: 2,
      fixedCount: 4,
      fixedStrategy: 'smart',
      containsLen: 4,
      containsOffset: 10 + i,
    }
  }
  const fullPlan = buildPlan(SAMPLE_WALLETS, manyMap, { speed: 100_000 })
  const counts: readonly number[] = [1, 10, 30]
  const sampleCandidates = Array.from({ length: 16 }, (_, idx) => {
    const hexDigit = idx.toString(16)
    return `abcdef0123456789abcdef0123456789abcdef0${hexDigit}`
  })

  console.log('\nMatcher Speed Benchmark (1, 10, and 30 patterns):')
  for (const count of counts) {
    const slice = fullPlan.patterns.slice(0, count)
    const compiled = compileVanityConfig({ patterns: slice }).compiledPatterns
    const iterations = 250_000
    const startNs = performance.now()
    let hits = 0
    for (let i = 0; i < iterations; i += 1) {
      const candidate = sampleCandidates[i & 15] ?? sampleCandidates[0] ?? ''
      const res = matchAddressAgainstRules(candidate, compiled)
      if (res) hits += 1
    }
    const elapsedSec = (performance.now() - startNs) / 1000
    const opsPerSec = Math.round(iterations / Math.max(0.0001, elapsedSec))
    console.log(`  - ${count} pattern(s): ${opsPerSec.toLocaleString()} checks/sec (${(elapsedSec * 1000).toFixed(2)} ms for ${iterations.toLocaleString()} checks, hits=${hits})`)
  }
}

runUnitTests()
benchmarkMatcherSpeed()
