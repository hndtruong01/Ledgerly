# Vanity Worker Cards UI Report (`2026-12-07T15-43-18Z`)

## Overview
- Replaced the long vertical row list in `components/vault/vanity-activity-log.tsx` with responsive per-worker cards (`components/vault/vanity-worker-card.tsx`) wired through `components/vault/use-vanity-worker-log.ts` and `components/vault/vanity-panel.tsx`:
  - **Top bar & 4 stat tiles**: `Seeds / s`, `Addr / s`, `Best Match`, and `Near-Misses`, alongside formatted `Elapsed` time, `Pause`/`Resume`, and `Clear`.
  - **Card grid**: `grid-cols-2 md:grid-cols-4` (2 columns on phone, 4 on desktop). Each card displays worker ID (`W1`–`WN`), state dot (`idle`, `warming`, `running`, `paused`, `stopped`), speed (`addr/s`), tries, best-quality bar (`motion-safe:transition-[width] motion-reduce:transition-none`), and the last event on a single truncated line (`truncate whitespace-nowrap`, zero horizontal scroll).
  - **Single-open inline expansion**: Tapping a card expands up to its last 20 events inline, one worker open at a time.
  - **Recent matches strip**: Displays up to the last 5 real matches linking to `#vanity-results-section` (`VanityResultsList`).
  - **Memoization & reduced motion**: `React.memo(VanityWorkerCardInner, areWorkerCardPropsEqual)` skips unaffected cards when snapshots update at 4Hz; animations use `motion-safe:` / `motion-reduce:` Tailwind modifiers.
  - **File sizes**: `use-vanity-worker-log.ts` (113 lines), `vanity-worker-card.tsx` (134 lines), `vanity-activity-log.tsx` (138 lines), `vanity-panel.tsx` (293 lines, reduced from 300). Removed obsolete `components/vault/vanity-activity-log-row.tsx`.

## Repository Diff (`git diff --stat` / Unified Diffs)
Note: Workspace `/app/applet` has no `.git` repository (`git diff --stat` unavailable); literal file summary and diffs against pre-change backups follow.

Changed / Added / Removed files:
- Added: `components/vault/use-vanity-worker-log.ts` (113 lines)
- Added: `components/vault/vanity-worker-card.tsx` (134 lines)
- Added: `scripts/test-vanity-worker-cards-render.tsx` (158 lines)
- Modified: `components/vault/vanity-activity-log.tsx` (143 -> 138 lines)
- Modified: `components/vault/vanity-panel.tsx` (300 -> 293 lines)
- Deleted: `components/vault/vanity-activity-log-row.tsx` (-130 lines)

```diff
--- /tmp/orig_m3_backup/components/vault/vanity-panel.tsx	2026-12-07 15:39:29.961349359 +0000
+++ components/vault/vanity-panel.tsx	2026-12-07 15:40:25.914977514 +0000
@@ -5,7 +5,7 @@
 import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'
 import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
 import { LowSpecialnessAutoSavePauseModal, StorageLimitBanner } from '@/components/vault/storage-limit-banner'
-import { VanityActivityLog, type VanityActivityLogLine } from '@/components/vault/vanity-activity-log'
+import { VanityActivityLog } from '@/components/vault/vanity-activity-log'
...
@@ -21,6 +21,7 @@
 import { useVanityAutostart } from '@/components/vault/use-vanity-autostart'
 import { useVanityAutoSave } from '@/components/vault/use-vanity-auto-save'
 import { useVanitySharedPlan } from '@/components/vault/use-vanity-shared-plan'
+import { useVanityWorkerLog } from '@/components/vault/use-vanity-worker-log'
...
@@ -114,9 +114,8 @@
   const handleStopAll = useCallback((): void => {
     statusRef.current = 'stopped'; wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; setHasPendingChanges(false)
     benchRef.current?.cancel(); benchRef.current = null; setIsBenchmarking(false); poolRef.current?.stop(); poolRef.current = null
-    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
-    void autoSave.flushAll()
-  }, [autoSave])
+    workerLog.stopRunLog(); void autoSave.flushAll()
+  }, [autoSave, workerLog])
...
@@ -258,12 +252,12 @@
-      {status === 'running' && <VanityActivityLog lines={logLines} bestMatch={bestMatch} workerAttemptsPerSec={workerSpeed} seedsPerSec={seedsPerSec} generationMode={generationMode} workerCount={workerCount} perWorkerSpeeds={perWorkerSpeeds} elapsedMs={elapsedMs} nearMissCount={nearMissCount} isLogPaused={isLogPaused} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; setLogLines([]); setBestMatch(null); setNearMissCount(0) }} />}
+      {status === 'running' && <VanityActivityLog snapshot={workerLog.snapshot} onTogglePauseLog={workerLog.togglePauseLog} onClearLog={workerLog.clearLog} onJumpToResults={() => handleJumpToSection('results')} />}
```

## Checksums (`sha256sum`)
```
9616eb8ead1efa7b0952f20575ad3d18fa5dc90df8bc2ee5f01b0aaf6db31411  components/vault/use-vanity-worker-log.ts
f29682f510fcf7211ac02c96801c1314d15a097f68180eb97ddd9d1ff1d01710  components/vault/vanity-worker-card.tsx
3a1b1368ecd0e60539bad03da66f66b7aa59aef5199f1365dc921ac2d064002d  components/vault/vanity-activity-log.tsx
54642050eed5bc9b7a676744d3f857b1639b921ab080edbc4124a3764b8a630a  components/vault/vanity-panel.tsx
034c33a78cfc5bb81b6d784bb847a5d48fca832886fd4e4d0c58cfcd756df262  scripts/test-vanity-worker-cards-render.tsx
```

## Render-Count Measurement (8 Workers at 4 Updates/s)
```
$ bun run scripts/test-vanity-worker-cards-render.tsx; echo EXIT:$?
PASS initial 8-worker mount renders 8 cards (8)
PASS tick 1 (250ms): only W1 re-rendered (1), 0 sibling re-renders (0)
PASS tick 2 (250ms): only W2 re-rendered (1), 0 sibling re-renders (0)
PASS tick 3 (250ms): only W3 re-rendered (1), 0 sibling re-renders (0)
PASS tick 4 (250ms): only W4 re-rendered (1), 0 sibling re-renders (0)
PASS tick 5 (250ms): only W5 re-rendered (1), 0 sibling re-renders (0)
PASS tick 6 (250ms): only W6 re-rendered (1), 0 sibling re-renders (0)
PASS tick 7 (250ms): only W7 re-rendered (1), 0 sibling re-renders (0)
PASS tick 8 (250ms): only W8 re-rendered (1), 0 sibling re-renders (0)
MEASURE workers=8 rate_hz=4 duration_s=2 snapshot_commits=8 memoized_card_renders=8 unmemoized_baseline=64 savings_pct=88 expand_1_renders=1 expand_switch_renders=2
PASS single-open accordion re-renders only toggled cards (1 on open, 2 on switch)
EXIT:0
```

## Verification Command Outputs

### 1. TypeScript Check
```
$ npx tsc --noEmit; echo EXIT:$?
EXIT:0
```

### 2. ESLint Check
```
$ npx eslint .; echo EXIT:$?
EXIT:0
```
