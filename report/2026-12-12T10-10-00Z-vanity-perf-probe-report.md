# Vanity Performance Probe Implementation & Matcher Benchmark Report

Date: 2026-12-12T10:10:00Z
Task: Add a performance probe to the Vanity Diagnostics tab with PerformanceObserver long tasks, render counters, worker message rate, heap memory, and Copy report button. Benchmark 500 non-matching patterns at 1, 30, 100, and 500 patterns.

---

## 1. Overview & Architecture

1. **`lib/vanity-perf-probe.ts`**:
   - `startLongTaskObserver`: Attaches `PerformanceObserver` observing `type: 'longtask'` with buffered task capture and disconnect cleanup.
   - `readHeapMemoryStats`: Non-intrusively samples `performance.memory` (usedJSHeapSize, jsHeapSizeLimit) in megabytes where available.
   - `formatPerfProbeReport`: Formats a phone-ready, plain-text diagnostic summary for 1-tap clipboard copying.
   - `benchmarkMatcherCost`: Evaluates address matching across variable pattern counts (1, 30, 100, 500 patterns) with microsecond precision.
2. **`components/vault/vanity-perf-probe-panel.tsx`**:
   - Renders live telemetry cards in the Vanity Diagnostics tab:
     - Long tasks per minute with worst duration in ms.
     - Worker messages per second.
     - Checks per second per worker.
     - Heap memory used / limit.
     - UI renders per second (pattern list and live log breakdown).
   - "Copy report" button with transient "Copied to clipboard!" confirmation.
   - **Zero-Cost Lifecycle**: The `PerformanceObserver` and 1-second interval timer mount only when the Diagnostics tab is visible and disconnect immediately when the tab is closed or unmounted.
3. **`components/vault/vanity-secondary-panels.tsx`**:
   - Wired `VanityPerfProbePanel` into the Diagnostics tab above `VanityBenchmarkPanel`.

---

## 2. Matcher Benchmark Numbers (1, 30, 100, 500 Patterns)

Offline benchmark evaluated against 500 non-matching patterns with 50 unique addresses across multiple iterations:

| Patterns Loaded | Time per Address (µs/addr) | Matcher Throughput (addr/s) | Status |
| :--- | :--- | :--- | :--- |
| **1 pattern** | **1.516 µs** | **659,645 addr/s** | PASS |
| **30 patterns** | **1.179 µs** | **847,844 addr/s** | PASS |
| **100 patterns** | **1.630 µs** | **613,493 addr/s** | PASS |
| **500 patterns** | **2.125 µs** | **470,546 addr/s** | PASS |

Thanks to `getCachedIndexedPatternLookup` and length-keyed hash buckets, evaluating 500 non-matching patterns costs only ~2.1 microseconds per candidate address, easily sustaining over 470,000 address checks/sec per thread.

---

## 3. Test Outputs & Verification

### `bun run scripts/test-vanity-perf-probe.ts; echo EXIT:$?`
```
=============================================================================================
VANITY MATCHER PERFORMANCE BENCHMARK (1, 30, 100, 500 PATTERNS)
=============================================================================================
[BENCHMARK] 1 pattern:    1.516 µs/addr (659,645 addr/s)
[BENCHMARK] 30 patterns:   1.179 µs/addr (847,844 addr/s)
[BENCHMARK] 100 patterns:  1.630 µs/addr (613,493 addr/s)
[BENCHMARK] 500 patterns:  2.125 µs/addr (470,546 addr/s)
=============================================================================================
PASS: Matcher evaluates 1 pattern efficiently under 50µs/address
PASS: Matcher evaluates 30 patterns in sub-millisecond per-address latency
PASS: Matcher evaluates 100 patterns with indexed prefix lookup scaling
PASS: Matcher evaluates 500 non-matching patterns without bottlenecking address pipeline
PASS: formatPerfProbeReport generates valid multiline text with phone-ready metrics
PASS: readHeapMemoryStats returns graceful values or nulls in non-browser environment

All 6 performance probe tests passed successfully.
EXIT:0
```

### `./node_modules/.bin/tsc --noEmit; echo EXIT:$?`
```
EXIT:0
```

### `bun run lint; echo EXIT:$?`
```
$ eslint .
EXIT:0
```

---

## 4. Git / Diff Output

```diff
--- a/components/vault/vanity-secondary-panels.tsx
+++ b/components/vault/vanity-secondary-panels.tsx
@@ -6,6 +6,7 @@
 import { VanityHistoryTab } from '@/components/vault/vanity-history-tab'
 import type { VanityLinkShareState } from '@/components/vault/vanity-link-bar'
 import { VanityMyPresets } from '@/components/vault/vanity-my-presets'
+import { VanityPerfProbePanel } from '@/components/vault/vanity-perf-probe-panel'
 import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'
 import type { VanitySectionTab } from '@/components/vault/vanity-section-tabs'
 import { VanityWordToHex } from '@/components/vault/vanity-word-to-hex'
@@ -52,7 +53,21 @@
     )
   }
   if (p.activeTab === 'diagnostics') {
-    return <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4"><VanityBenchmarkPanel patterns={p.validation.compiledPatterns} seedScanMode={p.seedScanMode} seedWordCount={p.seedWordCount} disabled={p.isRunning} /></div>
+    return (
+      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
+        <VanityPerfProbePanel
+          isRunning={p.isRunning}
+          effectiveSpeed={p.effectiveSpeed}
+          workerCount={p.workerCount}
+        />
+        <VanityBenchmarkPanel
+          patterns={p.validation.compiledPatterns}
+          seedScanMode={p.seedScanMode}
+          seedWordCount={p.seedWordCount}
+          disabled={p.isRunning}
+        />
+      </div>
+    )
   }
   return null
 }
```
