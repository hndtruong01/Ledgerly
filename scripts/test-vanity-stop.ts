// scripts/test-vanity-stop.ts — Prompt 168: Verify Vanity stop semantics (2-char pattern, 3 workers, N=1, N=5, Until-stop stopped after 3 matches)
import {
  compileVanityConfig,
  createVanityStepper,
  type ActiveWorkerPattern,
  type VanityStopMode,
  type VanityStopReason,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '../lib/vanity'
import { createVanityWorkerPool } from '../lib/vanity-pool'

class NodeVanityWorker {
  public onmessage: ((e: MessageEvent<VanityWorkerEvent>) => void) | null = null
  public onerror: ((e: ErrorEvent) => void) | null = null
  private running = false
  private timer: ReturnType<typeof setImmediate> | null = null

  public postMessage(cmd: VanityWorkerCommand): void {
    if (cmd.type === 'start') {
      this.running = true
      this.startLoop(cmd.patterns)
    } else if (cmd.type === 'stop') {
      this.terminate()
    }
  }

  public terminate(): void {
    this.running = false
    if (this.timer) {
      clearImmediate(this.timer)
      this.timer = null
    }
  }

  private startLoop(patterns: ActiveWorkerPattern[]): void {
    let totalAttempts = 0
    const stepper = createVanityStepper()
    const startMs = performance.now()

    const tick = (): void => {
      if (!this.running) return
      const { matches, bestMatchOverall, nearMissCount, attemptsDone, patternStats } = stepper.stepBatch(patterns, 64)
      const baseAttempts = totalAttempts
      totalAttempts += attemptsDone
      const elapsedMs = Math.max(1, Math.round(performance.now() - startMs))
      const attemptsPerSecond = Math.round((totalAttempts / elapsedMs) * 1000)

      for (const m of matches) {
        if (!this.running || !this.onmessage) return
        this.onmessage({
          data: {
            type: 'found',
            address: m.address,
            privateKey: m.privateKey,
            matchedPattern: m.matchedPattern,
            matchedPatternIds: m.matchedPatternIds,
            highlightRanges: m.highlightRanges,
            attempts: baseAttempts + m.stepIndex,
            elapsedMs,
            nearMissCount,
            bestMatch: bestMatchOverall,
            patternStats,
          },
        } as MessageEvent<VanityWorkerEvent>)
      }

      if (this.running && this.onmessage) {
        this.onmessage({
          data: {
            type: 'progress',
            attempts: totalAttempts,
            attemptsPerSecond,
            elapsedMs,
            nearMissCount,
            bestMatch: bestMatchOverall,
            patternStats,
          },
        } as MessageEvent<VanityWorkerEvent>)
      }

      if (this.running) {
        this.timer = setImmediate(tick)
      }
    }

    this.timer = setImmediate(tick)
  }
}

async function runScenario(params: {
  label: string
  stopMode: VanityStopMode
  targetMatches?: number
  stopAfterMatchesInManual?: number
  expectedMatches: number
  expectedReason: VanityStopReason
}): Promise<boolean> {
  const compiled = compileVanityConfig({
    patterns: [{ id: 'pat-0', mode: 'prefix', prefix: 'ab', suffix: '' }],
  })

  return new Promise((resolve) => {
    const foundAddresses: string[] = []
    let attemptsAtLastMatch = 0
    let targetReachedPerfMs = 0
    let poolRef: { stop: () => void } | null = null

    poolRef = createVanityWorkerPool({
      patterns: compiled.compiledPatterns,
      workerCount: 3,
      stopMode: params.stopMode,
      targetMatches: params.targetMatches,
      maxRunSeconds: 60,
      spawnWorker: () => new NodeVanityWorker() as unknown as Worker,
      onProgress: () => {},
      onFound: (address, _priv, _pat, _ranges, totalAttempts) => {
        foundAddresses.push(address)
        attemptsAtLastMatch = totalAttempts
        if (params.stopMode === 'matches' && foundAddresses.length === params.targetMatches) {
          targetReachedPerfMs = performance.now()
        }
        if (params.stopMode === 'manual' && params.stopAfterMatchesInManual && foundAddresses.length === params.stopAfterMatchesInManual) {
          targetReachedPerfMs = performance.now()
          poolRef?.stop()
        }
      },
      onStopped: (finalAttempts, _elapsedMs, reason) => {
        const stopPerfMs = performance.now()
        const terminateLatencyMs = targetReachedPerfMs > 0 ? Math.max(0, stopPerfMs - targetReachedPerfMs) : 0
        setTimeout(() => {
          const uniqueCount = new Set(foundAddresses.map((a) => a.toLowerCase())).size
          const attemptsAfterLastMatch = finalAttempts - attemptsAtLastMatch
          const passed =
            foundAddresses.length === params.expectedMatches &&
            uniqueCount === params.expectedMatches &&
            attemptsAfterLastMatch === 0 &&
            reason === params.expectedReason &&
            terminateLatencyMs <= 250

          console.log(
            `[${passed ? 'PASS' : 'FAIL'}] ${params.label}\n` +
            `  Pattern:                   0xab... (2-char prefix) | Workers: 3\n` +
            `  Matches Found (Unique):    ${foundAddresses.length} (${uniqueCount} unique)\n` +
            `  Attempts at Last Match:    ${attemptsAtLastMatch}\n` +
            `  Final Attempts at Stop:    ${finalAttempts}\n` +
            `  Attempts After Last Match: ${attemptsAfterLastMatch}\n` +
            `  Termination Latency:       ${terminateLatencyMs.toFixed(2)} ms (limit <= 250 ms)\n` +
            `  Stop Reason:               "${reason}" (expected "${params.expectedReason}")\n` +
            `  Pinned Addresses:          ${foundAddresses.join(', ')}\n`
          )
          resolve(passed)
        }, 50)
      },
      onError: (msg) => {
        console.error(`[FAIL] ${params.label} Error: ${msg}`)
        resolve(false)
      },
    })
  })
}

async function main() {
  console.log('=============================================================================================')
  console.log('PROMPT 168: VANITY STOP SEMANTICS VERIFICATION (2-CHAR PATTERN, 3 WORKERS)')
  console.log('=============================================================================================')

  const p1 = await runScenario({
    label: 'Scenario 1: Stop after N=1 match',
    stopMode: 'matches',
    targetMatches: 1,
    expectedMatches: 1,
    expectedReason: 'Target matches reached',
  })

  const p2 = await runScenario({
    label: 'Scenario 2: Stop after N=5 matches',
    stopMode: 'matches',
    targetMatches: 5,
    expectedMatches: 5,
    expectedReason: 'Target matches reached',
  })

  const p3 = await runScenario({
    label: 'Scenario 3: Until I stop (stopped after 3 matches)',
    stopMode: 'manual',
    stopAfterMatchesInManual: 3,
    expectedMatches: 3,
    expectedReason: 'User stop',
  })

  const allPass = p1 && p2 && p3
  console.log('=============================================================================================')
  console.log(`OVERALL RESULT: ${allPass ? 'ALL 3 SCENARIOS PASSED' : 'SOME SCENARIOS FAILED'}`)
  console.log('=============================================================================================')
  if (!allPass) process.exit(1)
}

void main()
