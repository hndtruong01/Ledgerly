// lib/vanity-perf-probe.ts — Performance probe helpers: longtask observer, heap detection, render/worker counters, and matcher benchmark
import type { MatchablePattern } from '@/lib/vanity-indexed-matcher'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'

export interface VanityPerfProbeStats {
  longTasksPerMinute: number
  worstLongTaskDurationMs: number
  messagesPerSecond: number
  rendersPerSecond: number
  patternListRendersPerSecond: number
  liveLogRendersPerSecond: number
  checksPerSecondPerWorker: number
  totalChecksPerSecond: number
  workerCount: number
  heapUsedMb: number | null
  heapLimitMb: number | null
  sampleWindowSeconds: number
  measuredAt: string
}

export interface MatcherBenchmarkResult {
  patternCount: number
  addressCount: number
  totalTimeMs: number
  usPerAddress: number
  addressesPerSecond: number
}

const isPerfRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export const readHeapMemoryStats = (): { usedMb: number | null; limitMb: number | null } => {
  if (typeof window === 'undefined' || typeof performance === 'undefined') {
    return { usedMb: null, limitMb: null }
  }
  const perfObj: unknown = performance
  if (!isPerfRecord(perfObj) || !isPerfRecord(perfObj.memory)) {
    return { usedMb: null, limitMb: null }
  }
  const usedRaw = perfObj.memory.usedJSHeapSize
  if (typeof usedRaw !== 'number') {
    return { usedMb: null, limitMb: null }
  }
  const limitRaw = perfObj.memory.jsHeapSizeLimit
  const usedMb = Number((usedRaw / (1024 * 1024)).toFixed(1))
  const limitMb = typeof limitRaw === 'number'
    ? Number((limitRaw / (1024 * 1024)).toFixed(1))
    : null
  return { usedMb, limitMb }
}

export const startLongTaskObserver = (
  onTask: (durationMs: number) => void
): (() => void) => {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return () => {}
  }
  try {
    const supportedTypes = PerformanceObserver.supportedEntryTypes || []
    if (!supportedTypes.includes('longtask')) {
      return () => {}
    }
    const observer = new PerformanceObserver((entryList) => {
      for (const entry of entryList.getEntries()) {
        onTask(entry.duration)
      }
    })
    observer.observe({ type: 'longtask', buffered: true })
    return () => observer.disconnect()
  } catch {
    return () => {}
  }
}

export const formatPerfProbeReport = (s: VanityPerfProbeStats): string => {
  const heapText = s.heapUsedMb !== null
    ? `${s.heapUsedMb} MB${s.heapLimitMb ? ` / ${s.heapLimitMb} MB` : ''}`
    : 'N/A'

  return [
    '=== Ledgerly Vanity Performance Probe Report ===',
    `Timestamp: ${s.measuredAt}`,
    `Active Workers: ${s.workerCount}`,
    `Checks/sec per worker: ${Math.round(s.checksPerSecondPerWorker).toLocaleString()}`,
    `Total Checks/sec: ${Math.round(s.totalChecksPerSecond).toLocaleString()}`,
    `Worker Messages/sec: ${s.messagesPerSecond.toFixed(1)}`,
    `Long Tasks/min: ${s.longTasksPerMinute.toFixed(1)} (Worst: ${s.worstLongTaskDurationMs.toFixed(1)} ms)`,
    `Renders/sec: ${s.rendersPerSecond.toFixed(1)} (PatternList: ${s.patternListRendersPerSecond.toFixed(1)}, LiveLog: ${s.liveLogRendersPerSecond.toFixed(1)})`,
    `Heap Memory: ${heapText}`,
    '================================================',
  ].join('\n')
}

export const benchmarkMatcherCost = (
  patterns: readonly MatchablePattern[],
  addresses: readonly string[],
  iterations: number = 10
): MatcherBenchmarkResult => {
  const totalCalls = addresses.length * iterations
  const patternsCopy = Array.from(patterns)
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now()

  for (let it = 0; it < iterations; it += 1) {
    for (let i = 0; i < addresses.length; i += 1) {
      matchAddressAgainstRules(addresses[i], patternsCopy)
    }
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const totalTimeMs = Math.max(0.001, end - start)
  const usPerAddress = (totalTimeMs * 1000) / totalCalls
  const addressesPerSecond = Math.round((totalCalls / totalTimeMs) * 1000)

  return {
    patternCount: patterns.length,
    addressCount: addresses.length,
    totalTimeMs,
    usPerAddress: Number(usPerAddress.toFixed(3)),
    addressesPerSecond,
  }
}
