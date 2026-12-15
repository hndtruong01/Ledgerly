// store/background-tasks.ts — Global FIFO background task manager (1 active RPC task, 50/batch, >=60s cooldown, duplicate rejection, IDB+localStorage resume, visibility pause)
import { create } from 'zustand'
import type { classifyBatch } from '@/lib/address-type'
import { patchSavedAddressTypesBatch, runTypeCheckBatchChunk } from '@/lib/addresses/type-check-patcher'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import {
  buildTaskScopeKey, chunkTaskItemsForType, createTaskRecord, dedupePublicTaskItems, enforceTaskCooldownSec,
  findDuplicateActiveTask, formatTaskCompletionToast, isTaskActiveStatus, makeTaskItemKey, pickNextRunnableTask,
} from '@/lib/tasks/task-manager-helpers'
import { clearPendingTasksSnapshot, loadPendingTasksSnapshot, savePendingTasksSnapshot, type TaskStorageDeps } from '@/lib/tasks/task-manager-storage'
import type {
  BackgroundTaskBatchResult, BackgroundTaskRecord, EnqueueTaskResponse,
  PersistedTaskEntry, SheetTaskRunConfig, TaskBatchCallback, TypeCheckBatchPatchItem,
} from '@/lib/tasks/task-manager-types'
import { runExplicitSheetBalanceTask, runWalletBalanceBatchChunk, type FetchBalanceItemFn, type SyncBalanceRecordFn } from '@/lib/tasks/task-runners'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { useWalletStore } from '@/store/wallets'
import type { ChainRpcMap, RowBalanceState } from '@/types/wallet'

export interface BackgroundTaskRuntimeDeps {
  classifyBatchFn?: typeof classifyBatch; patchTypesBatchFn?: typeof patchSavedAddressTypesBatch
  fetchBalanceFn?: FetchBalanceItemFn; syncBalanceFn?: SyncBalanceRecordFn; storageDeps?: TaskStorageDeps; tickMs?: number
}
export interface BackgroundTaskManagerState {
  tasks: BackgroundTaskRecord[]; pausedByVisibility: boolean; reloadPromptTasks: PersistedTaskEntry[]
  completionToast: string | null; latestBalanceUpdates: Record<string, RowBalanceState>
  enqueueAddressTypeCheck: (o: { label?: string; scopeKey?: string; addresses: ReadonlyArray<unknown>; userRpcMap?: ChainRpcMap }) => Promise<EnqueueTaskResponse>
  enqueueWalletBalanceCheck: (o: { label?: string; scopeKey?: string; addresses?: ReadonlyArray<unknown>; cooldownSec?: number; sheetConfig?: SheetTaskRunConfig }) => Promise<EnqueueTaskResponse>
  pauseTask: (id: string) => void; resumeTask: (id: string) => void; cancelTask: (id: string) => Promise<void>; checkNowTask: (id: string) => void
  clearFinishedTasks: () => void; hydrateReloadTasks: () => Promise<void>; acceptReloadTask: (id: string) => Promise<void>
  dismissReloadPrompt: (id?: string) => Promise<void>; setVisibilityHidden: (isHidden: boolean) => void
  clearCompletionToast: () => void; registerBatchCallback: (cb: TaskBatchCallback) => () => void; configureRuntimeDeps: (deps: BackgroundTaskRuntimeDeps | null) => void
}
let activeRunnerId = 0, wakeFn: (() => void) | null = null, rpcMapRef: ChainRpcMap | undefined
const batchCallbacks = new Set<TaskBatchCallback>()
let runtimeDeps: BackgroundTaskRuntimeDeps = {}
const notifyWake = (): void => { const fn = wakeFn; wakeFn = null; if (fn) fn() }
const waitTick = (ms: number): Promise<void> => new Promise((r) => {
  const t = setTimeout(() => { if (wakeFn === wake) wakeFn = null; r() }, ms)
  const wake = (): void => { clearTimeout(t); r() }
  wakeFn = wake
})
const makeId = (): string => `tsk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const applyStoreTypes = (items: readonly TypeCheckBatchPatchItem[]): void => {
  const ws = useWalletStore.getState()
  for (const it of items) ws.setWalletChainType({ address: it.address, chain: it.chain, contractType: it.contractType, chainFamily: inferChainFamily({ chain: it.chain, address: it.address }) })
}

export const useBackgroundTaskStore = create<BackgroundTaskManagerState>()((set, get) => {
  const updateTask = (id: string, patch: Partial<BackgroundTaskRecord>): void => {
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t)) }))
  }
  const findTask = (id: string): BackgroundTaskRecord | undefined => get().tasks.find((x) => x.id === id)
  const persist = (): Promise<unknown> => savePendingTasksSnapshot(get().tasks, runtimeDeps.storageDeps)
  const tickMs = (): number => Math.max(2, runtimeDeps.tickMs ?? 1000)
  const syncBal: SyncBalanceRecordFn = async (p) => Boolean(await useWalletStore.getState().updateAddressBalance(p))

  const runSheetTask = async (task: BackgroundTaskRecord, runnerId: number): Promise<void> => {
    const cfg = task.sheetConfig; if (!cfg) { updateTask(task.id, { status: 'error', errorMessage: 'Missing sheet config' }); return }
    const ws = useWalletStore.getState()
    const snap = await runExplicitSheetBalanceTask({
      config: cfg, pauseBetweenBatchesSec: task.cooldownSec,
      shouldCancel: () => activeRunnerId !== runnerId || findTask(task.id)?.status === 'cancelled',
      isPaused: () => get().pausedByVisibility || findTask(task.id)?.status === 'paused',
      fetchSingle: async (it, ch) => {
        const res = await (runtimeDeps.fetchBalanceFn ?? fetchAddressBalanceQueued)({
          address: it.address, chain: ch, customChains: ws.customChains, tokens: ws.tokens,
          rpcUrls: cfg.customRpcUrl ? { ...ws.rpcUrls, [ch]: cfg.customRpcUrl } : ws.rpcUrls, customRpcUrl: cfg.customRpcUrl, bypassCache: true,
        })
        const key = `${ch}:${it.address.toLowerCase()}`
        set((s) => ({ latestBalanceUpdates: { ...s.latestBalanceUpdates, [key]: res, [`wallet:${it.walletId}`]: res } }))
        return res
      },
      onProgress: (p) => updateTask(task.id, { checked: p.totalChecked, funded: p.funded + p.dust, zero: p.zero, errors: p.errors, currentBatch: p.currentBatch }),
    })
    if (findTask(task.id)?.status === 'cancelled') return
    updateTask(task.id, { status: 'done', checked: snap.totalChecked, funded: snap.funded + snap.dust, zero: snap.zero, errors: snap.errors, nextBatchInSec: 0 })
    const done = findTask(task.id); if (done) set({ completionToast: formatTaskCompletionToast(done) })
  }

  const runSingleTask = async (taskId: string, runnerId: number): Promise<void> => {
    const first = findTask(taskId); if (!first || first.status === 'cancelled') return
    if (first.isSheetScope) { await runSheetTask(first, runnerId); return }
    while (activeRunnerId === runnerId) {
      const task = findTask(taskId)
      if (!task || !isTaskActiveStatus(task.status)) return
      if (task.status === 'paused' || get().pausedByVisibility) { await waitTick(tickMs()); continue }
      const chunks = chunkTaskItemsForType(task.type, task.pendingItems)
      if (chunks.length === 0) {
        updateTask(taskId, { status: 'done', pendingItems: [], nextBatchInSec: 0 }); await persist()
        const finished = findTask(taskId); if (finished) set({ completionToast: formatTaskCompletionToast(finished) }); return
      }
      const nextChunk = chunks[0], batchIdx = task.currentBatch + 1
      updateTask(taskId, { currentBatch: batchIdx, totalBatches: task.currentBatch + chunks.length, nextBatchInSec: 0 })
      let result: BackgroundTaskBatchResult
      try {
        if (task.type === 'address-type-check') {
          const r = await runTypeCheckBatchChunk({ batchIndex: batchIdx, chain: nextChunk.chain, items: nextChunk.items, userRpcMap: rpcMapRef, classifyFn: runtimeDeps.classifyBatchFn })
          applyStoreTypes(r.items); await (runtimeDeps.patchTypesBatchFn ?? patchSavedAddressTypesBatch)(r.items); result = r
        } else {
          const ws = useWalletStore.getState()
          const r = await runWalletBalanceBatchChunk({ batchIndex: batchIdx, items: nextChunk.items, customChains: ws.customChains, tokens: ws.tokens, rpcUrls: ws.rpcUrls, fetchBalanceFn: runtimeDeps.fetchBalanceFn, syncBalanceFn: runtimeDeps.syncBalanceFn ?? syncBal, shouldCancel: () => findTask(taskId)?.status === 'cancelled' })
          const balMap: Record<string, RowBalanceState> = {}; for (const it of r.items) balMap[`${it.chain}:${it.address.toLowerCase()}`] = it.balanceState
          set((s) => ({ latestBalanceUpdates: { ...s.latestBalanceUpdates, ...balMap } })); result = r
        }
      } catch (err: unknown) { updateTask(taskId, { status: 'error', errorMessage: err instanceof Error ? err.message : 'Task failed' }); await persist(); return }

      const post = findTask(taskId); if (!post || post.status === 'cancelled') return
      const doneKeys = new Set(nextChunk.items.map((it) => makeTaskItemKey(it)))
      const remaining = post.pendingItems.filter((it) => !doneKeys.has(makeTaskItemKey(it)))
      updateTask(taskId, {
        checked: Math.min(post.total, post.checked + nextChunk.items.length), pendingItems: remaining,
        ...(result.type === 'wallet-balance-check' ? { funded: post.funded + result.funded, zero: post.zero + result.zero, errors: post.errors + result.errors } : {}),
      })
      const updated = findTask(taskId); if (updated) for (const cb of batchCallbacks) await cb(updated, result)
      await persist(); if (remaining.length === 0) continue

      let rem = enforceTaskCooldownSec(task.type, task.cooldownSec); updateTask(taskId, { nextBatchInSec: rem })
      while (rem > 0 && activeRunnerId === runnerId) {
        const cur = findTask(taskId); if (!cur || cur.status === 'cancelled') return
        if (cur.nextBatchInSec === 0 && cur.status === 'running' && !get().pausedByVisibility) break
        if (cur.status === 'paused' || get().pausedByVisibility) { await waitTick(tickMs()); continue }
        await waitTick(tickMs()); const after = findTask(taskId)
        if (!after || after.status === 'cancelled') return
        if (after.status === 'paused' || get().pausedByVisibility) continue
        if (after.nextBatchInSec === 0) break
        rem -= 1; updateTask(taskId, { nextBatchInSec: Math.max(0, rem) })
      }
    }
  }

  const pumpLoop = async (runnerId: number): Promise<void> => {
    while (activeRunnerId === runnerId) {
      const next = pickNextRunnableTask(get().tasks)
      if (!next) { if (activeRunnerId === runnerId) activeRunnerId = 0; return }
      updateTask(next.id, { status: 'running' }); await runSingleTask(next.id, runnerId)
    }
  }
  const ensurePump = (): void => { if (activeRunnerId === 0 && pickNextRunnableTask(get().tasks)) { activeRunnerId = Date.now() + Math.floor(Math.random() * 1000); void pumpLoop(activeRunnerId) } }
  const enqueueBase = async (rec: BackgroundTaskRecord): Promise<EnqueueTaskResponse> => {
    const dup = findDuplicateActiveTask(get().tasks, rec.type, rec.scopeKey)
    if (dup) return { accepted: false, reason: 'duplicate', existingTaskId: dup.id }
    set((s) => ({ tasks: [...s.tasks, rec] })); await persist(); ensurePump(); return { accepted: true, taskId: rec.id }
  }

  return {
    tasks: [], pausedByVisibility: false, reloadPromptTasks: [], completionToast: null, latestBalanceUpdates: {},
    enqueueAddressTypeCheck: async ({ label, scopeKey, addresses, userRpcMap }) => {
      if (userRpcMap) rpcMapRef = userRpcMap
      const clean = dedupePublicTaskItems(addresses); if (clean.length === 0) return { accepted: false, reason: 'empty' }
      return enqueueBase(createTaskRecord({
        id: makeId(), type: 'address-type-check', label: label?.trim() || `Type check (${clean.length})`,
        scopeKey: buildTaskScopeKey('address-type-check', scopeKey, clean), items: clean,
      }))
    },
    enqueueWalletBalanceCheck: async ({ label, scopeKey, addresses = [], cooldownSec, sheetConfig }) => {
      const clean = dedupePublicTaskItems(addresses)
      if (!sheetConfig && clean.length === 0) return { accepted: false, reason: 'empty' }
      const effectiveKey = sheetConfig ? `sheet:${sheetConfig.mode}:${sheetConfig.targetChain ?? 'all'}` : scopeKey
      return enqueueBase(createTaskRecord({
        id: makeId(), type: 'wallet-balance-check', label: label?.trim() || (sheetConfig ? `Sheet check (${sheetConfig.mode})` : `Balance check (${clean.length})`),
        scopeKey: buildTaskScopeKey('wallet-balance-check', effectiveKey, clean), items: clean, cooldownSec, sheetConfig,
      }))
    },
    pauseTask: (id) => { updateTask(id, { status: 'paused' }); void persist(); notifyWake() },
    resumeTask: (id) => {
      const t = findTask(id); if (!t || t.status !== 'paused') return
      const anyRunning = get().tasks.some((x) => x.id !== id && x.status === 'running')
      updateTask(id, { status: anyRunning ? 'queued' : 'running' }); void persist(); if (!anyRunning) notifyWake(); ensurePump()
    },
    cancelTask: async (id) => { updateTask(id, { status: 'cancelled', nextBatchInSec: 0, pendingItems: [] }); await persist(); notifyWake(); ensurePump() },
    checkNowTask: (id) => {
      const t = findTask(id); if (!t || !isTaskActiveStatus(t.status)) return
      const otherRunning = get().tasks.some((x) => x.id !== id && x.status === 'running')
      if (t.status === 'running') updateTask(id, { nextBatchInSec: 0 })
      else if (!otherRunning) updateTask(id, { status: 'running', nextBatchInSec: 0 })
      notifyWake(); ensurePump()
    },
    clearFinishedTasks: () => set((s) => ({ tasks: s.tasks.filter((t) => isTaskActiveStatus(t.status)) })),
    hydrateReloadTasks: async () => {
      const snap = await loadPendingTasksSnapshot(runtimeDeps.storageDeps); if (!snap) return
      const activeIds = new Set(get().tasks.map((t) => t.id))
      set({ reloadPromptTasks: snap.tasks.filter((e) => !activeIds.has(e.id)) })
    },
    acceptReloadTask: async (id) => {
      const e = get().reloadPromptTasks.find((t) => t.id === id); if (!e) return
      set((s) => ({ reloadPromptTasks: s.reloadPromptTasks.filter((t) => t.id !== id) }))
      if (findDuplicateActiveTask(get().tasks, e.type, e.scopeKey)) return
      set((s) => ({ tasks: [...s.tasks, { ...e, status: 'queued', nextBatchInSec: 0, currentBatch: 0, totalBatches: chunkTaskItemsForType(e.type, e.pendingItems).length }] }))
      await persist(); ensurePump()
    },
    dismissReloadPrompt: async (id) => {
      const next = id ? get().reloadPromptTasks.filter((t) => t.id !== id) : []
      set({ reloadPromptTasks: next })
      if (next.length === 0 && !get().tasks.some((t) => isTaskActiveStatus(t.status))) await clearPendingTasksSnapshot(runtimeDeps.storageDeps)
    },
    setVisibilityHidden: (isHidden) => { set({ pausedByVisibility: isHidden }); notifyWake() },
    clearCompletionToast: () => set({ completionToast: null }),
    registerBatchCallback: (cb) => { batchCallbacks.add(cb); return () => { batchCallbacks.delete(cb) } },
    configureRuntimeDeps: (deps) => { runtimeDeps = deps ?? {}; activeRunnerId = 0; notifyWake() },
  }
})

export const bindTaskVisibilityListener = (): (() => void) => {
  if (typeof document === 'undefined') return () => {}
  const sync = (): void => { useBackgroundTaskStore.getState().setVisibilityHidden(document.visibilityState === 'hidden') }
  document.addEventListener('visibilitychange', sync); sync()
  return () => document.removeEventListener('visibilitychange', sync)
}
