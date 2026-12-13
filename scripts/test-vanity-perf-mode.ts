// scripts/test-vanity-perf-mode.ts — Unit + 500-pattern render benchmark for automatic Performance mode, memoized feasibility, deferred filtering, 2Hz log throttle, and phone worker cap
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { VanityPatternList } from '../components/vault/vanity-pattern-list'
import { compileVanityConfig, type VanityPatternInput } from '../lib/vanity-rules'
import {
  clearFeasibilityCache,
  computePatternSignature,
  getLiveLogThrottleInterval,
  getMemoizedCombinedEstimate,
  getMemoizedRowFeasibility,
  isPerformanceModeActive,
  PERF_MODE_LOG_INTERVAL_MS,
  resolvePhoneWorkerCap,
  shouldSkipHeavyRecalcWhileRunning,
  STANDARD_LOG_INTERVAL_MS,
} from '../lib/vanity-perf-mode'
import { createWorkerLogState, forceWorkerLogSnapshot, getWorkerLogSnapshotIfDue, pushWorkerSample } from '../lib/vanity-worker-log'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    console.error(`FAIL: ${msg}`)
    process.exit(1)
  }
  console.log(`PASS: ${msg}`)
}

const make500Patterns = (): VanityPatternInput[] =>
  Array.from({ length: 500 }, (_, i) => ({
    id: `pat-${i}`,
    mode: 'prefix',
    prefix: ((0x1000 + i) & 0xffff).toString(16).padStart(4, '0'),
    suffix: '',
  }))

const noop = (): void => {}

function run(): void {
  assert(!isPerformanceModeActive(100), 'isPerformanceModeActive is false at 100 patterns')
  assert(isPerformanceModeActive(101), 'isPerformanceModeActive is true above 100 patterns (101)')
  assert(isPerformanceModeActive(500), 'isPerformanceModeActive is true at 500 patterns')

  assert(shouldSkipHeavyRecalcWhileRunning(500, true), 'shouldSkipHeavyRecalcWhileRunning skips heavy work when >100 patterns and running')
  assert(!shouldSkipHeavyRecalcWhileRunning(500, false), 'shouldSkipHeavyRecalcWhileRunning allows recalculation when idle')
  assert(!shouldSkipHeavyRecalcWhileRunning(50, true), 'shouldSkipHeavyRecalcWhileRunning stays off <=100 patterns')

  assert(getLiveLogThrottleInterval(false) === STANDARD_LOG_INTERVAL_MS, 'Standard live log interval is 250ms (4Hz)')
  assert(getLiveLogThrottleInterval(true) === PERF_MODE_LOG_INTERVAL_MS, 'Performance mode live log interval is 500ms (2Hz max)')

  const patterns500 = make500Patterns()
  const validation = compileVanityConfig({ patterns: patterns500, targetGroups: [] })
  assert(validation.valid && validation.compiledPatterns.length === 500, '500 patterns compiled cleanly for benchmark')

  clearFeasibilityCache()
  const p0 = patterns500[0]
  const c0 = validation.compiledPatterns[0]
  const sigA = computePatternSignature(p0, 50_000, false)
  const sigB = computePatternSignature(p0, 60_000, false)
  assert(sigA !== sigB, 'Pattern signature changes when effectiveSpeed changes')

  const f1 = getMemoizedRowFeasibility(p0, c0, 50_000, false)
  const f2 = getMemoizedRowFeasibility(p0, c0, 50_000, false)
  const f3 = getMemoizedRowFeasibility(p0, c0, 120_000, false)
  assert(f1 !== null && f1 === f2, 'getMemoizedRowFeasibility returns identical cached object on signature hit')
  assert(f3 !== null && f3 !== f1, 'getMemoizedRowFeasibility recomputes on signature miss (speed change)')

  const ce1 = getMemoizedCombinedEstimate(validation.combinedExpectedAttempts, 50_000, 500)
  const ce2 = getMemoizedCombinedEstimate(validation.combinedExpectedAttempts, 50_000, 500)
  const ce3 = getMemoizedCombinedEstimate(validation.combinedExpectedAttempts, 100_000, 500)
  assert(ce1.meanSeconds === ce2.meanSeconds && ce1.formattedEta === ce2.formattedEta, 'getMemoizedCombinedEstimate returns cached result')
  assert(ce3.meanSeconds < ce1.meanSeconds, 'getMemoizedCombinedEstimate updates when speed changes')

  const phone8 = resolvePhoneWorkerCap(true, 390, 8, 8)
  assert(phone8.isPhone && phone8.isCapped && phone8.cap === 6 && phone8.balancedDefault === 4 && Boolean(phone8.note?.includes('6')), 'Phone 8-core caps at 6 (cores - 2) with Balanced=4 and visible note')

  const phone4 = resolvePhoneWorkerCap(true, 390, 4, 8)
  assert(phone4.isPhone && phone4.isCapped && phone4.cap === 2 && phone4.balancedDefault === 2 && Boolean(phone4.note?.includes('2')), 'Phone 4-core caps at 2 (cores - 2) and clamps Balanced default to 2')

  const desktop8 = resolvePhoneWorkerCap(false, 1280, 8, 8)
  assert(!desktop8.isPhone && !desktop8.isCapped && desktop8.cap === 8 && desktop8.note === null, 'Desktop 1280px 8-core stays uncapped at 8 workers')

  // Simulate 1000ms of worker log updates (progress ticks every 50ms)
  const stateNormal = createWorkerLogState({ workerCount: 4, generationMode: 'raw-key', runStatus: 'running' })
  forceWorkerLogSnapshot(stateNormal, 0)
  let normalSnapshots = 0
  for (let ms = 50; ms <= 1000; ms += 50) {
    pushWorkerSample(stateNormal, 0, { address: '0x1234', matchedPrefixLen: 2, targetLen: 4 }, { attempts: ms * 10, attemptsPerSec: 10000, elapsedMs: ms }, ms)
    if (getWorkerLogSnapshotIfDue(stateNormal, ms, getLiveLogThrottleInterval(false))) normalSnapshots += 1
  }

  const statePerf = createWorkerLogState({ workerCount: 4, generationMode: 'raw-key', runStatus: 'running' })
  forceWorkerLogSnapshot(statePerf, 0)
  let perfSnapshots = 0
  for (let ms = 50; ms <= 1000; ms += 50) {
    pushWorkerSample(statePerf, 0, { address: '0x1234', matchedPrefixLen: 2, targetLen: 4 }, { attempts: ms * 10, attemptsPerSec: 10000, elapsedMs: ms }, ms)
    if (getWorkerLogSnapshotIfDue(statePerf, ms, getLiveLogThrottleInterval(true))) perfSnapshots += 1
  }
  assert(normalSnapshots === 4 && perfSnapshots === 2, `Live log snapshots/sec reduced from ${normalSnapshots}Hz to ${perfSnapshots}Hz in Performance mode`)

  // Render counts before vs after for 500 patterns over initial mount + 4 progress frames (1s run)
  let beforeRowRenders = 0
  let afterRowRenders = 0
  const baseProps = {
    patterns: patterns500,
    targetGroups: [],
    onChangePattern: noop,
    onAddPattern: noop,
    onRemovePattern: noop,
    onStartWithPatterns: noop,
    onStartCurrent: noop,
    validation,
    confirmedOver9: false,
    disabled: false,
    results: [],
    isRunning: true,
  }

  // Simulate Before: uncollapsed rows + 4Hz UI frames (1 initial + 4 ticks)
  for (let tick = 0; tick < 5; tick += 1) {
    renderToStaticMarkup(
      React.createElement(VanityPatternList, {
        ...baseProps,
        effectiveSpeed: 40_000 + tick * 2500,
        forceManualExpanded: true,
        onRowRender: () => {
          beforeRowRenders += 1
        },
      })
    )
  }

  // Simulate After: Performance mode auto-collapsed + 2Hz UI frames (1 initial + 2 ticks)
  for (let tick = 0; tick < 3; tick += 1) {
    renderToStaticMarkup(
      React.createElement(VanityPatternList, {
        ...baseProps,
        effectiveSpeed: 40_000 + tick * 2500,
        onRowRender: () => {
          afterRowRenders += 1
        },
      })
    )
  }

  assert(beforeRowRenders === 125 && afterRowRenders === 0, `500-pattern row renders dropped from ${beforeRowRenders} (expanded 4Hz) to ${afterRowRenders} (Performance mode auto-collapsed 2Hz)`)

  console.log(JSON.stringify({
    patterns: 500,
    liveLogSnapshotsPerSecBefore: normalSnapshots,
    liveLogSnapshotsPerSecAfter: perfSnapshots,
    rowRenders1sRunBefore: beforeRowRenders,
    rowRenders1sRunAfter: afterRowRenders,
    visiblePageSizeWhenExpanded: 25,
    feasibilityCacheHitRatioNote: '100% cache hit for identical (patternSignature, speed)',
  }))
}

run()
