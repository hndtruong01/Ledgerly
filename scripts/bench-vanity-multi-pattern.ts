// scripts/bench-vanity-multi-pattern.ts — Benchmarks non-matching Vanity matcher throughput at 1, 30, 100, and 500 patterns
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { compileVanityConfig, createVanityStepper, matchAddressAgainstRules, type ActiveWorkerPattern, type VanityPatternInput } from '../lib/vanity'

const buildNonMatchingPatterns = (count: number): ActiveWorkerPattern[] => {
  const inputs: VanityPatternInput[] = Array.from({ length: count }, (_, idx) => {
    const mode = idx % 2 === 0 ? 'prefix' : 'suffix'
    const hex = (0xf0000000 + idx * 7919).toString(16).padStart(8, '0').slice(0, 8)
    return {
      id: `bench-pat-${idx}`,
      mode,
      prefix: mode === 'prefix' ? hex : '',
      suffix: mode === 'suffix' ? hex : '',
      label: `Bench #${idx + 1}`,
    }
  })
  const compiled = compileVanityConfig({ patterns: inputs })
  assert.equal(compiled.valid, true, compiled.error ?? 'Failed to compile benchmark patterns')
  return compiled.compiledPatterns
}

const runStringBench = (patternCount: number, iterations: number) => {
  const active = buildNonMatchingPatterns(patternCount)
  const candidates = Array.from({ length: 16 }, (_, i) => `0123456789abcdef0123456789abcdef0123456${i.toString(16)}`)
  for (let i = 0; i < 10_000; i += 1) matchAddressAgainstRules(candidates[i & 15], active)

  const t0 = performance.now()
  let hits = 0
  for (let i = 0; i < iterations; i += 1) {
    if (matchAddressAgainstRules(candidates[i & 15], active) !== null) hits += 1
  }
  const elapsedMs = performance.now() - t0
  assert.equal(hits, 0, `Expected 0 hits in non-matching string benchmark (${patternCount})`)
  return {
    patternCount,
    elapsedMs,
    opsPerSec: Math.round((iterations / Math.max(0.01, elapsedMs)) * 1000),
    nsPerCheck: (elapsedMs * 1_000_000) / iterations,
  }
}

const runStepperBench = (patternCount: number, targetAttempts: number) => {
  const active = buildNonMatchingPatterns(patternCount)
  const warmup = createVanityStepper(undefined, BigInt(0x123456789abc))
  warmup.stepBatch(active, 5_000)

  const stepper = createVanityStepper(undefined, BigInt(0x23456789abcd))
  let totalAttempts = 0
  let totalMatches = 0
  let lastCounters: Record<string, { tested: number; hits: number }> = {}

  const t0 = performance.now()
  while (totalAttempts < targetAttempts) {
    const step = Math.min(2_048, targetAttempts - totalAttempts)
    const res = stepper.stepBatch(active, step)
    totalAttempts += res.attemptsDone
    totalMatches += res.matches.length
    lastCounters = res.patternStats
  }
  const elapsedMs = performance.now() - t0
  assert.equal(totalMatches, 0, `Expected 0 hits in non-matching stepper benchmark (${patternCount})`)
  assert.equal(
    active.every((p) => lastCounters[p.id]?.tested === totalAttempts),
    true,
    `Expected all ${patternCount} patterns tested === ${totalAttempts}`
  )
  return {
    patternCount,
    attempts: totalAttempts,
    elapsedMs,
    attemptsPerSec: Math.round((totalAttempts / Math.max(0.01, elapsedMs)) * 1000),
    usPerAttempt: (elapsedMs * 1000) / totalAttempts,
  }
}

const main = (): void => {
  const counts = [1, 30, 100, 500] as const
  const stringIterations = 500_000
  const stepperAttempts = 100_000

  console.log(`=== Indexed Address Matcher Benchmark (${stringIterations.toLocaleString()} non-matching checks) ===`)
  for (const c of counts) {
    const r = runStringBench(c, stringIterations)
    console.log(
      `  patterns=${String(r.patternCount).padStart(3)} : ${r.opsPerSec.toLocaleString().padStart(10)} checks/sec | ${r.elapsedMs.toFixed(1).padStart(6)} ms | ${r.nsPerCheck.toFixed(1)} ns/check`
    )
  }

  console.log(`\n=== Single-Pass Vanity Stepper Benchmark (${stepperAttempts.toLocaleString()} non-matching attempts, 1 thread) ===`)
  const results = counts.map((c) => runStepperBench(c, stepperAttempts))
  const baseline = results[0]
  for (const r of results) {
    const pct = (r.attemptsPerSec / Math.max(1, baseline.attemptsPerSec)) * 100
    console.log(
      `  patterns=${String(r.patternCount).padStart(3)} : ${r.attemptsPerSec.toLocaleString().padStart(10)} attempts/sec | ${r.elapsedMs.toFixed(1).padStart(6)} ms | ${r.usPerAttempt.toFixed(2)} us/attempt (${pct.toFixed(1)}% vs 1-pat)`
    )
  }
}

main()
