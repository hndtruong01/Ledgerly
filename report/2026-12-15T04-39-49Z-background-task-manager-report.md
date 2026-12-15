# Unified Global Background Task Manager Report

Generated: `2026-12-15T04-39-49Z`

---

## 1. Summary & Architecture

Replaced the earlier type-check-only queue (`store/address-type-queue.ts`, `lib/addresses/type-check-queue-helpers.ts`, `lib/addresses/type-check-queue-storage.ts`, `scripts/test-address-type-queue.ts` — deleted) with one unified global background task manager (`useBackgroundTaskStore`):

- **Task types**: `address-type-check` and `wallet-balance-check`, each tracked with `id`, `label`, `scopeKey`, `status` (`queued | running | paused | done | cancelled | error`), `checked`, `total`, `nextBatchInSec`, `funded`, `zero`, `errors`, `pendingItems`, and global `registerBatchCallback` listeners.
- **Single-RPC-task FIFO scheduling**: `pickNextRunnableTask` guarantees only 1 RPC-using task enters `running` at a time while subsequent tasks remain `queued` in FIFO order.
- **Cadence & batch sizing**: Fixed `TASK_DEFAULT_BATCH_SIZE = 50` and `TASK_MIN_COOLDOWN_SEC = 60` (`enforceTaskCooldownSec` never drops below `60s`, clamped up to `600s`).
- **Duplicate scope rejection**: `findDuplicateActiveTask` rejects enqueue requests with identical `type` + normalized `scopeKey` while a matching task is still `queued`, `running`, or `paused`.
- **Persistence & reload prompt safety**: `lib/tasks/task-manager-storage.ts` writes pending public addresses only to IndexedDB (`ledgerly-background-tasks` / `tasks`) with a `localStorage` fallback (`ledgerly.background_tasks.v1`). Secret keys (`secret`, `privateKey`, `seed`, `mnemonic`, `wif`, `encryptedSecret`, etc.) are actively stripped/rejected, and `isSheetScope` tasks are excluded from reload persistence so Sheets never auto-load in the background.
- **Visibility pause & controls**: `bindTaskVisibilityListener` pauses countdowns when the tab becomes hidden and resumes cleanly on visibility; supports `pauseTask`, `resumeTask`, `cancelTask`, and `checkNowTask`.

---

## 2. Diff & File Inventory

Note: This workspace contains no `.git` directory (`git diff --stat` unavailable). Removed files: `store/address-type-queue.ts`, `lib/addresses/type-check-queue-helpers.ts`, `lib/addresses/type-check-queue-storage.ts`, `scripts/test-address-type-queue.ts`. Added/updated files and SHA-256 checksums:

| File | Role | Lines | SHA-256 |
| --- | --- | --- | --- |
| `lib/tasks/task-manager-types.ts` | Unified task manager types (`BackgroundTaskType`, `BackgroundTaskStatus`, batch results, sheet config, persisted snapshot, enqueue response) | 125 | `f75b69b1351d7af56ceb80975db7b5cd75d9521c3f5fee92919b6054e9ac0bfd` |
| `lib/tasks/task-manager-helpers.ts` | Pure helpers: FIFO scheduling, duplicate scope detection, chunking (50/batch), 60s minimum cadence, secret field sanitizer, toast/chip formatting | 183 | `b555b4e205cd23ca597570162b9dcb78388558f61396b1c3d14a3d692ccb9430` |
| `lib/tasks/task-manager-storage.ts` | IndexedDB primary + `localStorage` fallback persistence for non-Sheet pending public addresses only | 162 | `228a8a89317ec2d364bd243e416233f0a23840da87871323a5a775d3398484d4` |
| `lib/tasks/task-runners.ts` | Balance batch runner (`runWalletBalanceBatchChunk`) and explicit Sheet runner wrapper (`runExplicitSheetBalanceTask`) | 144 | `710c3a8f1f4ddc53a118daa4f8e5171a951280cc0ff7b18ef0fcf3a6c706272d` |
| `lib/addresses/type-check-patcher.ts` | `runTypeCheckBatchChunk` & `patchSavedAddressTypesBatch` (`PATCH /api/addresses`, concurrency 5, never calls Sheets) | 99 | `3b5f338ab60d1745d50b89add75abb1f5b922810ef42721475e31ebc147ba7ad` |
| `store/background-tasks.ts` | Global Zustand store `useBackgroundTaskStore` + `bindTaskVisibilityListener` | 204 | `5a3837cf6026a4703dd628997f91ef464eced70a2f571098630cb97877b06869` |
| `scripts/test-background-task-manager.ts` | Offline unit & store integration suite (scheduling order, duplicate rejection, 60s cadence, IDB+LS persistence, visibility pause, cancel mid-run, reload resume) | 171 | `ed5ef32f5ca0eaa282e87b33bd5ff4dd97e2d0dbe4a9c0db3477ffd45e9725c5` |

```diff
--- a/lib/tasks/task-runners.ts
+++ b/lib/tasks/task-runners.ts
@@ -43,9 +43,9 @@
   const {
     batchIndex,
     items,
-    customChains,
-    tokens,
-    rpcUrls,
+    customChains = [],
+    tokens = [],
+    rpcUrls = {},
     shouldCancel,
     fetchBalanceFn = fetchAddressBalanceQueued,
     syncBalanceFn,
```

---

## 3. Verification Outputs

### Offline Unit & Integration Tests

```text
$ bun run scripts/test-background-task-manager.ts; echo EXIT:$?
PASS: scheduling order — FIFO runner allows only 1 running RPC task at a time; queued tasks wait in order
PASS: duplicate rejection — active tasks with matching type+scopeKey rejected; finished scopes allowed again
PASS: cadence — enforces 60s minimum cooldown for both task types and formats live chip + completion summary toast
PASS: persistence & reload safety — IDB primary + localStorage fallback save only non-Sheet public addresses with zero secrets
PASS: cancel mid-run & visibility pause — cancelled Task 1 mid-run, promoted queued Task 2 immediately (maxConcurrentRpc=1)
PASS: resume after reload — hydrateReloadTasks prompted pending task and acceptReloadTask ran it to done
EXIT:0
```

### TypeScript Check (`tsc --noEmit`)

```text
$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint Check (`eslint .`)

```text
$ ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```
