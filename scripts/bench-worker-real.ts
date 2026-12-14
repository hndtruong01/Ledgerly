// scripts/bench-worker-real.ts — 10s real Bun Worker benchmark for raw-key and seed Vanity workers (1 & 500 non-matching patterns)
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { keccak_256 } from '@noble/hashes/sha3'
import {
  compileVanityConfig, createPatternCounters, matchAddressAgainstRules, scoreCandidatePrefix,
  type ActiveWorkerPattern, type VanityPatternInput,
} from '../lib/vanity'
import { checkDigestIndexed, compileNibblePatterns, getCachedDigestLengthIndex, scoreDigestNibblePrefix } from '../lib/vanity-byte-matcher'

const BENCH_DURATION_MS = 10_000
const WARMUP_TIMEOUT_MS = 5_000

interface WorkerRunResult {
  attempts: number; elapsedMs: number; wallMs: number
  progressMsgs: number; sampleMsgs: number; foundMsgs: number; stoppedMsgs: number
}

interface ScenarioMetrics {
  label: string; patternCount: number; workerCount: number; totalAttempts: number
  avgWallSec: number; attemptsPerSecPerWorker: number; totalAttemptsPerSec: number
  runningMsgsPerSecPerWorker: number; totalMsgsPerSecPerWorker: number
  progress: number; sample: number; found: number; stopped: number
  totalNsPerAttempt: number; matcherIndexNs: number; matcherScorerNs: number; matcherTotalNs: number; matcherSharePct: number
}

const buildNonMatchingPatterns = (count: number): ActiveWorkerPattern[] => {
  const inputs: VanityPatternInput[] = Array.from({ length: count }, (_, idx) => {
    const mode = idx % 2 === 0 ? 'prefix' : 'suffix'
    const hex = (0xf000000000 + idx * 7919).toString(16).padStart(10, '0').slice(0, 10)
    return {
      id: `real-bench-${idx}`,
      mode,
      prefix: mode === 'prefix' ? hex : '',
      suffix: mode === 'suffix' ? hex : '',
      label: `RealBench #${idx + 1}`,
    }
  })
  const compiled = compileVanityConfig({ patterns: inputs })
  assert.equal(compiled.valid, true, compiled.error ?? 'Failed to compile patterns')
  return compiled.compiledPatterns
}

const isRec = (val: unknown): val is Record<string, unknown> => typeof val === 'object' && val !== null
const numField = (rec: Record<string, unknown>, key: string): number =>
  typeof rec[key] === 'number' && Number.isFinite(rec[key]) ? rec[key] : 0

const warmupWorker = (worker: Worker, startPayload: Record<string, unknown>): Promise<void> =>
  new Promise((resolve, reject) => {
    let settled = false
    let stopSent = false
    const done = (err?: Error): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.onmessage = null
      worker.onerror = null
      if (err) reject(err)
      else resolve()
    }
    const timer = setTimeout(() => done(new Error('Worker warmup timed out')), WARMUP_TIMEOUT_MS)
    worker.onerror = (ev) => done(new Error(ev.message || 'Worker warmup error'))
    worker.onmessage = (ev: MessageEvent<unknown>) => {
      if (!isRec(ev.data)) return
      const t = typeof ev.data.type === 'string' ? ev.data.type : ''
      if (t === 'error') done(new Error(String(ev.data.message ?? 'Worker error')))
      else if (!stopSent && (t === 'progress' || t === 'sample')) { stopSent = true; worker.postMessage({ type: 'stop' }) }
      else if (t === 'stopped') done()
    }
    worker.postMessage(startPayload)
  })

const measureSingleWorker = (worker: Worker, startPayload: Record<string, unknown>, durationMs: number): Promise<WorkerRunResult> =>
  new Promise((resolve, reject) => {
    let progressMsgs = 0, sampleMsgs = 0, foundMsgs = 0, stoppedMsgs = 0, attempts = 0
    const t0 = performance.now()
    const stopTimer = setTimeout(() => { worker.postMessage({ type: 'stop' }) }, durationMs)
    worker.onerror = (ev) => { clearTimeout(stopTimer); reject(new Error(ev.message || 'Worker runtime error')) }
    worker.onmessage = (ev: MessageEvent<unknown>) => {
      if (!isRec(ev.data)) return
      const t = typeof ev.data.type === 'string' ? ev.data.type : ''
      if (t === 'progress') { progressMsgs += 1; attempts = Math.max(attempts, numField(ev.data, 'attempts')) }
      else if (t === 'sample') sampleMsgs += 1
      else if (t === 'found') foundMsgs += 1
      else if (t === 'error') { clearTimeout(stopTimer); reject(new Error(String(ev.data.message ?? 'Worker error'))) }
      else if (t === 'stopped') {
        stoppedMsgs += 1
        attempts = Math.max(attempts, numField(ev.data, 'attempts'))
        clearTimeout(stopTimer)
        resolve({ attempts, elapsedMs: numField(ev.data, 'elapsedMs'), wallMs: performance.now() - t0, progressMsgs, sampleMsgs, foundMsgs, stoppedMsgs })
      }
    }
    worker.postMessage(startPayload)
  })

const measureMatcherNs = (patterns: ActiveWorkerPattern[], kind: 'raw' | 'seed') => {
  if (kind === 'raw') {
    const compiled = compileNibblePatterns(patterns)
    const index = getCachedDigestLengthIndex(compiled)
    const digests = Array.from({ length: 64 }, (_, i) => {
      const buf = new Uint8Array(64); buf[0] = i; buf[32] = (i * 17) & 0xff; return keccak_256(buf)
    })
    const iterations = 200_000
    for (let i = 0; i < 20_000; i += 1) { checkDigestIndexed(digests[i & 63], index); scoreDigestNibblePrefix(digests[i & 63], compiled) }
    const t0 = performance.now()
    let hits = 0; for (let i = 0; i < iterations; i += 1) if (checkDigestIndexed(digests[i & 63], index)) hits += 1
    const t1 = performance.now()
    let s = 0; for (let i = 0; i < iterations; i += 1) s += scoreDigestNibblePrefix(digests[i & 63], compiled).matchedPrefixLen
    const t2 = performance.now()
    assert.equal(hits, 0); assert.equal(s >= 0, true)
    const indexNs = ((t1 - t0) * 1_000_000) / iterations
    const scorerNs = ((t2 - t1) * 1_000_000) / iterations
    return { indexNs, scorerNs, totalNs: indexNs + scorerNs }
  }
  const bodies = Array.from({ length: 64 }, (_, i) => `0123456789abcdef0123456789abcdef012345${i.toString(16).padStart(2, '0')}`)
  const counters = createPatternCounters(patterns)
  const iterations = 25_000
  for (let i = 0; i < 2_000; i += 1) { scoreCandidatePrefix(bodies[i & 63], patterns); matchAddressAgainstRules(bodies[i & 63], patterns, undefined, counters) }
  const t0 = performance.now()
  let hits = 0; for (let i = 0; i < iterations; i += 1) if (matchAddressAgainstRules(bodies[i & 63], patterns, undefined, counters) !== null) hits += 1
  const t1 = performance.now()
  let s = 0; for (let i = 0; i < iterations; i += 1) s += scoreCandidatePrefix(bodies[i & 63], patterns).matchedPrefixLen
  const t2 = performance.now()
  assert.equal(hits, 0); assert.equal(s >= 0, true)
  const indexNs = ((t1 - t0) * 1_000_000) / iterations
  const scorerNs = ((t2 - t1) * 1_000_000) / iterations
  return { indexNs, scorerNs, totalNs: indexNs + scorerNs }
}

const runScenario = async (label: string, workerUrl: string, workerCount: number, patternCount: number, kind: 'raw' | 'seed'): Promise<ScenarioMetrics> => {
  const patterns = buildNonMatchingPatterns(patternCount)
  const startPayload: Record<string, unknown> = kind === 'seed' ? { type: 'start', patterns, scanMode: 'main', wordCount: 12 } : { type: 'start', patterns }
  const workers = Array.from({ length: workerCount }, () => new Worker(workerUrl))
  try {
    await Promise.all(workers.map((w) => warmupWorker(w, startPayload)))
    await new Promise((r) => setTimeout(r, 25))
    const results = await Promise.all(workers.map((w) => measureSingleWorker(w, startPayload, BENCH_DURATION_MS)))
    const progress = results.reduce((s, r) => s + r.progressMsgs, 0)
    const sample = results.reduce((s, r) => s + r.sampleMsgs, 0)
    const found = results.reduce((s, r) => s + r.foundMsgs, 0)
    const stopped = results.reduce((s, r) => s + r.stoppedMsgs, 0)
    assert.equal(found, 0, `${label}: expected 0 found events for non-matching patterns`)
    const totalAttempts = results.reduce((s, r) => s + r.attempts, 0)
    const avgWallSec = results.reduce((s, r) => s + r.wallMs, 0) / workerCount / 1000
    const avgWorkerSec = results.reduce((s, r) => s + (r.elapsedMs > 0 ? r.elapsedMs : r.wallMs), 0) / workerCount / 1000
    const attemptsPerSecPerWorker = totalAttempts / workerCount / avgWorkerSec
    const totalNsPerAttempt = 1_000_000_000 / Math.max(1e-9, attemptsPerSecPerWorker)
    const matcher = measureMatcherNs(patterns, kind)
    const runningMsgs = progress + sample + found
    return {
      label, patternCount, workerCount, totalAttempts, avgWallSec, attemptsPerSecPerWorker,
      totalAttemptsPerSec: totalAttempts / avgWallSec,
      runningMsgsPerSecPerWorker: runningMsgs / workerCount / avgWallSec,
      totalMsgsPerSecPerWorker: (runningMsgs + stopped) / workerCount / avgWallSec,
      progress, sample, found, stopped, totalNsPerAttempt,
      matcherIndexNs: matcher.indexNs, matcherScorerNs: matcher.scorerNs, matcherTotalNs: matcher.totalNs,
      matcherSharePct: (matcher.totalNs / totalNsPerAttempt) * 100,
    }
  } finally {
    for (const w of workers) w.terminate()
  }
}

const findTmpSnapshots = (): string[] =>
  readdirSync('/tmp').filter((name) => /vanity.*worker.*\.(ts|js|mjs)$/i.test(name)).map((n) => path.join('/tmp', n)).filter((f) => statSync(f).isFile())

const printScenario = (m: ScenarioMetrics): void => {
  const totalStr = m.totalNsPerAttempt >= 1000 ? `${(m.totalNsPerAttempt / 1000).toFixed(2)} us` : `${m.totalNsPerAttempt.toFixed(1)} ns`
  const matcherStr = m.matcherTotalNs >= 1000 ? `${(m.matcherTotalNs / 1000).toFixed(3)} us` : `${m.matcherTotalNs.toFixed(1)} ns`
  console.log(`\n[${m.label} | ${m.patternCount} pattern(s) | ${m.workerCount} workers | ${m.avgWallSec.toFixed(2)}s wall]`)
  console.log(`  Total attempts:                ${m.totalAttempts.toLocaleString()}`)
  console.log(`  Attempts/sec per worker:       ${Math.round(m.attemptsPerSecPerWorker).toLocaleString()} attempts/s`)
  console.log(`  Aggregate attempts/sec:        ${Math.round(m.totalAttemptsPerSec).toLocaleString()} attempts/s`)
  console.log(`  postMessage/sec per worker:    ${m.runningMsgsPerSecPerWorker.toFixed(2)} msg/s running (${m.totalMsgsPerSecPerWorker.toFixed(2)} msg/s incl. stopped)`)
  console.log(`  Event breakdown (all workers): progress=${m.progress}, sample=${m.sample}, found=${m.found}, stopped=${m.stopped}`)
  console.log(`  Time per attempt (worker):     ${totalStr}`)
  console.log(`  Matcher time per attempt:      ${matcherStr} (match=${m.matcherIndexNs.toFixed(1)} ns + score=${m.matcherScorerNs.toFixed(1)} ns)`)
  console.log(`  Matcher share per attempt:     ${m.matcherSharePct.toFixed(3)}%`)
}

const main = async (): Promise<void> => {
  const workerCount = Math.max(1, Math.min(2, os.cpus().length))
  const rawUrl = new URL('../lib/vanity-worker.ts', import.meta.url).href
  const seedUrl = new URL('../lib/vanity-seed-worker.ts', import.meta.url).href
  console.log(`REAL BUN WORKER BENCHMARK (${BENCH_DURATION_MS / 1000}s per scenario, ${workerCount} concurrent Bun workers, ${os.cpus().length} CPUs)`)
  for (const patCount of [1, 500]) printScenario(await runScenario('RAW-KEY (lib/vanity-worker.ts)', rawUrl, workerCount, patCount, 'raw'))
  for (const patCount of [1, 500]) printScenario(await runScenario('SEED-MODE (lib/vanity-seed-worker.ts)', seedUrl, workerCount, patCount, 'seed'))
  const snapshots = findTmpSnapshots()
  if (snapshots.length === 0) {
    console.log('\n[PRE-OPTIMIZATION SNAPSHOT CHECK] No pre-optimization worker snapshot exists in /tmp.')
    return
  }
  for (const snap of snapshots) {
    const snapUrl = new URL(`file://${snap}`).href
    for (const patCount of [1, 500]) printScenario(await runScenario(`SNAPSHOT (${snap})`, snapUrl, workerCount, patCount, 'raw'))
  }
}

void main()
