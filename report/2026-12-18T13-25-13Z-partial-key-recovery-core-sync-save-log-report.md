# Partial Key Recovery: Core Sync, Batched-Affine Hashing, Match Handling & 4Hz Live Log — 2026-12-18T13-25-13Z

## 1. Summary of Root Causes & Implemented Changes

1. **Worker Core Sync & Batched-Affine Throughput (`5. Key Recovery`)**:
   - **Root Cause**: `usePartialKeyRecovery` previously copied `defaultWorkerCount` only on initial mount (`useState`), ignored live changes to Vanity's top `Workers` control, showed an independent `1–16` shard counter, and derived EVM addresses one-by-one using `viem`'s `privateKeyToAddress()` (`BATCH_SIZE = 512`).
   - **Fix**: Removed the separate shard spinner and bound active shards directly to Vanity's live `workerCount` (honoring saved shard counts only when resuming an incompatible saved-offset run). Upgraded `worker.ts` and `worker-runner.ts` (`BATCH_SIZE = 2048`) to `createTemplateBatchStepper` (`lib/partial-key-recovery/batch-stepper.ts` + `batch-affine-math.ts`), using Montgomery batched modular inversion (`Fp.invertBatch`, up to 256 points/batch) over constant scalar strides and reusable zero-allocation Keccak-256 (`createReusableKeccak256Pub64Hasher`), with fast `uint32` prefix filtering and independent `viem` `privateKeyToAddress` re-verification before emitting matches.
2. **Match Found Handling & Toggle-Aware Single Canonical Save**:
   - **Root Cause**: `lib/partial-key-recovery/pool.ts` called `saveCanonicalWalletRecord` with a silent `catch {}` (violating `lib -> store` layering) AND `components/vault/use-partial-key-recovery.ts` called `saveCanonicalWalletRecord` a second time unconditionally (`actionType: 'manual-save'`), bypassing the live Auto-Save toggle.
   - **Fix**: Removed the duplicate save from `pool.ts` and centralized match persistence in `components/vault/use-partial-key-recovery-matches.ts`, reading Vanity's live Auto-Save toggle (`autoSaveMatches` + `readStoredPref(VANITY_AUTO_SAVE_KEY, false)`) on every match. Matches now save once when Auto-Save is ON (surfacing `Saving…` -> `Saved to Vault` or visible `Not synced` with explicit error + `Retry Save`), or stay strictly in RAM (`Not saved (in memory only)`) with an explicit `Save to Vault` button when Auto-Save is OFF. Target EVM matches stop all shards cleanly; blank-target own-Vault scans record matches while completing all shards.
3. **4Hz Privacy-Safe Live Worker Activity Log**:
   - Added `lib/partial-key-recovery/worker-log-types.ts`, `worker-log.ts`, `components/vault/use-partial-key-recovery-log.ts`, `components/vault/partial-key-recovery-activity-log.tsx`, and memoized `components/vault/partial-key-recovery-worker-card.tsx`.
   - Displays `Elapsed`, `Pause/Resume`, `Clear`, 4 KPI summary tiles (`Active Cores`, `Keys / s`, `Total Tested`, `Matches · ETA`), `Last N matches` jump strip, and per-shard cards (`W1 · Shard #1` etc.) with 20-event collapsible sample drawers showing **only** derived public addresses, shard offsets, and timestamps (zero private keys or blank fills).
4. **Version Bump (`RULES.md` §10)**:
   - Bumped `package.json` `"version"` from `0.1.12` to `0.1.13`.

## 2. Verification Outputs

### `bun run typecheck; echo TYPECHECK_EXIT:$?`
```text
$ tsc --noEmit
TYPECHECK_EXIT:0
```

### `eslint .` (`lint_applet`)
```text
$ eslint .
```
(Exit 0 — zero lint errors or warnings)

### `compile_applet` (`tsc --noEmit && SKIP_NEXT_TYPECHECK=1 next build`)
```text
$ tsc --noEmit && SKIP_NEXT_TYPECHECK=1 next build
Build succeeded - the applet is compiled
```
(Exit 0)

### Partial Key Recovery Test Suites
```text
=== scripts/test-partial-key-recovery-ui.tsx ===
PASS case 1: Partial Key Recovery appears as a dedicated tab outside Vanity pattern list
PASS case 2: 64-slot grid toggles slots blank/fixed, supports paste, inline hex editor, and >=44px/16px mobile ergonomics
PASS case 3: Warning-colored combination/ETA note renders without blocking Start; optional target address field validates cleanly
PASS case 4: Core sync, Live Worker Log card drawer, manual Save to Vault, and 15s ephemeral reveal verified
EXIT:0
=== scripts/test-partial-key-recovery-worker.ts ===
PASS case 1: Equivalence test found planted key '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' at index 52719 matching address 0xfcad0b19bb29d4674531d6f115237e16afce377c
PASS case 2: Worker pool successfully coordinated shards, matched target, and invoked secure callbacks
PASS case 3: Byte-granularity equivalence test found planted key at byte index 50089 matching 0xd7a5908f1c2644811843dbde15d714035c4fd8ce
PASS case 4: Non-adjacent scattered blank pattern enumerated 65536 unique keys across 5 shards with zero duplicates and matched 0xd4dbb4bf4aded937794d57020644efac47d1b8d4
PASS case 5: Own-vault multi-match completed all shards and worker log retained zero private keys
EXIT:0
=== scripts/test-partial-key-recovery.ts ===
PASS case 1: template parsing for nibble and byte granularities validates 64-hex templates and rejects invalid inputs
PASS case 2: deterministic index-to-fill and back round-trips for nibble granularity
PASS case 3: deterministic index-to-fill and back round-trips for byte granularity
PASS case 4: full private key materialization and key-to-index round-trip verified
PASS case 5: no two shards overlap, ranges are contiguous, and total space is fully partitioned
PASS case 6: resumption from saved offset continues from the exact next index without repeat or skip
PASS case 7: combination count formatting and live non-blocking ETA estimation verified
PASS case 8: keys evaluated strictly in memory with zero network or logging
EXIT:0
```

## 3. `git diff --stat` & `sha256sum`

```text
 .../vault/partial-key-recovery-match-card.tsx      |  68 +++++++++---
 components/vault/partial-key-recovery-panel.tsx    |  92 +++++++++-------
 components/vault/use-partial-key-recovery.ts       | 118 +++++++++++++--------
 components/vault/vanity-panel.tsx                  |   6 +-
 components/vault/vanity-secondary-panels.tsx       |   8 +-
 lib/partial-key-recovery/index.ts                  |  23 ++++
 lib/partial-key-recovery/pool.ts                   |  39 +++----
 lib/partial-key-recovery/worker-runner.ts          |  85 ++++++++-------
 lib/partial-key-recovery/worker-types.ts           |   8 ++
 lib/partial-key-recovery/worker.ts                 | 103 ++++++++++--------
 package.json                                       |   2 +-
 scripts/test-partial-key-recovery-ui.tsx           |  13 ++-
 scripts/test-partial-key-recovery-worker.ts        |  47 +++++++-
 13 files changed, 394 insertions(+), 218 deletions(-)
```

```text
3f763fbfeb8afc00187e65b7ee87eeffeb3f02e9c38c62816ae626563598fa15  package.json
aabbe3840e1f464fa1b27264cea1a1178e3f409a30c95b9e125bab0783c6c811  lib/partial-key-recovery/batch-affine-math.ts
6bef2fab6bd4047595d0f4b86563854a0edeafc7abd0be8911c1ec71264f9cb0  lib/partial-key-recovery/batch-stepper.ts
896197fc437693cdac38c2ba11de763bb2fd61e83aa35710af6e95caee37220b  lib/partial-key-recovery/cursor.ts
804793527b14028e147a7e0ee13872f68d9a6394fdab934b10fde5f077b800e5  lib/partial-key-recovery/enumerator.ts
c931b3366b2146b82506edc1661518a81e89fffad708c4bcdaca9d58c2f5cf26  lib/partial-key-recovery/estimates.ts
4098ff7a7c8bd0f543be973d7652e949cc90da7714d584e7b4e8fa96d10a7979  lib/partial-key-recovery/index.ts
5bb52457f251145db9953f5de6a384508fb76bd9c9c057d34a815bd7aa451929  lib/partial-key-recovery/key-template.ts
0321c2c988f43e9d9679b86b008adf84c9c20c3fc60e745e633edc918d9eb82b  lib/partial-key-recovery/pool.ts
76f318da92bf3d776173f4b1108bad45a0685e825294724e5bb82149d68917bc  lib/partial-key-recovery/recovery-types.ts
e3658ed294ce8499791bcd240c8ab063033974d3a4dbdef209fc6f31ac0a85fa  lib/partial-key-recovery/sharding.ts
2c45a5bf16181761aec2574c6b07b0aace7ff1592ce974474b8885db537cab68  lib/partial-key-recovery/storage.ts
f51c762235c2dfc1063dc3906ea1c634ec77da9888efd14dc38855da7e41f87e  lib/partial-key-recovery/worker-log-types.ts
aa87fc731db4613c1e0043c076cf31dab756908404b491b06a24d68bfd975044  lib/partial-key-recovery/worker-log.ts
3296e44b17ace2070e4e0a2aed984c62d806b8a7bd5e8674b2e1fd5917b7f2c6  lib/partial-key-recovery/worker-runner.ts
af00295c430bf844d39a4492b13d590fcc175cc0d791b315cd8fcb2a206d93f6  lib/partial-key-recovery/worker-types.ts
949ab5be68c33ce30d471bbbc0ba8747d79f9f9b72e507c8c2208b444ae7671a  lib/partial-key-recovery/worker.ts
8f75e4da66a355b1da77dcfa9f544bdb340b7f1be6d8c8205295bee26bfe8f29  components/vault/partial-key-recovery-activity-log.tsx
d0870802c683f06b94125cd011446e03d8a4a34d5b075aa15e811bc88fe30f8e  components/vault/partial-key-recovery-grid.tsx
fb91a50c9fea8f6dc1e3fc1947b2e984283fa2190c152202ca68911a1ce2b02c  components/vault/partial-key-recovery-match-card.tsx
a8648a3c5294f534b67e09878f6a191e279d132a0e7c6e831eec8625cf76b7f0  components/vault/partial-key-recovery-panel.tsx
a99f2e769769abcbc432a7e059435d0331748dc97ffbca784dce491f330ccf24  components/vault/partial-key-recovery-progress.tsx
71559036f9d83fb80281d2f04cee69a4d99a8f99464948a9bb5a3cd0934d7a7d  components/vault/partial-key-recovery-shards.tsx
413cc77a9d5807dcdf03a95b094d9aa11dc4c628d8759282326dc6cc42e2970e  components/vault/partial-key-recovery-slot-editor.tsx
ff574d27f4647b2062e9f45c6fed12e95e384c548915a3823f371cfccbe48f4d  components/vault/partial-key-recovery-stats.tsx
1144ce96f51406b1a64292d8b3b29da07545f1ef238599bc44a86491f0d5b5d4  components/vault/partial-key-recovery-worker-card.tsx
0f4ec7a1d880b77757a70f6d59d0249ff18f43628588fd6c26dd672daefa153d  components/vault/use-partial-key-recovery-log.ts
7823ac4511f22d116de399f6b6080ec203fcd514ae0afd87ae8e478a0779c2e5  components/vault/use-partial-key-recovery-matches.ts
8654f76ad9aa735d9576b55f6a70240042ebac9d69fb1828785baa52a382bc44  components/vault/use-partial-key-recovery.ts
992e11296211aaf85bd2b86190fcf38284951e0483bf761a90c20ee5aa9f639e  components/vault/vanity-secondary-panels.tsx
63338b6b89b53b87184d879b4180e27ca2b6f5692b6476c9e7f62c7624b128c2  components/vault/vanity-panel.tsx
46f37d749e303fcac99bd5265cce6241b12bdbb8d6874479d91f13cb587ceeda  scripts/test-partial-key-recovery-ui.tsx
ef4e444b51df6e1ddab54bb077996c280cd15bd21128e36a1921864ef38b8fdc  scripts/test-partial-key-recovery-worker.ts
b82b688dd895ad439f20b80b489a0834089bab9a93b65bdd26da64449150b85a  scripts/test-partial-key-recovery.ts
```

## 4. Full Unified Diff
```diff
diff --git a/components/vault/partial-key-recovery-match-card.tsx b/components/vault/partial-key-recovery-match-card.tsx
index 64fd3d9..f945181 100644
--- a/components/vault/partial-key-recovery-match-card.tsx
+++ b/components/vault/partial-key-recovery-match-card.tsx
@@ -1,29 +1,41 @@
-// components/vault/partial-key-recovery-match-card.tsx — Address-only match card (key never shown inline, 15s ephemeral reveal only)
+// components/vault/partial-key-recovery-match-card.tsx — Address-only match card with live save state, manual Save/Retry, and 15s ephemeral reveal
 'use client'
 
 import React, { useState } from 'react'
-import { Check, CheckCircle2, Copy } from 'lucide-react'
+import { AlertCircle, Check, CheckCircle2, Copy, RefreshCw, Save } from 'lucide-react'
 import { CompactAddressView } from '@/components/vault/compact-address-view'
 import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
+import type { RecoveryMatchSaveState } from '@/lib/partial-key-recovery'
 
 export interface PartialKeyMatchItem {
   readonly id: string
   readonly address: string
   readonly shardIndex: number
   readonly index: string
-  readonly saveState: 'saving' | 'saved' | 'local-only'
+  readonly saveState: RecoveryMatchSaveState
+  readonly saveError?: string
 }
 
 export interface PartialKeyRecoveryMatchCardProps {
-  match: PartialKeyMatchItem
-  onResolveSecret: (matchId: string) => string | null
+  readonly match: PartialKeyMatchItem
+  readonly onResolveSecret: (matchId: string) => string | null
+  readonly onSaveMatch?: (matchId: string) => void
+}
+
+const STATUS_STYLE: Record<RecoveryMatchSaveState, { text: string; colorClass: string }> = {
+  saved: { text: 'Saved to Vault', colorClass: 'text-emerald-300' },
+  saving: { text: 'Saving…', colorClass: 'text-sky-300' },
+  'not-saved': { text: 'Not saved (in memory only)', colorClass: 'text-amber-300' },
+  'not-synced': { text: 'Not synced', colorClass: 'text-rose-400' },
 }
 
 export const PartialKeyRecoveryMatchCard = ({
   match,
   onResolveSecret,
+  onSaveMatch,
 }: PartialKeyRecoveryMatchCardProps): React.ReactElement => {
   const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
+  const st = STATUS_STYLE[match.saveState]
 
   const handleCopyAddress = async (): Promise<void> => {
     try {
@@ -43,22 +55,44 @@ export const PartialKeyRecoveryMatchCard = ({
           <CompactAddressView address={match.address} />
         </div>
 
-        <button
-          type="button"
-          onClick={() => void handleCopyAddress()}
-          className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-700 bg-slate-950 text-xs font-mono text-slate-200 hover:border-emerald-500/50 cursor-pointer whitespace-nowrap"
-        >
-          {copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
-          <span>{copiedAddr ? 'Copied Address' : 'Copy Address'}</span>
-        </button>
+        <div className="flex flex-wrap items-center gap-2">
+          {(match.saveState === 'not-saved' || match.saveState === 'not-synced') && onSaveMatch && (
+            <button
+              type="button"
+              onClick={() => onSaveMatch(match.id)}
+              className={`min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded border text-xs font-mono cursor-pointer whitespace-nowrap shrink-0 ${
+                match.saveState === 'not-synced'
+                  ? 'border-rose-500/50 bg-rose-950/40 text-rose-200 hover:bg-rose-900/40'
+                  : 'border-sky-500/50 bg-sky-950/40 text-sky-200 hover:bg-sky-900/40'
+              }`}
+            >
+              {match.saveState === 'not-synced' ? <RefreshCw className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
+              <span>{match.saveState === 'not-synced' ? 'Retry Save' : 'Save to Vault'}</span>
+            </button>
+          )}
+
+          <button
+            type="button"
+            onClick={() => void handleCopyAddress()}
+            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-700 bg-slate-950 text-xs font-mono text-slate-200 hover:border-emerald-500/50 cursor-pointer whitespace-nowrap shrink-0"
+          >
+            {copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
+            <span>{copiedAddr ? 'Copied Address' : 'Copy Address'}</span>
+          </button>
+        </div>
       </div>
 
+      {match.saveError && match.saveState === 'not-synced' && (
+        <div role="alert" className="flex items-center gap-1.5 text-xs font-mono text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded px-2.5 py-1.5">
+          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
+          <span className="truncate">{match.saveError}</span>
+        </div>
+      )}
+
       <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
         <span>
-          Shard #{match.shardIndex + 1} · Index {match.index} ·{' '}
-          <span className={match.saveState === 'saved' ? 'text-emerald-300' : 'text-amber-300'}>
-            {match.saveState === 'saved' ? 'Saved via secure vault' : match.saveState === 'saving' ? 'Saving…' : 'In memory only'}
-          </span>
+          Shard #{match.shardIndex + 1} · Offset #{match.index} ·{' '}
+          <span className={st.colorClass}>{st.text}</span>
         </span>
 
         <EphemeralSecretReveal
diff --git a/components/vault/partial-key-recovery-panel.tsx b/components/vault/partial-key-recovery-panel.tsx
index cb8e82a..43c2a48 100644
--- a/components/vault/partial-key-recovery-panel.tsx
+++ b/components/vault/partial-key-recovery-panel.tsx
@@ -1,8 +1,9 @@
-// components/vault/partial-key-recovery-panel.tsx — Partial Key Recovery workbench with 64-slot hex grid, progress controls, and 15s match reveal
+// components/vault/partial-key-recovery-panel.tsx — Synced Partial Key Recovery workbench with batched-affine workers and 4Hz Live Worker Activity Log
 'use client'
 
 import React from 'react'
 import { Cpu, KeyRound, ShieldCheck } from 'lucide-react'
+import { PartialKeyRecoveryActivityLog } from '@/components/vault/partial-key-recovery-activity-log'
 import { PartialKeyRecoveryGrid } from '@/components/vault/partial-key-recovery-grid'
 import { PartialKeyRecoveryMatchCard } from '@/components/vault/partial-key-recovery-match-card'
 import { PartialKeyRecoveryProgress } from '@/components/vault/partial-key-recovery-progress'
@@ -11,15 +12,28 @@ import { PartialKeyRecoveryStats } from '@/components/vault/partial-key-recovery
 import { usePartialKeyRecovery } from '@/components/vault/use-partial-key-recovery'
 
 export interface PartialKeyRecoveryPanelProps {
-  defaultWorkerCount?: number
+  readonly defaultWorkerCount?: number
+  readonly autoSaveMatches?: boolean
+  readonly getLiveAutoSaveToggle?: () => boolean
 }
 
 export const PartialKeyRecoveryPanel = ({
   defaultWorkerCount = 4,
+  autoSaveMatches = false,
+  getLiveAutoSaveToggle = () => false,
 }: PartialKeyRecoveryPanelProps): React.ReactElement => {
-  const rec = usePartialKeyRecovery(defaultWorkerCount)
+  const rec = usePartialKeyRecovery({
+    syncedWorkerCount: defaultWorkerCount,
+    autoSaveMatches,
+    getLiveAutoSaveToggle,
+  })
   const isRunningOrPaused = rec.status === 'running' || rec.status === 'paused'
 
+  const handleJumpToMatches = (): void => {
+    const el = typeof document !== 'undefined' ? document.getElementById('pkr-matches-section') : null
+    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
+  }
+
   return (
     <div className="p-3.5 sm:p-5 rounded-lg border border-sky-500/30 bg-slate-950/80 space-y-4 text-slate-200">
       <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
@@ -27,9 +41,15 @@ export const PartialKeyRecoveryPanel = ({
           <KeyRound className="w-4 h-4 text-sky-400 shrink-0" />
           <h2 className="text-sm font-semibold text-slate-100">Partial Key Recovery</h2>
         </div>
-        <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-mono">
-          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
-          <span>In-memory keys · zero network search</span>
+        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
+          <span className="inline-flex items-center gap-1.5 text-emerald-400">
+            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
+            <span>In-memory keys · zero network search</span>
+          </span>
+          <span aria-hidden="true">·</span>
+          <span className={autoSaveMatches ? 'text-emerald-300' : 'text-amber-300'}>
+            Auto-Save {autoSaveMatches ? 'ON' : 'OFF'}
+          </span>
         </div>
       </div>
 
@@ -49,10 +69,10 @@ export const PartialKeyRecoveryPanel = ({
         estimate={rec.estimate}
       />
 
-      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
+      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
         <div className="md:col-span-8 space-y-1">
           <label htmlFor="pkr-target-address" className="block text-xs text-slate-300">
-            Optional Target EVM Address (stops pool on match; blank scans against your saved Vault addresses without bulk-saving candidates)
+            Optional Target EVM Address (stops all cores on match; blank scans your Vault addresses)
           </label>
           <input
             id="pkr-target-address"
@@ -73,37 +93,15 @@ export const PartialKeyRecoveryPanel = ({
         </div>
 
         <div className="md:col-span-4 space-y-1">
-          <label htmlFor="pkr-workers" className="flex items-center gap-1.5 text-xs text-slate-300">
+          <span className="flex items-center gap-1.5 text-xs text-slate-300">
             <Cpu className="w-3.5 h-3.5 text-sky-400" />
-            <span>Worker Shards (1–16)</span>
-          </label>
-          <div className="flex items-center gap-1.5">
-            <button
-              type="button"
-              disabled={isRunningOrPaused || rec.workerCount <= 1}
-              onClick={() => rec.setWorkerCount((c) => Math.max(1, c - 1))}
-              className="min-h-[44px] min-w-[44px] rounded-md border border-slate-800 bg-slate-950 text-slate-200 font-mono text-base hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
-            >
-              −
-            </button>
-            <input
-              id="pkr-workers"
-              type="number"
-              min={1}
-              max={16}
-              disabled={isRunningOrPaused}
-              value={rec.workerCount}
-              onChange={(e) => rec.setWorkerCount(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
-              className="flex-1 min-h-[44px] bg-slate-950 border border-slate-800 rounded-md px-2 text-base text-center font-mono text-slate-100"
-            />
-            <button
-              type="button"
-              disabled={isRunningOrPaused || rec.workerCount >= 16}
-              onClick={() => rec.setWorkerCount((c) => Math.min(16, c + 1))}
-              className="min-h-[44px] min-w-[44px] rounded-md border border-slate-800 bg-slate-950 text-slate-200 font-mono text-base hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
-            >
-              +
-            </button>
+            <span>Vanity Core Sync</span>
+          </span>
+          <div className="min-h-[44px] px-3 py-2 rounded-md border border-slate-800 bg-slate-900/70 flex items-center justify-between text-xs font-mono tabular-nums">
+            <span className="text-slate-200">{rec.workerCount} {rec.workerCount === 1 ? 'core' : 'cores'} · {rec.workerCount} {rec.workerCount === 1 ? 'shard' : 'shards'}</span>
+            <span className="text-sky-300">
+              {rec.resumedWorkers !== null ? `Resumed (${rec.resumedWorkers})` : 'Synced'}
+            </span>
           </div>
         </div>
       </div>
@@ -129,13 +127,25 @@ export const PartialKeyRecoveryPanel = ({
         onClearSaved={rec.clearSaved}
       />
 
+      <PartialKeyRecoveryActivityLog
+        snapshot={rec.workerLog.snapshot}
+        onTogglePauseLog={rec.workerLog.toggleLogPause}
+        onClearLog={rec.workerLog.clearLog}
+        onJumpToMatches={handleJumpToMatches}
+      />
+
       {rec.matches.length > 0 && (
-        <div className="space-y-2">
+        <section id="pkr-matches-section" className="space-y-2 scroll-mt-4">
           <h3 className="text-xs font-semibold text-emerald-300">Recovered Matches ({rec.matches.length})</h3>
           {rec.matches.map((m) => (
-            <PartialKeyRecoveryMatchCard key={m.id} match={m} onResolveSecret={rec.resolveSecret} />
+            <PartialKeyRecoveryMatchCard
+              key={m.id}
+              match={m}
+              onResolveSecret={rec.resolveSecret}
+              onSaveMatch={rec.saveMatchManually}
+            />
           ))}
-        </div>
+        </section>
       )}
 
       <PartialKeyRecoveryShards shards={rec.shards} />
diff --git a/components/vault/use-partial-key-recovery.ts b/components/vault/use-partial-key-recovery.ts
index 982ff94..518de23 100644
--- a/components/vault/use-partial-key-recovery.ts
+++ b/components/vault/use-partial-key-recovery.ts
@@ -1,10 +1,10 @@
-// components/vault/use-partial-key-recovery.ts — Hook managing Web Worker pool execution, memory-only secrets, and offset persistence
+// components/vault/use-partial-key-recovery.ts — Synced Web Worker pool hook with toggle-aware single canonical save and 4Hz activity log
 'use client'
 
 import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
-import type { PartialKeyMatchItem } from '@/components/vault/partial-key-recovery-match-card'
 import type { RecoveryRunStatus } from '@/components/vault/partial-key-recovery-progress'
-import { saveCanonicalWalletRecord } from '@/lib/canonical-wallet-save'
+import { usePartialKeyRecoveryLog } from '@/components/vault/use-partial-key-recovery-log'
+import { usePartialKeyRecoveryMatches } from '@/components/vault/use-partial-key-recovery-matches'
 import {
   clearSavedRecoveryProgress,
   computeSpeedEstimate,
@@ -21,26 +21,34 @@ import {
 import { useWalletStore } from '@/store/wallets'
 
 const SAMPLE_TEMPLATE = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'
-const BASELINE_SPEED_PER_WORKER = 65_000
+const BASELINE_SPEED_PER_WORKER = 250_000
 const UI_PROGRESS_INTERVAL_MS = 250
 
-export const usePartialKeyRecovery = (defaultWorkerCount: number) => {
+export interface UsePartialKeyRecoveryOptions {
+  readonly syncedWorkerCount: number
+  readonly autoSaveMatches: boolean
+  readonly getLiveAutoSaveToggle: () => boolean
+}
+
+export const usePartialKeyRecovery = ({
+  syncedWorkerCount,
+  autoSaveMatches,
+  getLiveAutoSaveToggle,
+}: UsePartialKeyRecoveryOptions) => {
   const wallets = useWalletStore((s) => s.wallets)
   const [template, setTemplate] = useState<string>(SAMPLE_TEMPLATE)
   const [granularity, setGranularity] = useState<KeyGranularity>('nibble')
-  const [workerCount, setWorkerCount] = useState<number>(Math.max(1, Math.min(16, defaultWorkerCount)))
+  const [resumedWorkers, setResumedWorkers] = useState<number | null>(null)
   const [targetAddress, setTargetAddress] = useState<string>('')
   const [status, setStatus] = useState<RecoveryRunStatus>('idle')
   const [testedCount, setTestedCount] = useState<number>(0)
   const [ratePerSec, setRatePerSec] = useState<number>(0)
   const [elapsedMs, setElapsedMs] = useState<number>(0)
   const [evaluatedOffsetCount, setEvaluatedOffsetCount] = useState<bigint>(BigInt(0))
-  const [matches, setMatches] = useState<PartialKeyMatchItem[]>([])
   const [errorMsg, setErrorMsg] = useState<string | null>(null)
   const [savedProgress, setSavedProgress] = useState<PersistedRecoveryProgress | null>(null)
 
   const poolRef = useRef<PartialKeyRecoveryPoolHandle | null>(null)
-  const secretMapRef = useRef<Map<string, string>>(new Map())
   const shardTestedRef = useRef<number[]>([])
   const shardRatesRef = useRef<number[]>([])
   const shardOffsetsRef = useRef<bigint[]>([])
@@ -48,6 +56,9 @@ export const usePartialKeyRecovery = (defaultWorkerCount: number) => {
   const lastUiFlushRef = useRef<number>(0)
   const runStartMsRef = useRef<number>(0)
 
+  const syncedWorkersClamped = Math.max(1, Math.min(16, Math.floor(syncedWorkerCount || 1)))
+  const activeWorkerCount = resumedWorkers ?? syncedWorkersClamped
+
   useEffect(() => { setSavedProgress(loadSavedRecoveryProgress()) }, [])
 
   const parsed = useMemo(() => parseKeyTemplate(template, granularity), [template, granularity])
@@ -67,16 +78,32 @@ export const usePartialKeyRecovery = (defaultWorkerCount: number) => {
     () => wallets.filter((w) => w.address.startsWith('0x')).map((w) => w.address.toLowerCase()),
     [wallets],
   )
-  const effectiveSpeed = ratePerSec > 0 ? ratePerSec : BASELINE_SPEED_PER_WORKER * workerCount
+  const effectiveSpeed = ratePerSec > 0 ? ratePerSec : BASELINE_SPEED_PER_WORKER * activeWorkerCount
   const shards = useMemo(
-    () => (parsed.isValid && parsed.totalCombinations > BigInt(0) ? createRecoveryShards(parsed.totalCombinations, workerCount) : []),
-    [parsed.isValid, parsed.totalCombinations, workerCount],
+    () => (parsed.isValid && parsed.totalCombinations > BigInt(0) ? createRecoveryShards(parsed.totalCombinations, activeWorkerCount) : []),
+    [parsed.isValid, parsed.totalCombinations, activeWorkerCount],
   )
   const estimate = useMemo(
     () => (parsed.isValid ? computeSpeedEstimate(parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed) : null),
     [parsed.isValid, parsed.totalCombinations, evaluatedOffsetCount, effectiveSpeed],
   )
 
+  const workerLog = usePartialKeyRecoveryLog(shards, parsed.totalCombinations)
+  const { syncIdleShards, startRunLog, pushShardProgress, recordMatchLog, updateMatchSaveLogState, setRunLogStatus } = workerLog
+
+  const matchStore = usePartialKeyRecoveryMatches({
+    getLiveAutoSaveToggle,
+    recordMatchLog,
+    updateMatchSaveLogState,
+  })
+  const { clearSecretsMemory, handleDiscoveredMatch, resetMatchesForRun } = matchStore
+
+  useEffect(() => {
+    if (status === 'idle' || status === 'stopped' || status === 'finished') {
+      syncIdleShards(shards, parsed.totalCombinations)
+    }
+  }, [status, shards, parsed.totalCombinations, syncIdleShards])
+
   const persistOffsets = useCallback((nextStatus: 'paused' | 'stopped', testedTotal: number): void => {
     if (!parsed.isValid || !templateSig || shardOffsetsRef.current.length === 0) return
     const payload: PersistedRecoveryProgress = {
@@ -88,17 +115,14 @@ export const usePartialKeyRecovery = (defaultWorkerCount: number) => {
     saveRecoveryProgress(payload); setSavedProgress(payload)
   }, [parsed.isValid, parsed.totalCombinations, templateSig, granularity])
 
-  useEffect(() => {
-    const secrets = secretMapRef.current
-    return () => { poolRef.current?.stop(); poolRef.current = null; secrets.clear() }
-  }, [])
+  useEffect(() => () => { poolRef.current?.stop(); poolRef.current = null; clearSecretsMemory() }, [clearSecretsMemory])
 
   const launchPool = useCallback((resumeSaved: boolean): void => {
     if (!parsed.isValid || isTargetInvalid) return
     poolRef.current?.stop(); setErrorMsg(null)
-    if (!resumeSaved) { secretMapRef.current.clear(); setMatches([]) }
-    const activeWc = resumeSaved && matchingSaved ? matchingSaved.workerCount : workerCount
-    if (resumeSaved && matchingSaved) setWorkerCount(matchingSaved.workerCount)
+    if (!resumeSaved) { resetMatchesForRun(); setResumedWorkers(null) }
+    const activeWc = resumeSaved && matchingSaved ? matchingSaved.workerCount : syncedWorkersClamped
+    if (resumeSaved && matchingSaved) setResumedWorkers(matchingSaved.workerCount)
 
     const initialShards = createRecoveryShards(parsed.totalCombinations, activeWc)
     const resumeOffsets = resumeSaved && matchingSaved
@@ -111,63 +135,63 @@ export const usePartialKeyRecovery = (defaultWorkerCount: number) => {
     runStartMsRef.current = Date.now() - (resumeSaved && matchingSaved ? matchingSaved.elapsedMs : 0)
     lastUiFlushRef.current = 0
     setTestedCount(baseTestedRef.current); setRatePerSec(0); setStatus('running')
+    startRunLog(initialShards, parsed.totalCombinations)
 
     const normTarget = targetTrimmed ? (targetTrimmed.startsWith('0x') ? targetTrimmed : `0x${targetTrimmed}`).toLowerCase() : undefined
     poolRef.current = startPartialKeyRecoveryPool({
       template: parsed.normalizedTemplate, granularity, workerCount: activeWc,
       targetAddress: normTarget, matchAddresses: normTarget ? undefined : ownEvmAddresses, savedOffsets: resumeOffsets,
-      onProgress: (shardIdx, sTested, offset, rate) => {
+      onProgress: (shardIdx, sTested, offset, rate, latestSample) => {
         shardTestedRef.current[shardIdx] = sTested; shardRatesRef.current[shardIdx] = rate; shardOffsetsRef.current[shardIdx] = offset
-        const now = performance.now()
-        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
-        lastUiFlushRef.current = now
         const sumTested = baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0)
+        const totalRate = shardRatesRef.current.reduce((a, b) => a + b, 0)
+        const curElapsed = Date.now() - runStartMsRef.current
         const completed = initialShards.reduce((acc, sh, i) => {
           const cur = shardOffsetsRef.current[i] ?? sh.startIndex
           return acc + (cur > sh.startIndex ? cur - sh.startIndex : BigInt(0))
         }, BigInt(0))
-        setTestedCount(sumTested); setRatePerSec(shardRatesRef.current.reduce((a, b) => a + b, 0))
-        setElapsedMs(Date.now() - runStartMsRef.current); setEvaluatedOffsetCount(completed); persistOffsets('paused', sumTested)
-      },
-      onMatch: (shardIdx, foundKey, derivedAddress, index) => {
-        const id = `pkr-${shardIdx}-${index.toString()}-${Date.now()}`
-        const hexKey = foundKey.startsWith('0x') ? foundKey : `0x${foundKey}`
-        secretMapRef.current.set(id, hexKey)
-        setMatches((prev) => [{ id, address: derivedAddress, shardIndex: shardIdx, index: index.toString(), saveState: 'saving' }, ...prev])
-        void saveCanonicalWalletRecord({
-          label: `Recovered Key #${shardIdx + 1}`, chain: 'ethereum', chainFamily: 'evm', address: derivedAddress,
-          type: 'key', privateKey: hexKey, derivationPath: 'partial-key-recovery', actionType: 'manual-save', skipRemoteSync: false,
-        })
-          .then(() => setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, saveState: 'saved' } : m))))
-          .catch(() => setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, saveState: 'local-only' } : m))))
+        const est = computeSpeedEstimate(parsed.totalCombinations, completed, totalRate > 0 ? totalRate : effectiveSpeed)
+        pushShardProgress(shardIdx, sTested, offset, rate, {
+          totalTested: sumTested, keysPerSec: totalRate, elapsedMs: curElapsed, etaSeconds: est.estimatedSeconds,
+        }, latestSample)
+
+        const now = performance.now()
+        if (now - lastUiFlushRef.current < UI_PROGRESS_INTERVAL_MS) return
+        lastUiFlushRef.current = now
+        setTestedCount(sumTested); setRatePerSec(totalRate); setElapsedMs(curElapsed)
+        setEvaluatedOffsetCount(completed); persistOffsets('paused', sumTested)
       },
+      onMatch: handleDiscoveredMatch,
       onFinished: (found) => {
         setTestedCount(baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
+        setRatePerSec(shardRatesRef.current.reduce((a, b) => a + b, 0))
         setElapsedMs(Date.now() - runStartMsRef.current)
         if (!found) setEvaluatedOffsetCount(parsed.totalCombinations)
-        setStatus('finished'); clearSavedRecoveryProgress(); setSavedProgress(null)
+        setResumedWorkers(null); setStatus('finished'); setRunLogStatus('finished')
+        clearSavedRecoveryProgress(); setSavedProgress(null)
       },
-      onError: (msg) => { setErrorMsg(msg); setStatus('stopped') },
+      onError: (msg) => { setResumedWorkers(null); setErrorMsg(msg); setStatus('stopped'); setRunLogStatus('stopped') },
     })
-  }, [parsed, isTargetInvalid, matchingSaved, workerCount, targetTrimmed, granularity, ownEvmAddresses, persistOffsets])
+  }, [parsed, isTargetInvalid, matchingSaved, syncedWorkersClamped, targetTrimmed, granularity, ownEvmAddresses, persistOffsets, startRunLog, pushShardProgress, handleDiscoveredMatch, setRunLogStatus, resetMatchesForRun, effectiveSpeed])
 
   const handlePause = (): void => {
-    poolRef.current?.pause(); setStatus('paused')
+    poolRef.current?.pause(); setStatus('paused'); setRunLogStatus('paused')
     shardOffsetsRef.current = poolRef.current?.getCurrentOffsets() ?? shardOffsetsRef.current
     persistOffsets('paused', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
   }
-  const handleResume = (): void => { poolRef.current?.resume(); setStatus('running') }
+  const handleResume = (): void => { poolRef.current?.resume(); setStatus('running'); setRunLogStatus('running') }
   const handleCancel = (): void => {
-    poolRef.current?.stop(); poolRef.current = null; setStatus('stopped')
+    poolRef.current?.stop(); poolRef.current = null; setResumedWorkers(null); setStatus('stopped'); setRunLogStatus('stopped')
     persistOffsets('stopped', baseTestedRef.current + shardTestedRef.current.reduce((a, b) => a + b, 0))
   }
-  const resolveSecret = useCallback((id: string): string | null => secretMapRef.current.get(id) ?? null, [])
-  const clearSaved = (): void => { clearSavedRecoveryProgress(); setSavedProgress(null) }
+  const clearSaved = (): void => { setResumedWorkers(null); clearSavedRecoveryProgress(); setSavedProgress(null) }
 
   return {
-    template, setTemplate, granularity, setGranularity, workerCount, setWorkerCount,
+    template, setTemplate, granularity, setGranularity, workerCount: activeWorkerCount,
+    syncedWorkersCount: syncedWorkersClamped, autoSaveMatches, resumedWorkers,
     targetAddress, setTargetAddress, isTargetInvalid, status, testedCount, ratePerSec,
-    elapsedMs, evaluatedOffsetCount, matches, errorMsg, parsed, shards, estimate,
-    matchingSaved, launchPool, handlePause, handleResume, handleCancel, resolveSecret, clearSaved,
+    elapsedMs, evaluatedOffsetCount, matches: matchStore.matches, errorMsg, parsed, shards, estimate,
+    matchingSaved, launchPool, handlePause, handleResume, handleCancel,
+    resolveSecret: matchStore.resolveSecret, saveMatchManually: matchStore.saveMatchManually, clearSaved, workerLog,
   }
 }
diff --git a/components/vault/vanity-panel.tsx b/components/vault/vanity-panel.tsx
index 2975418..3e6017f 100644
--- a/components/vault/vanity-panel.tsx
+++ b/components/vault/vanity-panel.tsx
@@ -24,7 +24,7 @@ import { useVanityAutoSave } from '@/components/vault/use-vanity-auto-save'
 import { useVanitySharedPlan } from '@/components/vault/use-vanity-shared-plan'
 import { useVanityWorkerLog } from '@/components/vault/use-vanity-worker-log'
 import { setVanityRunActive } from '@/lib/app-runtime-guard'
-import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, readCurrentHeapUsageMb, readRollingBufferCap, VANITY_AUTO_SAVE_KEY, writeStoredPref } from '@/lib/autostart-manager'
+import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, readCurrentHeapUsageMb, readRollingBufferCap, readStoredPref, VANITY_AUTO_SAVE_KEY, writeStoredPref } from '@/lib/autostart-manager'
 import { saveMeasuredVanitySpeed } from '@/lib/address-traits/speed-store'
 import type { BulkSaveProgress } from '@/lib/storage-backend'
 import { readStorageManagementConfig } from '@/lib/storage-management'
@@ -99,6 +99,7 @@ export const VanityPanel = (): React.ReactElement => {
     return () => { active = false }
   }, [])
   const autoSave = useVanityAutoSave({ autoSaveMatchesRef, autoSaveQueueRef, bufferCapRef, lowSpecCountRef, lowSpecConfirmedRef, setResults, setHistory, setBulkProgress, setConfirmedSavesCount, setLowSpecialnessCount, setLowSpecialnessModalOpen, setAutoSaveCapped })
+  const readLiveAutoSave = useCallback(() => autoSaveMatchesRef.current && readStoredPref(VANITY_AUTO_SAVE_KEY, false), [])
   const handleToggleAutoSave = (val: boolean): void => { autoSaveMatchesRef.current = val; setAutoSaveMatches(val); writeStoredPref(VANITY_AUTO_SAVE_KEY, val); autoSave.onAutoSaveToggled(val) }
   const applyPatternsChange = useCallback((updater: VanityPatternInput[] | ((prev: VanityPatternInput[]) => VanityPatternInput[]), nextGroups?: VanityTargetGroup[]): void => { markEditedDuringRun(); setPatterns(updater); if (nextGroups !== undefined) setTargetGroups(nextGroups) }, [markEditedDuringRun])
   const showFunnelToSearch = useCallback((msg: string): void => { setChainMode('evm'); setActiveTab('search'); setFunnelNotice(msg); setTimeout(() => setFunnelNotice((cur) => (cur === msg ? null : cur)), 4000) }, [])
@@ -159,7 +160,6 @@ export const VanityPanel = (): React.ReactElement => {
     setPresets((prev) => saveVanityPresets([preset, ...prev.filter((p) => p.id !== preset.id)]))
     setVanitySyncState('syncing'); setSyncNotice('Saving…'); const res = await writeThroughCreatePresetResult(preset); setVanitySyncState(res.ok ? 'synced' : 'offline'); setSyncNotice(res.ok ? `Saved "${preset.name}"` : `Saved locally (${res.error ?? 'MongoDB offline'})`); setTimeout(() => setSyncNotice(null), 4000)
   }
-
   const handleStart = (overridePatterns?: VanityPatternInput[], overrideRunMode?: VanityPlanRunMode, overrideDrop?: boolean, overrideGroups?: VanityTargetGroup[], overrideSeed?: { generationMode?: VanitySecretGenerationMode; seedScanMode?: VanitySeedScanMode; seedWordCount?: VanitySeedWordCount }): void => {
     const activePatterns = overridePatterns ?? patterns, activeGroups = overrideGroups ?? targetGroups, activeValidation = overridePatterns || overrideGroups ? compileVanityConfig({ patterns: activePatterns, targetGroups: activeGroups }) : validation
     const effectiveGen = overrideSeed?.generationMode ?? generationMode, effectiveScan = overrideSeed?.seedScanMode ?? seedScanMode, effectiveWc = overrideSeed?.seedWordCount ?? seedWordCount
@@ -259,7 +259,7 @@ export const VanityPanel = (): React.ReactElement => {
         <VanityStickyDock isRunning={status === 'running'} startDisabled={!validation.valid} hasPendingChanges={hasPendingChanges} patternCount={patterns.length} matchCount={results.length} attempts={attempts} attemptsPerSecond={attemptsPerSecond} activeSection={activeJumpSection} onStart={() => handleStart()} onStop={() => { handleStopAll(); setStatus('stopped') }} onApplyChanges={() => handleStart()} onJumpToSection={handleJumpToSection} onJumpToFound={handleJumpToFound} />
       </div>
       <VanitySecondaryPanels
-        activeTab={activeTab} resetNonce={resetNonce} validation={validation} effectiveSpeed={effectiveSpeed} meanSeconds={meanSeconds} medianSeconds={medianSeconds} isRunning={status === 'running'} patterns={patterns} targetGroups={targetGroups} generationMode={generationMode} seedScanMode={seedScanMode} seedWordCount={seedWordCount} results={results} presets={presets} history={history} shareState={shareState} histSortParam={histSortParam} onChangeHistSortParam={setHistSortParam} syncNotice={syncNotice} workerCount={workerCount} stopMode={stopMode} targetMatches={targetMatches} targetSeconds={targetSeconds} maxRunMinutes={maxRunMinutes} maxAttemptsCap={maxAttemptsCap}
+        activeTab={activeTab} resetNonce={resetNonce} validation={validation} effectiveSpeed={effectiveSpeed} meanSeconds={meanSeconds} medianSeconds={medianSeconds} isRunning={status === 'running'} patterns={patterns} targetGroups={targetGroups} generationMode={generationMode} seedScanMode={seedScanMode} seedWordCount={seedWordCount} results={results} presets={presets} history={history} shareState={shareState} histSortParam={histSortParam} onChangeHistSortParam={setHistSortParam} syncNotice={syncNotice} workerCount={workerCount} autoSaveMatches={autoSaveMatches} getLiveAutoSaveToggle={readLiveAutoSave} stopMode={stopMode} targetMatches={targetMatches} targetSeconds={targetSeconds} maxRunMinutes={maxRunMinutes} maxAttemptsCap={maxAttemptsCap}
         onApplyPatterns={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups)} onAddPatternAndSwitch={handleAddPatternAndSwitch} onSwitchToSearchEvm={() => { setChainMode('evm'); setActiveTab('search') }}
         onFunnelStart={(msg, pats, groups) => { showFunnelToSearch(msg); handleStart(pats, undefined, undefined, groups) }} onStop={handleStopAll} onCreatePreset={(pr) => void handleCreatePreset(pr)}
         onApplyPreset={(pr) => { applyPatternsChange(pr.patterns, pr.targetGroups ?? []); setWorkerCount(pr.workerCount); setStopMode(pr.stopMode); setTargetMatches(pr.targetMatches); setMaxRunMinutes(pr.maxRunMinutes); setMaxAttemptsCap(pr.maxAttemptsCap); if (pr.generationMode) setGenerationMode(pr.generationMode); if (pr.seedScanMode) setSeedScanMode(pr.seedScanMode); setSeedWordCount(pr.seedWordCount ?? VANITY_DEFAULT_SEED_WORD_COUNT); showFunnelToSearch(`Loaded preset "${pr.name}" into Search`) }}
diff --git a/components/vault/vanity-secondary-panels.tsx b/components/vault/vanity-secondary-panels.tsx
index c49ec4f..948a33c 100644
--- a/components/vault/vanity-secondary-panels.tsx
+++ b/components/vault/vanity-secondary-panels.tsx
@@ -23,7 +23,7 @@ export interface VanitySecondaryPanelsProps {
   targetGroups: VanityTargetGroup[]; generationMode: VanityGenerationMode; seedScanMode: VanitySeedScanMode; seedWordCount: VanitySeedWordCount; results: VanityMatchEntry[]
   presets: SavedVanityPreset[]; history: VanityRunHistoryEntry[]; shareState: VanityLinkShareState
   histSortParam: string; onChangeHistSortParam: (s: string) => void; syncNotice: string | null
-  workerCount: number; stopMode: VanityStopMode; targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number
+  workerCount: number; autoSaveMatches: boolean; getLiveAutoSaveToggle: () => boolean; stopMode: VanityStopMode; targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number
   onApplyPatterns: (pats: VanityPatternInput[], groups?: VanityTargetGroup[]) => void
   onAddPatternAndSwitch: (entry: VanityPatternInput, msg: string) => void
   onSwitchToSearchEvm: () => void; onFunnelStart: (msg: string, pats?: VanityPatternInput[], groups?: VanityTargetGroup[], bypass?: boolean) => void
@@ -71,7 +71,11 @@ export const VanitySecondaryPanels = (p: VanitySecondaryPanelsProps): React.Reac
   if (p.activeTab === 'partial-key-recovery') {
     return (
       <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
-        <PartialKeyRecoveryPanel defaultWorkerCount={p.workerCount} />
+        <PartialKeyRecoveryPanel
+          defaultWorkerCount={p.workerCount}
+          autoSaveMatches={p.autoSaveMatches}
+          getLiveAutoSaveToggle={p.getLiveAutoSaveToggle}
+        />
       </div>
     )
   }
diff --git a/lib/partial-key-recovery/index.ts b/lib/partial-key-recovery/index.ts
index 11ef3d6..333055d 100644
--- a/lib/partial-key-recovery/index.ts
+++ b/lib/partial-key-recovery/index.ts
@@ -10,6 +10,7 @@ export type {
 
 export type {
   PartialKeyRecoveryWorkerStartPayload,
+  PartialKeyRecoveryLogSample,
   PartialKeyRecoveryProgressEvent,
   PartialKeyRecoveryMatchEvent,
   PartialKeyRecoveryFinishedEvent,
@@ -65,3 +66,25 @@ export {
   saveRecoveryProgress,
   type PersistedRecoveryProgress,
 } from './storage'
+
+export {
+  buildRecoveryLogSnapshot,
+  clearRecoveryWorkerLog,
+  createRecoveryLogState,
+  flushRecoveryLogIfDue,
+  forceRecoveryLogSnapshot,
+  PKR_LOG_INTERVAL_MS,
+  PKR_LOG_RING_CAPACITY,
+  pushRecoveryShardProgress,
+  recordRecoveryLogMatch,
+  resetRecoveryLogForRun,
+  setRecoveryLogRunStatus,
+  syncIdleRecoveryShards,
+  type RecoveryLogEvent,
+  type RecoveryMatchSaveState,
+  type RecoveryRecentMatchSnapshot,
+  type RecoveryShardCardSnapshot,
+  type RecoveryWorkerCardStatus,
+  type RecoveryWorkerLogSnapshot,
+  type RecoveryWorkerLogState,
+} from './worker-log'
diff --git a/lib/partial-key-recovery/pool.ts b/lib/partial-key-recovery/pool.ts
index 4e51a82..33078cc 100644
--- a/lib/partial-key-recovery/pool.ts
+++ b/lib/partial-key-recovery/pool.ts
@@ -1,11 +1,10 @@
-// lib/partial-key-recovery/pool.ts — Dedicated Web Worker pool orchestrator for sharded Partial Key Recovery
-import { saveCanonicalWalletRecord } from '../canonical-wallet-save'
-import { createRecoveryShards } from './sharding'
+// lib/partial-key-recovery/pool.ts — Pure Web Worker pool orchestrator for sharded Partial Key Recovery (zero store/save side effects)
 import { parseKeyTemplate } from './key-template'
 import type { KeyGranularity, KeyRecoveryShard } from './recovery-types'
+import { createRecoveryShards } from './sharding'
 import type { PartialKeyWorkerCommand } from './worker'
 import { runPartialKeyRecoverySearch } from './worker-runner'
-import type { PartialKeyRecoveryWorkerMessage } from './worker-types'
+import type { PartialKeyRecoveryLogSample, PartialKeyRecoveryWorkerMessage } from './worker-types'
 
 export interface PartialKeyRecoveryPoolOptions {
   readonly template: string
@@ -15,7 +14,13 @@ export interface PartialKeyRecoveryPoolOptions {
   readonly matchAddresses?: readonly string[]
   readonly savedOffsets?: readonly bigint[]
   readonly spawnWorker?: () => Worker
-  readonly onProgress?: (shardIndex: number, tested: number, offset: bigint, rate: number) => void
+  readonly onProgress?: (
+    shardIndex: number,
+    tested: number,
+    offset: bigint,
+    rate: number,
+    latestSample?: PartialKeyRecoveryLogSample,
+  ) => void
   readonly onMatch?: (shardIndex: number, foundKey: string, derivedAddress: string, index: bigint) => void
   readonly onFinished?: (allFound: boolean, totalTested: number) => void
   readonly onError?: (message: string) => void
@@ -77,28 +82,15 @@ export const startPartialKeyRecoveryPool = (
     }
   }
 
-  const handleMessage = (shard: KeyRecoveryShard, idx: number, msg: PartialKeyRecoveryWorkerMessage): void => {
+  const handleMessage = (idx: number, msg: PartialKeyRecoveryWorkerMessage): void => {
     if (isStopped && msg.type !== 'match') return
     if (msg.type === 'progress') {
       activeOffsets[idx] = BigInt(msg.currentOffset)
       shardTested[idx] = msg.testedCount
-      onProgress?.(msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec)
+      onProgress?.(msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec, msg.latestSample)
     } else if (msg.type === 'match') {
       anyFound = true
       activeOffsets[idx] = BigInt(msg.index)
-      try {
-        void saveCanonicalWalletRecord({
-          label: `Recovered Shard #${shard.shardIndex + 1}`,
-          chain: 'ethereum',
-          chainFamily: 'evm',
-          address: msg.derivedAddress,
-          type: 'key',
-          privateKey: msg.foundKey,
-          derivationPath: 'partial-key-recovery',
-          actionType: 'manual-save',
-          skipRemoteSync: false,
-        })
-      } catch { /* ignore in test/offline mode */ }
       onMatch?.(msg.shardIndex, msg.foundKey, msg.derivedAddress, BigInt(msg.index))
       if (targetAddress?.trim()) completeShard(idx, msg.testedCount, true)
     } else if (msg.type === 'finished') {
@@ -114,7 +106,7 @@ export const startPartialKeyRecoveryPool = (
     const worker = spawnWorker ? spawnWorker() : createDefaultWorker()
     if (worker) {
       workers.push(worker)
-      worker.onmessage = (ev: MessageEvent<PartialKeyRecoveryWorkerMessage>) => handleMessage(shard, idx, ev.data)
+      worker.onmessage = (ev: MessageEvent<PartialKeyRecoveryWorkerMessage>) => handleMessage(idx, ev.data)
       worker.onerror = (err: ErrorEvent) => onError?.(err.message || 'Recovery worker failure')
       const cmd: PartialKeyWorkerCommand = {
         type: 'start', template, granularity, shardIndex: shard.shardIndex, totalShards: shard.totalShards,
@@ -126,7 +118,10 @@ export const startPartialKeyRecoveryPool = (
     } else {
       setTimeout(() => {
         if (!isStopped) {
-          runPartialKeyRecoverySearch({ template, granularity, shard, startOffset: startOff, targetAddress }, (m) => handleMessage(shard, idx, m))
+          runPartialKeyRecoverySearch(
+            { template, granularity, shard, startOffset: startOff, targetAddress, matchAddresses },
+            (m) => handleMessage(idx, m),
+          )
         }
       }, 10)
     }
diff --git a/lib/partial-key-recovery/worker-runner.ts b/lib/partial-key-recovery/worker-runner.ts
index c3b7619..ab03a06 100644
--- a/lib/partial-key-recovery/worker-runner.ts
+++ b/lib/partial-key-recovery/worker-runner.ts
@@ -1,10 +1,13 @@
-// lib/partial-key-recovery/worker-runner.ts — Core worker search loop mapping shard indices to keys and deriving addresses
-import { privateKeyToAddress } from 'viem/accounts'
-import { indexToFillIn, materializePrivateKey } from './enumerator'
+// lib/partial-key-recovery/worker-runner.ts — Core batched-affine worker search loop for tests and fallback execution
+import { createTemplateBatchStepper } from './batch-stepper'
 import { parseKeyTemplate } from './key-template'
-import type { PartialKeyRecoveryWorkerStartPayload, PartialKeyRecoveryWorkerMessage } from './worker-types'
+import type {
+  PartialKeyRecoveryLogSample,
+  PartialKeyRecoveryWorkerMessage,
+  PartialKeyRecoveryWorkerStartPayload,
+} from './worker-types'
 
-const BATCH_SIZE = 250
+const BATCH_SIZE = 2048
 const PROGRESS_CADENCE_MS = 250
 
 export const runPartialKeyRecoverySearch = (
@@ -17,18 +20,22 @@ export const runPartialKeyRecoverySearch = (
     return
   }
 
-  const { shard, startOffset, targetAddress } = payload
+  const { shard, startOffset, targetAddress, matchAddresses } = payload
   const normalizedTarget = targetAddress ? targetAddress.trim().toLowerCase() : undefined
+  const stepper = createTemplateBatchStepper(parsed, normalizedTarget, matchAddresses)
 
   let currentOffset = startOffset >= shard.startIndex && startOffset <= shard.endIndex ? startOffset : shard.startIndex
   let testedCount = 0
-  let lastProgressTime = Date.now()
-  let startTime = lastProgressTime
+  const startTime = Date.now()
+  let lastProgressTime = startTime
+  let latestSample: PartialKeyRecoveryLogSample | null = null
 
   const reportProgress = (): void => {
     const now = Date.now()
     const elapsedMs = Math.max(1, now - startTime)
     const ratePerSec = Math.round((testedCount * 1000) / elapsedMs)
+    const sampleToSend = latestSample
+    latestSample = null
     postMessageFn({
       type: 'progress',
       shardIndex: shard.shardIndex,
@@ -36,49 +43,51 @@ export const runPartialKeyRecoverySearch = (
       currentOffset: currentOffset.toString(),
       elapsedMs,
       ratePerSec,
+      ...(sampleToSend ? { latestSample: sampleToSend } : {}),
     })
     lastProgressTime = now
   }
 
   while (currentOffset < shard.endIndex) {
-    const batchLimit = currentOffset + BigInt(BATCH_SIZE) > shard.endIndex ? shard.endIndex : currentOffset + BigInt(BATCH_SIZE)
-
-    while (currentOffset < batchLimit) {
-      const fillIn = indexToFillIn(currentOffset, parsed.slots)
-      const privKey = materializePrivateKey(parsed.normalizedTemplate, parsed.slots, fillIn)
-      const cleanHex = privKey.startsWith('0x') ? privKey.slice(2) : privKey
-      const privKeyHex: `0x${string}` = `0x${cleanHex}`
-      const derivedAddr = privateKeyToAddress(privKeyHex).toLowerCase()
-
+    let emittedStopMatch = false
+    const res = stepper.stepSlice(currentOffset, shard.endIndex, BATCH_SIZE, (hit) => {
       testedCount += 1
-      currentOffset += BigInt(1)
+      emittedStopMatch = Boolean(normalizedTarget)
+      postMessageFn({
+        type: 'match',
+        shardIndex: shard.shardIndex,
+        foundKey: hit.privateKey,
+        derivedAddress: hit.address,
+        index: hit.index.toString(),
+        testedCount,
+      })
+    })
 
-      if (normalizedTarget && derivedAddr === normalizedTarget) {
-        postMessageFn({
-          type: 'match',
-          shardIndex: shard.shardIndex,
-          foundKey: privKey,
-          derivedAddress: derivedAddr,
-          index: (currentOffset - BigInt(1)).toString(),
-          testedCount,
-        })
-        postMessageFn({
-          type: 'finished',
-          shardIndex: shard.shardIndex,
-          testedCount,
-          finalOffset: currentOffset.toString(),
-          found: true,
-        })
-        return
-      }
+    const uncounted = res.stepsDone - (emittedStopMatch ? 1 : 0)
+    if (uncounted > 0) testedCount += uncounted
+    currentOffset = res.nextOffset
+    if (res.latestAddress && res.latestIndex !== null) {
+      latestSample = { address: res.latestAddress, offset: res.latestIndex.toString(), timeMs: Date.now() }
     }
 
-    const now = Date.now()
-    if (now - lastProgressTime >= PROGRESS_CADENCE_MS) {
+    if (res.stoppedOnTarget) {
+      reportProgress()
+      postMessageFn({
+        type: 'finished',
+        shardIndex: shard.shardIndex,
+        testedCount,
+        finalOffset: currentOffset.toString(),
+        found: true,
+      })
+      return
+    }
+
+    if (Date.now() - lastProgressTime >= PROGRESS_CADENCE_MS) {
       reportProgress()
     }
   }
 
+  reportProgress()
   postMessageFn({
     type: 'finished',
     shardIndex: shard.shardIndex,
diff --git a/lib/partial-key-recovery/worker-types.ts b/lib/partial-key-recovery/worker-types.ts
index 5f16296..fc1e65a 100644
--- a/lib/partial-key-recovery/worker-types.ts
+++ b/lib/partial-key-recovery/worker-types.ts
@@ -7,9 +7,16 @@ export interface PartialKeyRecoveryWorkerStartPayload {
   readonly shard: KeyRecoveryShard
   readonly startOffset: bigint
   readonly targetAddress?: string
+  readonly matchAddresses?: readonly string[]
   readonly chainFamily?: 'evm' | 'secp256k1'
 }
 
+export interface PartialKeyRecoveryLogSample {
+  readonly address: string
+  readonly offset: string
+  readonly timeMs: number
+}
+
 export interface PartialKeyRecoveryProgressEvent {
   readonly type: 'progress'
   readonly shardIndex: number
@@ -17,6 +24,7 @@ export interface PartialKeyRecoveryProgressEvent {
   readonly currentOffset: string
   readonly elapsedMs: number
   readonly ratePerSec: number
+  readonly latestSample?: PartialKeyRecoveryLogSample
 }
 
 export interface PartialKeyRecoveryMatchEvent {
diff --git a/lib/partial-key-recovery/worker.ts b/lib/partial-key-recovery/worker.ts
index bbf42dc..f6affb2 100644
--- a/lib/partial-key-recovery/worker.ts
+++ b/lib/partial-key-recovery/worker.ts
@@ -1,11 +1,10 @@
-// lib/partial-key-recovery/worker.ts — Dedicated Web Worker for sharded combinadic Partial Key Recovery (250ms batching & pause/resume)
-import { privateKeyToAddress } from 'viem/accounts'
-import { indexToFillIn, materializePrivateKey } from './enumerator'
+// lib/partial-key-recovery/worker.ts — Dedicated Web Worker for batched-affine Partial Key Recovery (250ms progress + safe address samples)
+import { createTemplateBatchStepper } from './batch-stepper'
 import { parseKeyTemplate } from './key-template'
 import type { KeyGranularity } from './recovery-types'
-import type { PartialKeyRecoveryWorkerMessage } from './worker-types'
+import type { PartialKeyRecoveryLogSample, PartialKeyRecoveryWorkerMessage } from './worker-types'
 
-const BATCH_SIZE = 512
+const BATCH_SIZE = 2048
 const PROGRESS_INTERVAL_MS = 250
 const MAX_MESSAGES_PER_SEC_CAP = 8
 
@@ -41,11 +40,8 @@ let pauseStartedMs = 0
 let lastProgressMs = 0
 let msgWindowStartMs = 0
 let msgWindowCount = 0
-let parsedRef: ReturnType<typeof parseKeyTemplate> | null = null
-let normalizedTarget: string | undefined
-let matchSet = new Set<string>()
-
-const toHex = (rawHex: string): `0x${string}` => `0x${rawHex.startsWith('0x') ? rawHex.slice(2) : rawHex}`
+let stepperRef: ReturnType<typeof createTemplateBatchStepper> | null = null
+let latestSample: PartialKeyRecoveryLogSample | null = null
 
 const emit = (msg: PartialKeyRecoveryWorkerMessage): void => {
   const now = performance.now()
@@ -62,7 +58,17 @@ const emitProgress = (): void => {
   const now = performance.now()
   const elapsedMs = Math.max(1, Math.round(now - startTimeMs - pausedAccumMs))
   const ratePerSec = Math.round((testedCount * 1000) / elapsedMs)
-  emit({ type: 'progress', shardIndex, testedCount, currentOffset: currentOffset.toString(), elapsedMs, ratePerSec })
+  const sampleToSend = latestSample
+  latestSample = null
+  emit({
+    type: 'progress',
+    shardIndex,
+    testedCount,
+    currentOffset: currentOffset.toString(),
+    elapsedMs,
+    ratePerSec,
+    ...(sampleToSend ? { latestSample: sampleToSend } : {}),
+  })
   lastProgressMs = now
 }
 
@@ -71,39 +77,47 @@ const clearLoop = (): void => {
 }
 
 const runBatch = (): void => {
-  if (!isRunning || isPaused || !parsedRef || !parsedRef.isValid) return
-  const batchTarget = currentOffset + BigInt(BATCH_SIZE)
-  const batchEnd = batchTarget > endIndex ? endIndex : batchTarget
-
-  while (currentOffset < batchEnd) {
-    const fillIn = indexToFillIn(currentOffset, parsedRef.slots)
-    const privKey = materializePrivateKey(parsedRef.normalizedTemplate, parsedRef.slots, fillIn)
-    const derivedAddr = privateKeyToAddress(toHex(privKey)).toLowerCase()
-    const testedIdx = currentOffset
-    testedCount += 1
-    currentOffset += BigInt(1)
-
-    const hitTarget = Boolean(normalizedTarget && derivedAddr === normalizedTarget)
-    const hitOwnWallet = !normalizedTarget && matchSet.has(derivedAddr)
-    if (hitTarget || hitOwnWallet) {
-      emit({ type: 'match', shardIndex, foundKey: privKey, derivedAddress: derivedAddr, index: testedIdx.toString(), testedCount })
-      if (hitTarget) {
-        isRunning = false
-        emit({ type: 'finished', shardIndex, testedCount, finalOffset: currentOffset.toString(), found: true })
-        return
-      }
+  if (!isRunning || isPaused || !stepperRef) return
+  try {
+    const res = stepperRef.stepSlice(currentOffset, endIndex, BATCH_SIZE, (hit) => {
+      testedCount += 1
+      emit({
+        type: 'match',
+        shardIndex,
+        foundKey: hit.privateKey,
+        derivedAddress: hit.address,
+        index: hit.index.toString(),
+        testedCount,
+      })
+    })
+
+    const uncountedSteps = res.stepsDone - (res.stoppedOnTarget ? 1 : 0)
+    if (uncountedSteps > 0) testedCount += uncountedSteps
+    currentOffset = res.nextOffset
+    if (res.latestAddress && res.latestIndex !== null) {
+      latestSample = { address: res.latestAddress, offset: res.latestIndex.toString(), timeMs: Date.now() }
     }
-  }
 
-  if (currentOffset >= endIndex) {
+    if (res.stoppedOnTarget) {
+      isRunning = false
+      emitProgress()
+      emit({ type: 'finished', shardIndex, testedCount, finalOffset: currentOffset.toString(), found: true })
+      return
+    }
+
+    if (currentOffset >= endIndex) {
+      isRunning = false
+      emitProgress()
+      emit({ type: 'finished', shardIndex, testedCount, finalOffset: currentOffset.toString(), found: false })
+      return
+    }
+
+    if (performance.now() - lastProgressMs >= PROGRESS_INTERVAL_MS) emitProgress()
+    if (isRunning && !isPaused) loopTimer = setTimeout(runBatch, 0)
+  } catch (err: unknown) {
     isRunning = false
-    emitProgress()
-    emit({ type: 'finished', shardIndex, testedCount, finalOffset: currentOffset.toString(), found: false })
-    return
+    emit({ type: 'error', message: err instanceof Error ? err.message : 'Recovery worker step failed' })
   }
-
-  if (performance.now() - lastProgressMs >= PROGRESS_INTERVAL_MS) emitProgress()
-  if (isRunning && !isPaused) loopTimer = setTimeout(runBatch, 0)
 }
 
 globalThis.onmessage = (e: MessageEvent<PartialKeyWorkerCommand>): void => {
@@ -120,18 +134,19 @@ globalThis.onmessage = (e: MessageEvent<PartialKeyWorkerCommand>): void => {
     if (pauseStartedMs > 0) { pausedAccumMs += Math.max(0, performance.now() - pauseStartedMs); pauseStartedMs = 0 }
     isPaused = false; lastProgressMs = performance.now(); runBatch(); return
   }
+
   clearLoop()
   const parsed = parseKeyTemplate(cmd.template, cmd.granularity)
   if (!parsed.isValid) { emit({ type: 'error', message: parsed.error ?? 'Invalid template' }); return }
 
-  parsedRef = parsed; shardIndex = cmd.shardIndex
+  shardIndex = cmd.shardIndex
   const startIdx = BigInt(cmd.startIndex)
   endIndex = BigInt(cmd.endIndex)
   const reqOff = BigInt(cmd.startOffset)
   currentOffset = reqOff >= startIdx && reqOff <= endIndex ? reqOff : startIdx
-  normalizedTarget = cmd.targetAddress ? cmd.targetAddress.trim().toLowerCase() : undefined
-  matchSet = new Set((cmd.matchAddresses ?? []).map((a) => a.trim().toLowerCase()))
-  testedCount = 0; pausedAccumMs = 0; pauseStartedMs = 0
+  const normTarget = cmd.targetAddress ? cmd.targetAddress.trim().toLowerCase() : undefined
+  stepperRef = createTemplateBatchStepper(parsed, normTarget, cmd.matchAddresses)
+  testedCount = 0; pausedAccumMs = 0; pauseStartedMs = 0; latestSample = null
   startTimeMs = performance.now(); lastProgressMs = startTimeMs; msgWindowStartMs = startTimeMs; msgWindowCount = 0
   isPaused = false; isRunning = true
 
diff --git a/package.json b/package.json
index 2288f25..ccee72d 100644
--- a/package.json
+++ b/package.json
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.12",
+  "version": "0.1.13",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
diff --git a/scripts/test-partial-key-recovery-ui.tsx b/scripts/test-partial-key-recovery-ui.tsx
index fb6c6e1..cf92340 100644
--- a/scripts/test-partial-key-recovery-ui.tsx
+++ b/scripts/test-partial-key-recovery-ui.tsx
@@ -74,22 +74,31 @@ const run = async (): Promise<void> => {
     assert.ok(host.textContent?.includes('Enter a valid 40-hex 0x EVM address'))
     console.log('PASS case 3: Warning-colored combination/ETA note renders without blocking Start; optional target address field validates cleanly')
 
+    assert.ok(host.textContent?.includes('2 cores · 2 shards'), 'Panel syncs live with Vanity worker count')
+    assert.ok(host.textContent?.includes('Live Worker Activity Log'), 'Live Worker Activity Log renders inside Key Recovery')
+    const w1CardBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('W1') && b.textContent?.includes('Shard #1'))
+    assert.ok(w1CardBtn instanceof HTMLButtonElement, 'W1 shard worker card must render')
+    await act(async () => { w1CardBtn.click() })
+    assert.ok(host.textContent?.includes('Last 0 / 20 samples (W1'), 'Clicking shard worker card opens 20-sample drawer')
+
     await act(async () => {
       root.render(
         <PartialKeyRecoveryMatchCard
-          match={{ id: 'm1', address: PLANTED_ADDR, shardIndex: 0, index: '52719', saveState: 'saved' }}
+          match={{ id: 'm1', address: PLANTED_ADDR, shardIndex: 0, index: '52719', saveState: 'not-saved' }}
           onResolveSecret={() => PLANTED_KEY}
+          onSaveMatch={() => {}}
         />,
       )
     })
     assert.ok(host.textContent?.includes('0xfcad'), 'Address must render on match card')
+    assert.ok(host.textContent?.includes('Save to Vault'), 'Save to Vault button renders when Auto-Save is OFF')
     assert.equal(host.textContent?.includes(PLANTED_KEY.slice(2)), false, 'Private key must NEVER appear inline before reveal')
     const revealBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Reveal Key (15s)'))
     assert.ok(revealBtn instanceof HTMLButtonElement, '15s ephemeral reveal button must exist')
     await act(async () => { revealBtn.click() })
     assert.ok(host.textContent?.includes(PLANTED_KEY), 'Key appears inside ephemeral reveal panel after tap')
     assert.ok(host.textContent?.includes('Hide (15s)'), '15-second countdown timer active')
-    console.log('PASS case 4: Match card displays address only and reveals secret via 15-second ephemeral reveal')
+    console.log('PASS case 4: Core sync, Live Worker Log card drawer, manual Save to Vault, and 15s ephemeral reveal verified')
   } finally {
     await act(async () => { root.unmount() })
     host.remove()
diff --git a/scripts/test-partial-key-recovery-worker.ts b/scripts/test-partial-key-recovery-worker.ts
index 814349b..0e79095 100644
--- a/scripts/test-partial-key-recovery-worker.ts
+++ b/scripts/test-partial-key-recovery-worker.ts
@@ -2,10 +2,15 @@
 import assert from 'node:assert/strict'
 import { privateKeyToAddress } from 'viem/accounts'
 import {
+  clearRecoveryWorkerLog,
+  createRecoveryLogState,
   createRecoveryShards,
   indexToPrivateKey,
   parseKeyTemplate,
   privateKeyToIndex,
+  pushRecoveryShardProgress,
+  recordRecoveryLogMatch,
+  resetRecoveryLogForRun,
   runPartialKeyRecoverySearch,
   startPartialKeyRecoveryPool,
   type PartialKeyRecoveryWorkerMessage,
@@ -74,7 +79,7 @@ const run = async (): Promise<void> => {
     granularity: 'nibble',
     workerCount: 2,
     targetAddress: targetAddr,
-    onMatch: (shardIdx, key, addr) => {
+    onMatch: (_shardIdx, key, addr) => {
       poolMatchCalled = true
       const normKey = key.startsWith('0x') ? key : `0x${key}`
       assert.equal(normKey, targetPrivKey)
@@ -191,6 +196,46 @@ const run = async (): Promise<void> => {
 
   assert.equal(`0x${scatteredMatched}`, scatteredKey)
   console.log(`PASS case 4: Non-adjacent scattered blank pattern enumerated ${seenKeys.size} unique keys across ${scatteredShards.length} shards with zero duplicates and matched ${scatteredAddr}`)
+
+  // Case 5: Multi-address own-vault scan & zero-secret 20-event worker log ring buffer
+  const multiKey1: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab0001'
+  const multiKey2: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab8001'
+  const multiAddr1 = privateKeyToAddress(multiKey1).toLowerCase()
+  const multiAddr2 = privateKeyToAddress(multiKey2).toLowerCase()
+  const logState = createRecoveryLogState(shards, parsed.totalCombinations)
+  resetRecoveryLogForRun(logState, shards, parsed.totalCombinations)
+
+  const multiFound: string[] = []
+  let multiFinished = 0
+  await new Promise<void>((resolve) => {
+    for (const shard of shards) {
+      runPartialKeyRecoverySearch(
+        { template, granularity: 'nibble', shard, startOffset: shard.startIndex, matchAddresses: [multiAddr1, multiAddr2] },
+        (msg) => {
+          if (msg.type === 'progress') {
+            pushRecoveryShardProgress(logState, msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec, {
+              totalTested: msg.testedCount, keysPerSec: msg.ratePerSec, elapsedMs: msg.elapsedMs, etaSeconds: 0,
+            }, msg.latestSample)
+          } else if (msg.type === 'match') {
+            multiFound.push(msg.derivedAddress)
+            recordRecoveryLogMatch(logState, { id: `m-${msg.index}`, address: msg.derivedAddress, shardIndex: msg.shardIndex, index: msg.index, saveState: 'not-saved' }, true)
+          } else if (msg.type === 'finished') {
+            multiFinished += 1
+            if (multiFinished === shards.length) resolve()
+          }
+        },
+      )
+    }
+  })
+
+  assert.equal(multiFound.includes(multiAddr1), true)
+  assert.equal(multiFound.includes(multiAddr2), true)
+  const serializedSnap = JSON.stringify(logState.lastSnapshot, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))
+  assert.equal(serializedSnap.includes('89ab0001'), false)
+  assert.equal(serializedSnap.includes('89ab8001'), false)
+  clearRecoveryWorkerLog(logState)
+  assert.equal(logState.lastSnapshot.recentMatches.length, 0)
+  console.log('PASS case 5: Own-vault multi-match completed all shards and worker log retained zero private keys')
 }
 
 void run()
```
