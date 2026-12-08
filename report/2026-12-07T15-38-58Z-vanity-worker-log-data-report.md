# Vanity Worker Log Data Layer Report (`2026-12-07T15-38-58Z`)

## Overview
- Added pure, public-only per-worker log ring buffer and 4Hz throttled snapshot aggregator (`lib/vanity-worker-log.ts` + `lib/vanity-worker-log-types.ts`):
  - One fixed-size circular ring buffer (`WORKER_LOG_RING_CAPACITY = 20`) per worker slot storing strictly `id`, `address`, `patternLabel`, `matchedLen`, `targetLen`, `qualityPct`, `attempts`, `timeMs`, and `timeText` (never seeds, private keys, mnemonics, or WIF).
  - Numeric-only near-miss counter (`nearMissCount`) with zero stored near-miss list.
  - Visibility-aware `250ms` (~4/s) snapshot throttling (`getWorkerLogSnapshotIfDue`) that pauses emission while the tab is hidden (`isHidden`) or paused (`isPaused`).
  - Per-worker `state` (`idle`, `warming`, `running`, `paused`, `stopped`), `speed`, `tries`, `bestQualityPct`, and `lastEvent`, plus aggregates (`seedsPerSec`, `attemptsPerSec`, `bestMatch`, `nearMissCount`, `elapsedMs`) and 5-match deduplicated `recentMatches` strip.
- Wired per-worker `workerIndex` and per-worker sample throttling (`100ms` per worker) through `lib/vanity-pool.ts`, `lib/vanity-seed-pool.ts`, and `lib/vanity-runner.ts`.

## Repository Diff (`git diff --stat` / Unified Diffs)
Note: Workspace `/app/applet` has no `.git` repository (`git diff --stat` unavailable); literal `diff -u` against pre-change baseline and new file inventories are below.

New files:
- `lib/vanity-worker-log-types.ts` (115 lines)
- `lib/vanity-worker-log.ts` (196 lines)
- `scripts/test-vanity-worker-log.ts` (132 lines)

```diff
--- /tmp/orig_m2_backup/lib/vanity-pool.ts	2026-12-07 15:34:42.637738120 +0000
+++ lib/vanity-pool.ts	2026-12-07 15:36:09.132897937 +0000
@@ -20,7 +20,7 @@
 }
 export interface VanityPoolCallbacks {
   onProgress: (attempts: number, attemptsPerSecond: number, elapsedMs: number, stats?: VanityPoolStatsSnapshot) => void
-  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number, stats: VanityPoolStatsSnapshot) => void
+  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number, stats: VanityPoolStatsSnapshot, workerIndex?: number) => void
   onFound: (address: string, privateKey: `0x${string}`, matchedPattern: string, highlightRanges: Array<[number, number]>, attempts: number, elapsedMs: number, stats?: VanityPoolStatsSnapshot, matchedLabel?: string, matchedPatternIds?: string[], targetMeta?: VanityPoolTargetMeta) => void
   onStopped: (attempts: number, elapsedMs: number, reason: VanityStopReason, stats?: VanityPoolStatsSnapshot) => void
   onError: (message: string) => void
@@ -46,7 +46,7 @@
   const nearMissByWorker = new Array<number>(count).fill(0)
   const patternStatsByWorker: VanityPerPatternCounters[] = Array.from({ length: count }, () => ({}))
   let globalBestMatch: VanityCandidateSample | null = null
-  let lastPoolSampleMs = 0
+  const lastSampleByWorker = new Array<number>(count).fill(0)
 
   const seenAddresses = new Set<string>()
   const targetTracker = createTargetPoolTrackerState()
@@ -134,13 +134,14 @@
         if (maxAttemptsCap > 0 && snap.totalAttempts >= maxAttemptsCap) finishWithReason('Attempts limit reached')
       } else if (ev.type === 'sample') {
         if (stopMode === 'matches' && areAllPatternTargetsSatisfied()) return
+        if (ev.sample.attempts !== undefined) attemptsByWorker[idx] = Math.max(attemptsByWorker[idx], ev.sample.attempts)
         speedByWorker[idx] = ev.workerAttemptsPerSec; nearMissByWorker[idx] = ev.nearMissCount
         patternStatsByWorker[idx] = ev.patternStats; updateBestMatch(ev.bestMatch)
         const now = performance.now()
-        if (now - lastPoolSampleMs >= POOL_SAMPLE_INTERVAL_MS) {
-          lastPoolSampleMs = now
-          const snap = getStatsSnapshot()
-          params.onSample?.(ev.sample, Math.round(snap.totalSpeed / Math.max(1, count)), snap)
+        if (now - lastSampleByWorker[idx] >= POOL_SAMPLE_INTERVAL_MS) {
+          lastSampleByWorker[idx] = now
+          const snap = getStatsSnapshot()
+          params.onSample?.(ev.sample, ev.workerAttemptsPerSec, snap, idx)
         }
       } else if (ev.type === 'found') {
         if (stopMode === 'matches' && areAllPatternTargetsSatisfied()) return
```

```diff
--- /tmp/orig_m2_backup/lib/vanity-seed-pool.ts	2026-12-07 15:34:42.637826037 +0000
+++ lib/vanity-seed-pool.ts	2026-12-07 15:36:11.296555167 +0000
@@ -25,7 +25,7 @@
   targetMatches: number; maxRunSeconds?: number; maxAttempts?: number; dropFulfilledPatterns?: boolean
   spawnWorker: () => Worker
   onProgress: (totalAttempts: number, attemptsPerSecond: number, elapsedMs: number, seedsPerSecond: number, stats: VanitySeedPoolStatsSnapshot) => void
-  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number, stats: VanitySeedPoolStatsSnapshot) => void
+  onSample?: (sample: VanityCandidateSample, workerAttemptsPerSec: number, stats: VanitySeedPoolStatsSnapshot, workerIndex?: number) => void
   onFound: (hit: VanitySeedMatchHit) => void
   onStopped: (totalAttempts: number, elapsedMs: number, reason: VanityStopReason) => void
   onError: (message: string) => void
@@ -51,7 +51,7 @@
   const nearMissByWorker = new Array<number>(count).fill(0)
   const patternStatsByWorker: VanityPerPatternCounters[] = Array.from({ length: count }, () => ({}))
   let globalBestMatch: VanityCandidateSample | null = null
-  let lastPoolSampleMs = 0
+  const lastSampleByWorker = new Array<number>(count).fill(0)
   let isStopped = false
   let matchCount = 0
   const startTimeMs = performance.now()
@@ -124,14 +124,15 @@
         return
       }
       if (ev.type === 'sample') {
+        if (ev.sample.attempts !== undefined) attemptsByWorker[idx] = Math.max(attemptsByWorker[idx], ev.sample.attempts)
         speedByWorker[idx] = ev.workerAttemptsPerSec; seedSpeedByWorker[idx] = ev.workerSeedsPerSec
         nearMissByWorker[idx] = ev.nearMissCount; patternStatsByWorker[idx] = ev.patternStats
         updateBestMatch(ev.bestMatch)
         const now = performance.now()
-        if (now - lastPoolSampleMs >= POOL_SAMPLE_INTERVAL_MS) {
-          lastPoolSampleMs = now
-          const snap = getStatsSnapshot()
-          onSample?.(ev.sample, snap.totalSpeed, snap)
+        if (now - lastSampleByWorker[idx] >= POOL_SAMPLE_INTERVAL_MS) {
+          lastSampleByWorker[idx] = now
+          const snap = getStatsSnapshot()
+          onSample?.(ev.sample, ev.workerAttemptsPerSec, snap, idx)
         }
         return
       }
```

```diff
--- /tmp/orig_m2_backup/lib/vanity-runner.ts	2026-12-07 15:34:42.637900265 +0000
+++ lib/vanity-runner.ts	2026-12-07 15:37:20.494341251 +0000
@@ -20,7 +20,7 @@
   totalNearMisses: number
   perPatternStats: VanityPerPatternCounters
   bestMatch: VanityCandidateSample | null
-  perWorkerSpeeds?: number[]
+  perWorkerSpeeds?: number[]; perWorkerAttempts?: number[]; perWorkerSeedSpeeds?: number[]
   totalSeedsSpeed?: number
 }
 
@@ -41,7 +41,7 @@
   spawnSeedWorker: () => Worker
   runId: string
   onProgress: (total: number, rate: number, elapsed: number, stats?: VanityRunnerProgressStats) => void
-  onSample?: (sample: VanityCandidateSample, workerSpeed: number, stats: VanityRunnerProgressStats) => void
+  onSample?: (sample: VanityCandidateSample, workerSpeed: number, stats: VanityRunnerProgressStats, workerIndex?: number) => void
   onMatch: (entry: VanityMatchEntry) => void
   onStopped: (total: number, elapsed: number, reason: VanityStopReason) => void
   onError: (message: string) => void
@@ -114,14 +114,14 @@
       spawnWorker: spawnSeedWorker,
       onProgress: (total, rate, elapsed, seedsRate, stats) =>
         onProgress(total, rate, elapsed, {
-          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats,
-          bestMatch: stats.bestMatch, perWorkerSpeeds: stats.perWorkerSpeeds, totalSeedsSpeed: seedsRate,
+          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats, bestMatch: stats.bestMatch,
+          perWorkerSpeeds: stats.perWorkerSpeeds, perWorkerAttempts: stats.perWorkerAttempts, perWorkerSeedSpeeds: stats.perWorkerSeedSpeeds, totalSeedsSpeed: seedsRate,
         }),
-      onSample: (sample, workerSpeed, stats) =>
+      onSample: (sample, workerSpeed, stats, workerIdx) =>
         onSample?.(sample, workerSpeed, {
-          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats,
-          bestMatch: stats.bestMatch, perWorkerSpeeds: stats.perWorkerSpeeds, totalSeedsSpeed: stats.totalSeedsSpeed,
-        }),
+          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats, bestMatch: stats.bestMatch,
+          perWorkerSpeeds: stats.perWorkerSpeeds, perWorkerAttempts: stats.perWorkerAttempts, perWorkerSeedSpeeds: stats.perWorkerSeedSpeeds, totalSeedsSpeed: stats.totalSeedsSpeed,
+        }, workerIdx),
       onFound: (hit) => {
         let verified: string
         try { verified = verifySeedMatchWithViem(hit.mnemonic, hit.derivationPath, hit.address) } catch { return }
```

## Checksums (`sha256sum`)
```
8bc04a2521d7406f5fe8a3c59584ecb7a9bd761b61e54160c9d5a3304567c829  lib/vanity-worker-log-types.ts
da7f3b25db9f1d8611c190ae2a9abb41bae353f692cee68ac16a87387b8d8771  lib/vanity-worker-log.ts
86a08844f327629862fa0acea7bd51504866c60fa892f68a48f361544842a8d8  lib/vanity-pool.ts
bd011665ac0c32a6487e984421928a80f464c2e61f20a7659508d69367aaea70  lib/vanity-seed-pool.ts
7ecb3476f11fb4e489cbf4612e9d6695647f402cec6424c10eca6e85ab8e345e  lib/vanity-runner.ts
4678309bb03264e27bda64d4d809695ae7a5fcdd1367eb1ba50d175501bc58d9  scripts/test-vanity-worker-log.ts
```

## Verification Command Outputs

### 1. Offline Worker Log Tests
```
$ bun run scripts/test-vanity-worker-log.ts; echo EXIT:$?
PASS ring buffer keeps max 20 newest-first events per worker independently
PASS secret fields never reach worker events or match strip
PASS near-misses are counted only (35) and never stored in a list
PASS snapshot throttles at 250ms (~4/s), pauses while hidden, and resumes when visible
PASS tracks worker states (idle/warming/running/paused/stopped), aggregates, bestQualityPct, Pause freeze, and Clear
PASS caps recentMatches strip at last 5 deduplicated matches
EXIT:0
```

### 2. Secret Field Exclusion Grep
```
$ grep -rnE 'privateKey|seedPhrase|mnemonic|wif|xprv|secret' lib/vanity-worker-log.ts lib/vanity-worker-log-types.ts; echo EXIT:$?
EXIT:1
```
(0 matches across both modules.)

### 3. TypeScript Check
```
$ npx tsc --noEmit; echo EXIT:$?
EXIT:0
```

### 4. ESLint Check
```
$ npx eslint .; echo EXIT:$?
EXIT:0
```
