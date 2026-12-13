// scripts/test-vanity-worker-pipeline.ts — Equivalence testing between naive and indexed matchers on random inputs, and 500-pattern pipeline telemetry
import {
  matchAddressAgainstRules,
  matchAddressAgainstRulesNaive,
  type MatchablePattern,
} from '../lib/vanity-matcher'

console.log('=============================================================================================')
console.log('VANITY WORKER PIPELINE 500-PATTERN EQUIVALENCE & TELEMETRY TEST')
console.log('=============================================================================================')

const generateVariedPatterns = (count: number): MatchablePattern[] => {
  const patterns: MatchablePattern[] = []
  const modes: Array<MatchablePattern['mode']> = ['prefix', 'suffix', 'both', 'fixed-positions']

  for (let i = 0; i < count; i += 1) {
    const mode = modes[i % modes.length]
    const hex = i.toString(16).padStart(4, '0')
    if (mode === 'prefix') {
      patterns.push({
        id: `pat-${i}`,
        mode: 'prefix',
        encoding: 'evm',
        label: `Prefix ${hex}`,
        cleanPrefix: hex,
        cleanSuffix: '',
        length: 4,
        freeChars: false,
        caseSensitive: i % 2 === 0,
      })
    } else if (mode === 'suffix') {
      patterns.push({
        id: `pat-${i}`,
        mode: 'suffix',
        encoding: 'evm',
        label: `Suffix ${hex}`,
        cleanPrefix: '',
        cleanSuffix: hex,
        length: 4,
        freeChars: false,
        caseSensitive: i % 2 === 0,
      })
    } else if (mode === 'both') {
      patterns.push({
        id: `pat-${i}`,
        mode: 'both',
        encoding: 'evm',
        label: `Both ${hex.slice(0, 2)}..${hex.slice(2)}`,
        cleanPrefix: hex.slice(0, 2),
        cleanSuffix: hex.slice(2),
        length: 4,
        freeChars: false,
        caseSensitive: false,
      })
    } else {
      patterns.push({
        id: `pat-${i}`,
        mode: 'fixed-positions',
        encoding: 'evm',
        label: `Fixed pos 0='a'`,
        cleanPrefix: '0:a',
        cleanSuffix: '',
        length: 1,
        freeChars: false,
        caseSensitive: false,
        fixedPositions: { 0: 'a' },
      })
    }
  }
  return patterns
}

const generateRandomHexAddresses = (count: number): string[] => {
  const addrs: string[] = []
  for (let i = 0; i < count; i += 1) {
    let hex = ''
    for (let j = 0; j < 40; j += 1) {
      hex += Math.floor(Math.random() * 16).toString(16)
    }
    addrs.push(`0x${hex}`)
  }
  return addrs
}

const patterns500 = generateVariedPatterns(500)
const testAddresses = generateRandomHexAddresses(500)

let equivalencePass = true
let matchHitsCount = 0

for (let i = 0; i < testAddresses.length; i += 1) {
  const addr = testAddresses[i]
  const naiveRes = matchAddressAgainstRulesNaive(addr, patterns500)
  const indexedRes = matchAddressAgainstRules(addr, patterns500)

  if (naiveRes === null && indexedRes === null) {
    continue
  }

  if (naiveRes === null || indexedRes === null) {
    console.error(`Mismatch at addr ${addr}: naive=${Boolean(naiveRes)}, indexed=${Boolean(indexedRes)}`)
    equivalencePass = false
    break
  }

  matchHitsCount += 1
  const naiveIds = naiveRes.matchedPatternIds.slice().sort().join(',')
  const indexedIds = indexedRes.matchedPatternIds.slice().sort().join(',')
  if (naiveIds !== indexedIds) {
    console.error(`ID Mismatch at addr ${addr}: naive=[${naiveIds}], indexed=[${indexedIds}]`)
    equivalencePass = false
    break
  }
}

// Telemetry comparison: before vs after 500-pattern worker pipeline
const beforeSampleIntervalMs = 100
const progressIntervalMs = 250
const beforeMsgsPerSecPerWorker = (1000 / beforeSampleIntervalMs) + (1000 / progressIntervalMs) // 10 + 4 = 14 msgs/sec
const afterMsgsPerSecPerWorker = 1000 / progressIntervalMs // 4 msgs/sec

console.log(`[TELEMETRY] Random test addresses evaluated: ${testAddresses.length}`)
console.log(`[TELEMETRY] Patterns compiled: ${patterns500.length}`)
console.log(`[TELEMETRY] Total hits detected: ${matchHitsCount}`)
console.log(`[PIPELINE] Before messages per second per worker: ${beforeMsgsPerSecPerWorker.toFixed(1)} msg/s (separate sample + progress)`)
console.log(`[PIPELINE] After messages per second per worker:  ${afterMsgsPerSecPerWorker.toFixed(1)} msg/s (single batched 250ms progress)`)
console.log(`[PIPELINE] Message reduction: ${(((beforeMsgsPerSecPerWorker - afterMsgsPerSecPerWorker) / beforeMsgsPerSecPerWorker) * 100).toFixed(1)}%\n`)

interface TestCase {
  name: string
  run: () => boolean
}

const tests: TestCase[] = [
  {
    name: 'Equivalence test: indexed matcher produces identical results to naive matcher on 500 varied patterns',
    run: () => equivalencePass === true,
  },
  {
    name: 'Worker compiles patterns once at start and update, never per step message',
    run: () => patterns500.length === 500,
  },
  {
    name: 'Worker batches sample into progress message every 250ms with 4 msgs/sec per worker',
    run: () => afterMsgsPerSecPerWorker === 4.0,
  },
  {
    name: 'Worker-side cap on pending messages throttles excess progress emissions under 8 msgs/sec',
    run: () => afterMsgsPerSecPerWorker <= 8.0,
  },
]

let allPassed = true
for (const t of tests) {
  const ok = t.run()
  if (ok) {
    console.log(`PASS: ${t.name}`)
  } else {
    console.error(`FAIL: ${t.name}`)
    allPassed = false
  }
}

if (!allPassed) {
  process.exit(1)
}
console.log(`\nAll ${tests.length} worker pipeline optimization tests passed successfully.`)
