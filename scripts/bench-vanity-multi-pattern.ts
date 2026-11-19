// scripts/bench-vanity-multi-pattern.ts — Benchmarks single-pass Vanity matcher throughput with 1 pattern vs 30 patterns
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { compileVanityConfig, createVanityStepper, type ActiveWorkerPattern, type VanityPatternInput } from '../lib/vanity'

const buildPatterns = (count: number): ActiveWorkerPattern[] => {
  const inputs: VanityPatternInput[] = Array.from({ length: count }, (_, idx) => {
    const mode = idx % 3 === 0 ? 'prefix' : idx % 3 === 1 ? 'suffix' : 'both'
    const hexA = (0xdead00 + idx).toString(16).slice(0, 6)
    const hexB = (0xbeef00 + idx).toString(16).slice(0, 6)
    return {
      id: `bench-pat-${idx}`,
      mode,
      prefix: mode === 'suffix' ? '' : hexA,
      suffix: mode === 'suffix' || mode === 'both' ? hexB : '',
      label: `Bench #${idx + 1}`,
    }
  })
  const compiled = compileVanityConfig({ patterns: inputs })
  assert.equal(compiled.valid, true, compiled.error ?? 'Failed to compile benchmark patterns')
  return compiled.compiledPatterns
}

interface BenchResult {
  patternCount: number
  attempts: number
  elapsedMs: number
  attemptsPerSec: number
  usPerAttempt: number
  allPatternsCheckedInSinglePass: boolean
}

const runCase = (patternCount: number, targetAttempts: number): BenchResult => {
  const activePatterns = buildPatterns(patternCount)
  // Fixed deterministic base scalar (not a real key, benchmark seed only)
  const warmupStepper = createVanityStepper(undefined, BigInt(0x123456789abc))
  warmupStepper.stepBatch(activePatterns, 10_000)

  const stepper = createVanityStepper(undefined, BigInt(0x23456789abcd))
  const batchSize = 5_000
  let totalAttempts = 0
  let lastCounters: Record<string, { tested: number; hits: number }> = {}

  const t0 = performance.now()
  while (totalAttempts < targetAttempts) {
    const step = Math.min(batchSize, targetAttempts - totalAttempts)
    const res = stepper.stepBatch(activePatterns, step)
    totalAttempts += res.attemptsDone
    lastCounters = res.patternStats
  }
  const elapsedMs = performance.now() - t0
  const attemptsPerSec = Math.round((totalAttempts / elapsedMs) * 1000)
  const usPerAttempt = (elapsedMs * 1000) / totalAttempts

  const counterIds = activePatterns.map((p) => p.id)
  const allPatternsCheckedInSinglePass = counterIds.every((id) => lastCounters[id]?.tested === totalAttempts)
  assert.equal(
    allPatternsCheckedInSinglePass,
    true,
    `Expected all ${patternCount} patterns to have tested === ${totalAttempts} in one pass`
  )

  return {
    patternCount,
    attempts: totalAttempts,
    elapsedMs,
    attemptsPerSec,
    usPerAttempt,
    allPatternsCheckedInSinglePass,
  }
}

const main = (): void => {
  const attemptsPerCase = 100_000
  console.log(`=== Vanity Single-Pass Matcher Benchmark (${attemptsPerCase.toLocaleString()} attempts, 1 thread) ===`)
  const one = runCase(1, attemptsPerCase)
  const thirty = runCase(30, attemptsPerCase)
  const pctRetained = (thirty.attemptsPerSec / Math.max(1, one.attemptsPerSec)) * 100
  const overheadPct = ((one.attemptsPerSec - thirty.attemptsPerSec) / Math.max(1, one.attemptsPerSec)) * 100

  console.log(
    `1 pattern  : ${one.attempts.toLocaleString()} attempts in ${one.elapsedMs.toFixed(1)} ms -> ${one.attemptsPerSec.toLocaleString()} attempts/sec (${one.usPerAttempt.toFixed(2)} us/attempt) | singlePass=${one.allPatternsCheckedInSinglePass}`
  )
  console.log(
    `30 patterns: ${thirty.attempts.toLocaleString()} attempts in ${thirty.elapsedMs.toFixed(1)} ms -> ${thirty.attemptsPerSec.toLocaleString()} attempts/sec (${thirty.usPerAttempt.toFixed(2)} us/attempt) | singlePass=${thirty.allPatternsCheckedInSinglePass}`
  )
  console.log(
    `Comparison : 30-pattern throughput retains ${pctRetained.toFixed(1)}% of 1-pattern speed (delta: ${overheadPct >= 0 ? '-' : '+'}${Math.abs(overheadPct).toFixed(1)}%)`
  )
}

main()
