// scripts/bench-vanity.ts — 5-second 1-worker per-stage Vanity benchmark (Batched Affine 256 Montgomery)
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
  const durationMs = Number(process.argv[2] ?? 5000)
  const batched = runStageBenchmarkSync(durationMs)
  printReport('VANITY BENCHMARK: BATCHED AFFINE INVERSION 256 (MONTGOMERY)', batched)
}

main()
