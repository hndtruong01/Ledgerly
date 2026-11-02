import { addPatternToVanityList, compileVanityConfig, createPatternCounters, matchAddressAgainstRules, type VanityPatternInput } from '../lib/vanity'
import { parseUrlStateForPage } from '../lib/url-state/parser'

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

// 6. Quick Patterns / Word-to-Hex addPatternToVanityList sync & odds test
{
  const initialPatterns: VanityPatternInput[] = [
    { id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' },
  ]
  const quickPatternEntry: VanityPatternInput = {
    id: 'pat-quick-cafe',
    mode: 'prefix',
    prefix: 'cafe',
    suffix: '',
    label: 'HexWord cafe',
  }
  const afterAdd = addPatternToVanityList(initialPatterns, quickPatternEntry)
  const afterDuplicateAdd = addPatternToVanityList(afterAdd, quickPatternEntry)
  const compiled = compileVanityConfig({ patterns: afterAdd })
  const expectedCombinedOdds = 32768 // Two 4-hex prefix patterns: 1 / (2 / 65536) = 32768

  const passed =
    afterAdd.length === 2 &&
    afterAdd[0]?.prefix === 'dead' &&
    afterAdd[1]?.prefix === 'cafe' &&
    afterAdd[1]?.label === 'HexWord cafe' &&
    afterDuplicateAdd.length === 2 &&
    compiled.valid &&
    compiled.compiledPatterns.length === 2 &&
    compiled.compiledPatterns[1]?.oddsOneIn === 65536 &&
    Math.round(compiled.combinedExpectedAttempts) === expectedCombinedOdds

  console.log(
    `${passed ? 'PASS' : 'FAIL'} | 6. Quick Patterns addPatternToVanityList sync & odds | count=${afterAdd.length}, dedupCount=${afterDuplicateAdd.length}, singleOdds=1 in ${compiled.compiledPatterns[1]?.oddsOneIn}, combinedOdds=1 in ${Math.round(compiled.combinedExpectedAttempts)}`
  )
  if (!passed) allPassed = false
}

// 7. Loaded from link unrecognized parameter name and value test
{
  const parsed = parseUrlStateForPage('vanity', '?p=prefix:dead&customParam=xyz987')
  const hasSpecificKeyValue = parsed.ignoredParts.includes('customParam=xyz987') && !parsed.ignoredParts.some((p) => p.includes('unknown key'))
  console.log(
    `${hasSpecificKeyValue ? 'PASS' : 'FAIL'} | 7. Loaded from link shows unrecognized parameter key=value | ignoredParts=${JSON.stringify(parsed.ignoredParts)}`
  )
  if (!hasSpecificKeyValue) allPassed = false
}

if (!allPassed) {
  process.exit(1)
}
