// scripts/test-vanity-match.ts — Deterministic test suite for Vanity multi-pattern matcher & per-pattern counters
import { compileVanityConfig, createPatternCounters, matchAddressAgainstRules, type VanityPatternInput } from '../lib/vanity'

interface TestCase {
  name: string
  patterns: VanityPatternInput[]
  address: string
  verify: (
    result: ReturnType<typeof matchAddressAgainstRules>,
    counters: ReturnType<typeof createPatternCounters>,
  ) => { passed: boolean; detail: string }
}

const twoPatterns: VanityPatternInput[] = [
  { id: 'pat-1', mode: 'prefix', prefix: 'dead', suffix: '' },
  { id: 'pat-2', mode: 'suffix', prefix: '', suffix: 'beef' },
]

const prefixSuffixAndPattern: VanityPatternInput[] = [
  { id: 'pat-and', mode: 'both', prefix: 'cafe', suffix: 'babe' },
]

const testCases: TestCase[] = [
  {
    name: '1. Matches ONLY Pattern 1 (prefix: dead)',
    patterns: twoPatterns,
    address: '0xdead111111111111111111111111111111111111',
    verify: (res, counters) => {
      const p1 = counters['pat-1']
      const p2 = counters['pat-2']
      const passed =
        res !== null &&
        res.matchedPatternIds.length === 1 &&
        res.matchedPatternIds[0] === 'pat-1' &&
        res.label === 'Prefix 0xdead' &&
        p1?.tested === 1 &&
        p1?.hits === 1 &&
        p2?.tested === 1 &&
        p2?.hits === 0
      return {
        passed,
        detail: `matched=${JSON.stringify(res?.matchedPatternIds ?? [])}, label="${res?.label ?? 'null'}", counters=${JSON.stringify(counters)}`,
      }
    },
  },
  {
    name: '2. Matches ONLY Pattern 2 (suffix: beef)',
    patterns: twoPatterns,
    address: '0x111111111111111111111111111111111111beef',
    verify: (res, counters) => {
      const p1 = counters['pat-1']
      const p2 = counters['pat-2']
      const passed =
        res !== null &&
        res.matchedPatternIds.length === 1 &&
        res.matchedPatternIds[0] === 'pat-2' &&
        res.label === 'Suffix …beef' &&
        p1?.tested === 1 &&
        p1?.hits === 0 &&
        p2?.tested === 1 &&
        p2?.hits === 1
      return {
        passed,
        detail: `matched=${JSON.stringify(res?.matchedPatternIds ?? [])}, label="${res?.label ?? 'null'}", counters=${JSON.stringify(counters)}`,
      }
    },
  },
  {
    name: '3. Matches BOTH Pattern 1 and Pattern 2 (single result listing all matched patterns)',
    patterns: twoPatterns,
    address: '0xdead11111111111111111111111111111111beef',
    verify: (res, counters) => {
      const p1 = counters['pat-1']
      const p2 = counters['pat-2']
      const passed =
        res !== null &&
        res.matchedPatternIds.length === 2 &&
        res.matchedPatternIds[0] === 'pat-1' &&
        res.matchedPatternIds[1] === 'pat-2' &&
        res.label === 'Prefix 0xdead + Suffix …beef' &&
        res.highlightRanges.length === 2 &&
        p1?.tested === 1 &&
        p1?.hits === 1 &&
        p2?.tested === 1 &&
        p2?.hits === 1
      return {
        passed,
        detail: `matched=${JSON.stringify(res?.matchedPatternIds ?? [])}, label="${res?.label ?? 'null'}", ranges=${JSON.stringify(res?.highlightRanges ?? [])}, counters=${JSON.stringify(counters)}`,
      }
    },
  },
  {
    name: '4. Matches NEITHER Pattern 1 nor Pattern 2',
    patterns: twoPatterns,
    address: '0x1234567890abcdef1234567890abcdef12345678',
    verify: (res, counters) => {
      const p1 = counters['pat-1']
      const p2 = counters['pat-2']
      const passed =
        res === null &&
        p1?.tested === 1 &&
        p1?.hits === 0 &&
        p2?.tested === 1 &&
        p2?.hits === 0
      return {
        passed,
        detail: `matched=${res === null ? 'null' : JSON.stringify(res)}, counters=${JSON.stringify(counters)}`,
      }
    },
  },
  {
    name: '5. Prefix+Suffix AND case (prefix: cafe AND suffix: babe)',
    patterns: prefixSuffixAndPattern,
    address: '0xcafe11111111111111111111111111111111babe',
    verify: (resBoth, counters) => {
      const compiled = compileVanityConfig({ patterns: prefixSuffixAndPattern }).compiledPatterns
      const resPrefixOnly = matchAddressAgainstRules(
        '0xcafe111111111111111111111111111111110000',
        compiled,
        undefined,
        counters,
      )
      const resSuffixOnly = matchAddressAgainstRules(
        '0x000011111111111111111111111111111111babe',
        compiled,
        undefined,
        counters,
      )
      const pAnd = counters['pat-and']
      const passed =
        resBoth !== null &&
        resBoth.matchedPatternIds[0] === 'pat-and' &&
        resBoth.label === 'Both 0xcafe…babe' &&
        resBoth.highlightRanges.length === 2 &&
        resPrefixOnly === null &&
        resSuffixOnly === null &&
        pAnd?.tested === 3 &&
        pAnd?.hits === 1
      return {
        passed,
        detail: `bothMatch="${resBoth?.label ?? 'null'}", prefixOnly=${resPrefixOnly === null ? 'null' : 'HIT'}, suffixOnly=${resSuffixOnly === null ? 'null' : 'HIT'}, counters=${JSON.stringify(counters)}`,
      }
    },
  },
]

let allPassed = true
for (const tc of testCases) {
  const compiled = compileVanityConfig({ patterns: tc.patterns })
  if (!compiled.valid) {
    console.log(`FAIL | ${tc.name} — Config compile error: ${compiled.error}`)
    allPassed = false
    continue
  }
  const counters = createPatternCounters(compiled.compiledPatterns)
  const result = matchAddressAgainstRules(tc.address, compiled.compiledPatterns, undefined, counters)
  const outcome = tc.verify(result, counters)
  console.log(`${outcome.passed ? 'PASS' : 'FAIL'} | ${tc.name} | ${outcome.detail}`)
  if (!outcome.passed) allPassed = false
}

if (!allPassed) {
  process.exit(1)
}
