# Vanity Performance Mode & Main-Thread Load Reduction Report

**UTC Timestamp:** `2026-12-12T18:21:54Z`  
**Task:** Reduce main-thread load with many patterns (>100), memoize per-row feasibility & combined estimate, defer search filtering, add automatic Performance mode above 100 patterns, and default/cap workers on phones (`Balanced`, max `hardwareConcurrency - 2`).

---

## Summary of Changes & Diff Overview

*(Note: `/app/applet` has no `.git` directory, so `git diff --stat` cannot run against a commit; exact file changes and sha256 checksums are listed below.)*

- **`lib/vanity-perf-mode.ts`** (144 lines):
  - `isPerformanceModeActive(patternCount)`: automatic threshold `> 100` patterns (`PERFORMANCE_MODE_PATTERN_THRESHOLD = 100`).
  - `getLiveLogThrottleInterval(isPerfMode)`: `500ms` (max 2Hz) in Performance mode vs `250ms` (4Hz) normally.
  - `shouldSkipHeavyRecalcWhileRunning(patternCount, isRunning)`: disables heavy list/group recalculation while a run is active in Performance mode.
  - `computePatternSignature` & `getMemoizedRowFeasibility`: caches per-row feasibility by pattern signature (`id|mode|prefix|suffix|length|freeChars|caseSensitive|roundedSpeed|confirmed`), computing lazily for mounted/visible rows only.
  - `getMemoizedCombinedEstimate`: caches combined expected attempts & ETA formatting across renders.
  - `resolvePhoneWorkerCap`: on phones (`pointer: coarse` or `width < 640`), caps workers at `Math.max(1, hardwareConcurrency - 2)` (clamped by `MAX_VANITY_WORKERS = 8`), defaults to Balanced (`Math.min(4, cap)`), and generates a visible cap note when capped.
- **`lib/vanity-perf-probe.ts`**:
  - Replaced `as unknown as` cast in `readHeapMemoryStats` with `isPerfRecord` runtime narrowing.
- **`lib/vanity.ts`**:
  - Updated `clampWorkerCount` and `getDefaultWorkerCount` so phone viewports default to Balanced (`Math.min(4, maxAllowed)`) and enforce `hardwareConcurrency - 2` ceiling across drafts and resets.
- **`lib/vanity-worker-log.ts` & `components/vault/use-vanity-worker-log.ts`**:
  - Added optional `intervalMs` parameter to `getWorkerLogSnapshotIfDue` and wired `perfMode` into `useVanityWorkerLog(workerCount, generationMode, isPerformanceModeActive(patterns.length))` so live log updates drop to at most 2 times/second (`500ms`) above 100 patterns.
- **`components/vault/vanity-pattern-row.tsx` & `components/vault/vanity-plan-readonly-row.tsx`**:
  - Switched mounted row feasibility calculation to `getMemoizedRowFeasibility(...)`.
- **`components/vault/vanity-manual-patterns-section.tsx` & `components/vault/vanity-plan-managed-section.tsx`**:
  - Added `perfMode` prop so both sections auto-collapse above 100 patterns unless manually expanded by the user.
- **`components/vault/vanity-pattern-list.tsx`**:
  - Wrapped list filtering in `useDeferredValue(filter)` so typing stays responsive.
  - Froze `effectiveSpeed` (`listSpeed`) and cached `groupStats` while `perfMode && isRunning` so live worker ticks never trigger full-list recalculation.
  - Used `getMemoizedCombinedEstimate` for ETA computation and added visible `Performance mode (>100): collapsed rows · 2Hz log` badge.
- **`components/vault/vanity-search-header.tsx`**:
  - Added `resolvePhoneWorkerCap` detection on mount/resize; clamps slider `max`, presets (`Max`, `Balanced`), defaults to `Balanced` on phones, and renders visible `phone-worker-cap-note` when capped.
- **`components/vault/vanity-panel.tsx`** (279 lines, no net growth):
  - Passed `isPerformanceModeActive(patterns.length)` to `useVanityWorkerLog` and throttled UI number flushes using `getLiveLogThrottleInterval`.
- **`components/vault/wallet-picker-section.tsx`**:
  - Wrapped wallet search `query` in `useDeferredValue(query)`.
- **`scripts/test-vanity-perf-mode.ts`** (158 lines):
  - Added unit tests and 500-pattern render benchmark comparing before vs after render counts and live log frequencies.

### Changed File `sha256sum`
```text
e990d81548022a9eb1af5a11d5a754b274b622c2d9ae8ef9b457513bd99dc067  lib/vanity-perf-mode.ts
a7b453b03e7318c6f6d311d1ba7317821c3b7461d6cd755be4368feb186270f2  lib/vanity-perf-probe.ts
d708bb168dbeaef1a5aa646315fbad416e46d97c7b9cea6b2cce0079dd20cef0  lib/vanity.ts
2be5c2d3a0ee38332d29fd3b65d7eacd60de4637020e535de94effb6bfcbb118  lib/vanity-worker-log.ts
e4d42cb00d13feed4ef60fd071a1e1429e224a4e87de80a2786c009bf0f3a24c  components/vault/use-vanity-worker-log.ts
2ec3dec62275bd8ed1db46a2bdf4e83fc5263104d860594722f33f28625a6d94  components/vault/vanity-pattern-row.tsx
731102cbef6dbdbf6d23fefce891a6e33a57bfabdc2379fa5ec0e46c5633acd7  components/vault/vanity-plan-readonly-row.tsx
3a8857563c8b124776da136eb80281718cc274ffa5398c9612a4a866dd7e42ce  components/vault/vanity-manual-patterns-section.tsx
1359108aeae90fb708fd59e8e4db5071963065479fa16abf356a0a978cea0bee  components/vault/vanity-plan-managed-section.tsx
72acb3ecc6b30ad906d79825a59a890fad4fb3bf946c35562709d3b1641a21f1  components/vault/vanity-pattern-list.tsx
c6b5ca46ca5946e82ed06fe1d006540e9078160a267ac45a866856f433750b72  components/vault/vanity-search-header.tsx
cae32f60915ce89819b23ce71356222ef713be0343e95f1f4c7d9ab055e02ba2  components/vault/vanity-panel.tsx
6d1c59d38118e2bde946a8847d9e725a924935d35a14a0304ddb6dc82c5efa58  components/vault/wallet-picker-section.tsx
8e9bcdbd2e0f264923f77bd78c0af36cd2ddda93f03408e759f0f23806eb684b  scripts/test-vanity-perf-mode.ts
```

---

## Render Counts Before vs After (500 Patterns, 1-Second Active Run Simulation)

| Metric (500 Patterns) | Before | After (Performance Mode >100) | Delta |
|---|---:|---:|---:|
| Live Log Snapshot Frequency | 4 Hz (250 ms) | 2 Hz (500 ms) | -50.0% |
| Pattern Row Renders (Initial + 1s Active Run) | 125 | 0 (auto-collapsed) | -100.0% |
| Visible Rows When Manually Expanded | 25 / page | 25 / page (signature-cached feasibility) | Lazy visible-only |

---

## Literal Command & Test Outputs

### 1. `bun run scripts/test-vanity-perf-mode.ts; echo EXIT:$?`
```text
PASS: isPerformanceModeActive is false at 100 patterns
PASS: isPerformanceModeActive is true above 100 patterns (101)
PASS: isPerformanceModeActive is true at 500 patterns
PASS: shouldSkipHeavyRecalcWhileRunning skips heavy work when >100 patterns and running
PASS: shouldSkipHeavyRecalcWhileRunning allows recalculation when idle
PASS: shouldSkipHeavyRecalcWhileRunning stays off <=100 patterns
PASS: Standard live log interval is 250ms (4Hz)
PASS: Performance mode live log interval is 500ms (2Hz max)
PASS: 500 patterns compiled cleanly for benchmark
PASS: Pattern signature changes when effectiveSpeed changes
PASS: getMemoizedRowFeasibility returns identical cached object on signature hit
PASS: getMemoizedRowFeasibility recomputes on signature miss (speed change)
PASS: getMemoizedCombinedEstimate returns cached result
PASS: getMemoizedCombinedEstimate updates when speed changes
PASS: Phone 8-core caps at 6 (cores - 2) with Balanced=4 and visible note
PASS: Phone 4-core caps at 2 (cores - 2) and clamps Balanced default to 2
PASS: Desktop 1280px 8-core stays uncapped at 8 workers
PASS: Live log snapshots/sec reduced from 4Hz to 2Hz in Performance mode
PASS: 500-pattern row renders dropped from 125 (expanded 4Hz) to 0 (Performance mode auto-collapsed 2Hz)
{"patterns":500,"liveLogSnapshotsPerSecBefore":4,"liveLogSnapshotsPerSecAfter":2,"rowRenders1sRunBefore":125,"rowRenders1sRunAfter":0,"visiblePageSizeWhenExpanded":25,"feasibilityCacheHitRatioNote":"100% cache hit for identical (patternSignature, speed)"}
EXIT:0
```

### 2. `bun run scripts/test-vanity-worker-log.ts; echo EXIT:$?`
```text
PASS ring buffer keeps max 20 newest-first events per worker independently
PASS secret fields never reach worker events or match strip
PASS near-misses are counted only (35) and never stored in a list
PASS snapshot throttles at 250ms (~4/s), pauses while hidden, and resumes when visible
PASS tracks worker states (idle/warming/running/paused/stopped), aggregates, bestQualityPct, Pause freeze, and Clear
PASS caps recentMatches strip at last 5 deduplicated matches
EXIT:0
```

### 3. `./node_modules/.bin/tsc --noEmit; echo EXIT:$?`
```text
EXIT:0
```

### 4. `./node_modules/.bin/eslint .; echo EXIT:$?`
```text
EXIT:0
```
