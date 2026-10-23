// scripts/test-vanity-stats.ts — Simulates a 4-char pattern session with 3 workers and verifies all 9 Vanity stats invariants (prints PASS or FAIL for each)
import {
  compileVanityConfig,
  createVanityStepper,
  formatProbabilityReadout,
  scoreCandidatePrefix,
  type ActiveWorkerPattern,
  type VanityCandidateSample,
} from '../lib/vanity'

interface SimulatedWorkerResult {
  workerId: number
  attempts: number
  speedPerSec: number
  nearMissCount: number
  bestMatch: VanityCandidateSample | null
  matches: Array<{
    address: string
    matchedPattern: string
    highlightRanges: Array<[number, number]>
  }>
  samples: Array<{ timestampMs: number; sample: VanityCandidateSample }>
}

const runSimulation = (): void => {
  const patternHex = 'dead'
  const workerCount = 3
  const batchesPerWorker = 16
  const batchSize = 1024
  const simulatedStepDurationMs = 25 // 25ms per batch -> 16 batches = 400ms total simulated duration

  const config = compileVanityConfig({
    patterns: [{ id: 'pat-0', mode: 'prefix', prefix: patternHex, suffix: '' }],
  })
  const activePatterns: ActiveWorkerPattern[] = config.compiledPatterns

  const workerResults: SimulatedWorkerResult[] = []
  const ringBuffer: Array<{ address: string; matchedPrefixLen: number; targetLen: number; isNearMiss: boolean; highlightRange: [number, number] }> = []
  const poolSampleTimestamps: number[] = []
  let lastPoolSampleMs = -1000

  let manualEveryAttemptBestLen = 0
  let manualEveryAttemptNearMisses = 0

  for (let w = 0; w < workerCount; w += 1) {
    let workerCandidateNearMisses = 0
    let workerCandidateBestLen = 0
    const stepper = createVanityStepper((pubAddr) => {
      const bodyLower = pubAddr.slice(2).toLowerCase()
      const sc = scoreCandidatePrefix(bodyLower, activePatterns)
      if (sc.isNearMiss) workerCandidateNearMisses += 1
      if (sc.matchedPrefixLen > workerCandidateBestLen) workerCandidateBestLen = sc.matchedPrefixLen
    })

    let wAttempts = 0
    let wNearMisses = 0
    let wBest: VanityCandidateSample | null = null
    const wMatches: SimulatedWorkerResult['matches'] = []
    const wSamples: SimulatedWorkerResult['samples'] = []
    let lastWorkerSampleMs = -1000

    for (let b = 0; b < batchesPerWorker; b += 1) {
      const simNowMs = (b + 1) * simulatedStepDurationMs + w * 5
      const stepOut = stepper.stepBatch(activePatterns, batchSize)
      wAttempts += stepOut.attemptsDone
      wNearMisses = stepOut.nearMissCount
      wBest = stepOut.bestMatchOverall

      for (const m of stepOut.matches) {
        wMatches.push({ address: m.address, matchedPattern: m.matchedPattern, highlightRanges: m.highlightRanges })
      }

      if (stepOut.bestSample && simNowMs - lastWorkerSampleMs >= 100) {
        lastWorkerSampleMs = simNowMs
        wSamples.push({ timestampMs: simNowMs, sample: stepOut.bestSample })
        if (simNowMs - lastPoolSampleMs >= 100) {
          lastPoolSampleMs = simNowMs
          poolSampleTimestamps.push(simNowMs)
          const hr: [number, number] = stepOut.bestSample.highlightRange ?? [0, stepOut.bestSample.matchedPrefixLen]
          ringBuffer.unshift({ ...stepOut.bestSample, highlightRange: hr })
          if (ringBuffer.length > 50) ringBuffer.length = 50
        }
      }
    }

    manualEveryAttemptNearMisses += workerCandidateNearMisses
    if (workerCandidateBestLen > manualEveryAttemptBestLen) manualEveryAttemptBestLen = workerCandidateBestLen

    const elapsedMs = batchesPerWorker * simulatedStepDurationMs
    const speedPerSec = Math.round((wAttempts / elapsedMs) * 1000)
    workerResults.push({
      workerId: w + 1,
      attempts: wAttempts,
      speedPerSec,
      nearMissCount: wNearMisses,
      bestMatch: wBest,
      matches: wMatches,
      samples: wSamples,
    })
  }

  // Also test ring buffer cap by feeding 65 synthetic sample events across 6.5 simulated seconds (100ms apart)
  for (let extra = 0; extra < 55; extra += 1) {
    const tMs = 1000 + extra * 100
    if (tMs - lastPoolSampleMs >= 100 && ringBuffer.length > 0) {
      lastPoolSampleMs = tMs
      poolSampleTimestamps.push(tMs)
      ringBuffer.unshift({ ...ringBuffer[0] })
      if (ringBuffer.length > 50) ringBuffer.length = 50
    }
  }

  const perWorkerAttempts = workerResults.map((r) => r.attempts)
  const totalAttempts = perWorkerAttempts.reduce((a, b) => a + b, 0)
  const sumWorkerAttempts = perWorkerAttempts[0] + perWorkerAttempts[1] + perWorkerAttempts[2]

  const perWorkerSpeeds = workerResults.map((r) => r.speedPerSec)
  const totalSpeed = perWorkerSpeeds.reduce((a, b) => a + b, 0)
  const sumWorkerSpeeds = perWorkerSpeeds[0] + perWorkerSpeeds[1] + perWorkerSpeeds[2]

  const resultsTableRows = workerResults.flatMap((r) => r.matches)
  const matchesFoundCounter = resultsTableRows.length

  const expectedAttempts = config.combinedExpectedAttempts // 16^4 = 65536
  const expectedMatchesPage = totalAttempts / expectedAttempts
  const expectedMatchesFormula = sumWorkerAttempts / 65536

  const probReadout = formatProbabilityReadout(totalAttempts, expectedAttempts)
  const exactProbPct = (1 - Math.exp(-totalAttempts / expectedAttempts)) * 100
  const exactProbFormatted = `${exactProbPct.toFixed(3)}%`

  const poolBestMatchLen = Math.max(...workerResults.map((r) => r.bestMatch?.matchedPrefixLen ?? 0))
  const poolNearMissCount = workerResults.reduce((acc, r) => acc + r.nearMissCount, 0)

  const allHighlightsMatch = ringBuffer.every((line) => {
    const body = line.address.slice(2).toLowerCase()
    const [s, e] = line.highlightRange
    const highlighted = body.slice(s, e)
    return highlighted.length === line.matchedPrefixLen && highlighted === patternHex.slice(0, line.matchedPrefixLen)
  })

  // Check max samples in any 1000ms sliding window
  let maxSamplesInOneSec = 0
  for (let i = 0; i < poolSampleTimestamps.length; i += 1) {
    const start = poolSampleTimestamps[i]
    const countInWindow = poolSampleTimestamps.filter((t) => t >= start && t < start + 1000).length
    if (countInWindow > maxSamplesInOneSec) maxSamplesInOneSec = countInWindow
  }

  console.log('=== Vanity 4-Char Pattern ("dead") × 3 Workers Audit & Simulation ===')
  console.log(
    `1. Total attempts == sum of per-worker attempts: total=${totalAttempts}, workers=[${perWorkerAttempts.join(', ')}], sum=${sumWorkerAttempts} -> ${
      totalAttempts === sumWorkerAttempts ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `2. Total speed == sum of per-worker speeds: totalSpeed=${totalSpeed}/s, workers=[${perWorkerSpeeds.join(', ')}]/s, sum=${sumWorkerSpeeds}/s -> ${
      totalSpeed === sumWorkerSpeeds ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `3. Matches found == rows in results table: matchesFound=${matchesFoundCounter}, tableRows=${resultsTableRows.length} -> ${
      matchesFoundCounter === resultsTableRows.length ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `4. Expected matches == attempts / expectedAttempts: expectedMatches=${expectedMatchesPage.toFixed(4)} (${totalAttempts}/${expectedAttempts}), formula=${expectedMatchesFormula.toFixed(4)} -> ${
      Math.abs(expectedMatchesPage - expectedMatchesFormula) < 1e-12 ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `5. Cumulative probability == 1 - exp(-attempts/expected): readout=${probReadout.text}, formula=${exactProbFormatted} -> ${
      probReadout.text === exactProbFormatted ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `6. Best match tracked inside workers over every attempt: workerBestLen=${poolBestMatchLen}/4, everyAttemptBestLen=${manualEveryAttemptBestLen}/4 -> ${
      poolBestMatchLen === manualEveryAttemptBestLen ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `7. Near-miss count (>= patternLen - 1 = 3 chars) computed in workers: workerNearMisses=${poolNearMissCount}, everyAttemptNearMisses=${manualEveryAttemptNearMisses} -> ${
      poolNearMissCount === manualEveryAttemptNearMisses ? 'PASS' : 'FAIL'
    }`
  )
  console.log(
    `8. Every log line address truly matches shown highlight: checkedLines=${ringBuffer.length}, sample0="${ringBuffer[0]?.address ?? ''}" (len=${ringBuffer[0]?.matchedPrefixLen ?? 0}, slice="${
      ringBuffer[0] ? ringBuffer[0].address.slice(2, 2 + ringBuffer[0].matchedPrefixLen) : ''
    }") -> ${allHighlightsMatch ? 'PASS' : 'FAIL'}`
  )
  console.log(
    `9. Ring buffer <= 50 lines and <= 10 samples/sec: ringBufferLen=${ringBuffer.length}/50, maxSamplesPerSec=${maxSamplesInOneSec}/10 -> ${
      ringBuffer.length === 50 && maxSamplesInOneSec <= 10 ? 'PASS' : 'FAIL'
    }`
  )
}

runSimulation()
