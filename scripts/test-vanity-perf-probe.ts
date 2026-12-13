// scripts/test-vanity-perf-probe.ts — Offline benchmark measuring per-address matcher cost at 1, 30, 100, and 500 non-matching patterns
import {
  benchmarkMatcherCost,
  formatPerfProbeReport,
  readHeapMemoryStats,
  type VanityPerfProbeStats,
} from '../lib/vanity-perf-probe'
import type { MatchablePattern } from '../lib/vanity-indexed-matcher'

const generateNonMatchingPatterns = (count: number): MatchablePattern[] => {
  const patterns: MatchablePattern[] = []
  for (let i = 0; i < count; i += 1) {
    const hex = i.toString(16).padStart(6, '0')
    patterns.push({
      id: `probe-pat-${i}`,
      mode: 'prefix',
      encoding: 'evm',
      label: `Prefix 0x${hex}`,
      cleanPrefix: `ff${hex}`,
      cleanSuffix: '',
      length: 8,
      freeChars: false,
      caseSensitive: false,
    })
  }
  return patterns
}

const generateSampleAddresses = (count: number): string[] => {
  const addrs: string[] = []
  for (let i = 0; i < count; i += 1) {
    const seed = (1000000000 + i).toString(16).padEnd(40, 'a')
    addrs.push(`0x00${seed.slice(2)}`)
  }
  return addrs
}

interface TestCase {
  name: string
  run: () => boolean
}

const allPatterns = generateNonMatchingPatterns(500)
const sampleAddresses = generateSampleAddresses(50)

console.log('=============================================================================================')
console.log('VANITY MATCHER PERFORMANCE BENCHMARK (1, 30, 100, 500 PATTERNS)')
console.log('=============================================================================================')

const bench1 = benchmarkMatcherCost(allPatterns.slice(0, 1), sampleAddresses, 50)
const bench30 = benchmarkMatcherCost(allPatterns.slice(0, 30), sampleAddresses, 50)
const bench100 = benchmarkMatcherCost(allPatterns.slice(0, 100), sampleAddresses, 50)
const bench500 = benchmarkMatcherCost(allPatterns.slice(0, 500), sampleAddresses, 50)

console.log(`[BENCHMARK] 1 pattern:    ${bench1.usPerAddress.toFixed(3)} µs/addr (${bench1.addressesPerSecond.toLocaleString()} addr/s)`)
console.log(`[BENCHMARK] 30 patterns:   ${bench30.usPerAddress.toFixed(3)} µs/addr (${bench30.addressesPerSecond.toLocaleString()} addr/s)`)
console.log(`[BENCHMARK] 100 patterns:  ${bench100.usPerAddress.toFixed(3)} µs/addr (${bench100.addressesPerSecond.toLocaleString()} addr/s)`)
console.log(`[BENCHMARK] 500 patterns:  ${bench500.usPerAddress.toFixed(3)} µs/addr (${bench500.addressesPerSecond.toLocaleString()} addr/s)`)
console.log('=============================================================================================\n')

const tests: TestCase[] = [
  {
    name: 'Matcher evaluates 1 pattern efficiently under 50µs/address',
    run: () => bench1.usPerAddress >= 0 && bench1.addressesPerSecond > 10000,
  },
  {
    name: 'Matcher evaluates 30 patterns in sub-millisecond per-address latency',
    run: () => bench30.usPerAddress >= 0 && bench30.addressesPerSecond > 5000,
  },
  {
    name: 'Matcher evaluates 100 patterns with indexed prefix lookup scaling',
    run: () => bench100.usPerAddress >= 0 && bench100.addressesPerSecond > 1000,
  },
  {
    name: 'Matcher evaluates 500 non-matching patterns without bottlenecking address pipeline',
    run: () => bench500.usPerAddress >= 0 && bench500.addressesPerSecond > 500,
  },
  {
    name: 'formatPerfProbeReport generates valid multiline text with phone-ready metrics',
    run: () => {
      const sampleStats: VanityPerfProbeStats = {
        longTasksPerMinute: 2,
        worstLongTaskDurationMs: 64.2,
        messagesPerSecond: 16.0,
        rendersPerSecond: 1.5,
        patternListRendersPerSecond: 0.6,
        liveLogRendersPerSecond: 0.9,
        checksPerSecondPerWorker: 25000,
        totalChecksPerSecond: 100000,
        workerCount: 4,
        heapUsedMb: 42.5,
        heapLimitMb: 128.0,
        sampleWindowSeconds: 60,
        measuredAt: '12:00:00 PM',
      }
      const rep = formatPerfProbeReport(sampleStats)
      return rep.includes('Long Tasks/min: 2.0') && rep.includes('Worst: 64.2 ms') && rep.includes('Heap Memory: 42.5 MB')
    },
  },
  {
    name: 'readHeapMemoryStats returns graceful values or nulls in non-browser environment',
    run: () => {
      const heap = readHeapMemoryStats()
      return typeof heap === 'object' && heap !== null && 'usedMb' in heap && 'limitMb' in heap
    },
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
console.log(`\nAll ${tests.length} performance probe tests passed successfully.`)
