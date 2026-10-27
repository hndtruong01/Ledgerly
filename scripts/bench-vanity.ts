// scripts/bench-vanity.ts — 5-second 1-worker per-stage Vanity benchmark (Baseline vs Byte-Nibble Hot Loop vs 256-Point Batched Inversion)
import { runStageBenchmarkSync, type VanityStageBenchmarkReport } from '../lib/vanity-stage-bench'

const printReport = (title: string, r: VanityStageBenchmarkReport): void => {
  console.log(`\n================ ${title} ================`)
  console.log(`Duration:              ${(r.durationMs / 1000).toFixed(2)} s`)
  console.log(`Attempts:              ${r.attempts.toLocaleString()}`)
  console.log(`Speed:                 ${r.attemptsPerSecond.toLocaleString()} attempts/sec (1 worker)`)
  console.log(`---------------------------------------------------------------------`)
  console.log(`Stage Breakdown:`)
  r.stages.forEach((s, idx) => {
    const labelCol = `${idx + 1}. ${s.label}:`.padEnd(22, ' ')
    const pctCol = `${s.percent.toFixed(2)}%`.padStart(7, ' ')
    console.log(`  ${labelCol} ${pctCol} (${s.usPerAttempt.toFixed(3)} µs/attempt)`)
  })
  console.log(`=====================================================================`)
}

function main(): void {
  const modeArg = process.argv[2] ?? 'all'
  const durationMs = Number(process.argv[3] ?? 5000)

  if (modeArg === 'baseline' || modeArg === 'all') {
    const baseline = runStageBenchmarkSync('baseline-projective-string', durationMs)
    printReport('VANITY BENCHMARK: BASELINE (PROMPT 147)', baseline)
  }
  if (modeArg === 'byte' || modeArg === 'all') {
    const byteLoop = runStageBenchmarkSync('byte-nibble-hotloop', durationMs)
    printReport('VANITY BENCHMARK: BYTE/NIBBLE HOT LOOP (PROMPT 148)', byteLoop)
  }
  if (modeArg === 'batch' || modeArg === 'all') {
    const batched = runStageBenchmarkSync('batched-affine-256', durationMs)
    printReport('VANITY BENCHMARK: BATCHED AFFINE INVERSION 256 (PROMPT 149)', batched)
  }
}

main()
