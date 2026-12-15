// scripts/test-background-task-manager.ts — Offline unit & integration tests for unified background task manager (FIFO scheduling, duplicate rejection, 60s cadence, IDB+localStorage resume, cancel mid-run, visibility pause)
import assert from 'node:assert/strict'
import { patchSavedAddressTypesBatch } from '../lib/addresses/type-check-patcher'
import {
  buildTaskScopeKey, chunkTaskItemsForType, enforceTaskCooldownSec, findDuplicateActiveTask,
  formatTaskCompletionToast, formatTasksChipLabel, payloadContainsSecretFields, pickNextRunnableTask,
  sanitizePublicTaskItem, TASK_DEFAULT_BATCH_SIZE, TASK_MIN_COOLDOWN_SEC,
} from '../lib/tasks/task-manager-helpers'
import {
  clearPendingTasksSnapshot, loadPendingTasksSnapshot, savePendingTasksSnapshot, TASKS_IDB_KEY, TASKS_STORAGE_KEY,
  type TaskIdbFactoryLike, type TaskIdbOpenRequestLike, type TaskIdbRequestLike, type TaskStorageLike,
} from '../lib/tasks/task-manager-storage'
import type { BackgroundTaskRecord } from '../lib/tasks/task-manager-types'
import { useBackgroundTaskStore } from '../store/background-tasks'
import { useWalletStore } from '../store/wallets'

const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

class MemLs implements TaskStorageLike {
  readonly map = new Map<string, string>()
  getItem(k: string): string | null { return this.map.get(k) ?? null }
  setItem(k: string, v: string): void { this.map.set(k, v) }
  removeItem(k: string): void { this.map.delete(k) }
}

const makeMockIdb = (backing: Map<string, string>): TaskIdbFactoryLike => {
  const reqOf = <T,>(run: () => T): TaskIdbRequestLike<T> => {
    const req: TaskIdbRequestLike<T> = { result: run(), error: null, onsuccess: null, onerror: null }
    queueMicrotask(() => { req.onsuccess?.(new Event('success')) })
    return req
  }
  return {
    open: (): TaskIdbOpenRequestLike => {
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore: () => ({}), close: () => {},
        transaction: () => ({
          oncomplete: null,
          objectStore: () => ({
            get: (k: string) => reqOf<unknown>(() => backing.get(k)),
            put: (v: unknown, k = TASKS_IDB_KEY) => reqOf<unknown>(() => { backing.set(k, String(v)); return k }),
            delete: (k: string) => reqOf<unknown>(() => backing.delete(k)),
          }),
        }),
      }
      const openReq: TaskIdbOpenRequestLike = { result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null }
      queueMicrotask(() => { openReq.onsuccess?.(new Event('success')) })
      return openReq
    },
  }
}

async function main(): Promise<void> {
  // 1. Scheduling order & chunking helpers
  assert.equal(TASK_DEFAULT_BATCH_SIZE, 50)
  const items65 = Array.from({ length: 65 }, (_, i) => ({ address: evm(i + 1), chain: 'ethereum', id: `w-${i + 1}` }))
  assert.deepEqual(chunkTaskItemsForType('address-type-check', items65).map((c) => c.items.length), [50, 15])
  assert.deepEqual(chunkTaskItemsForType('wallet-balance-check', items65).map((c) => c.items.length), [50, 15])

  const now = new Date().toISOString()
  const mockT1: BackgroundTaskRecord = { id: 't1', type: 'address-type-check', label: 'T1', scopeKey: 's1', status: 'queued', checked: 0, total: 10, nextBatchInSec: 0, currentBatch: 0, totalBatches: 1, cooldownSec: 60, funded: 0, zero: 0, errors: 0, pendingItems: [], createdAt: now, updatedAt: now }
  const mockT2: BackgroundTaskRecord = { ...mockT1, id: 't2', type: 'wallet-balance-check', scopeKey: 's2', status: 'queued' }
  assert.equal(pickNextRunnableTask([mockT1, mockT2])?.id, 't1')
  assert.equal(pickNextRunnableTask([{ ...mockT1, status: 'running' }, mockT2]), null)
  assert.equal(pickNextRunnableTask([{ ...mockT1, status: 'done' }, mockT2])?.id, 't2')
  console.log('PASS: scheduling order — FIFO runner allows only 1 running RPC task at a time; queued tasks wait in order')

  // 2. Duplicate rejection helper
  assert.equal(findDuplicateActiveTask([mockT1], 'address-type-check', 's1')?.id, 't1')
  assert.equal(findDuplicateActiveTask([{ ...mockT1, status: 'done' }], 'address-type-check', 's1'), null)
  const k1 = buildTaskScopeKey('wallet-balance-check', undefined, [{ address: evm(2), chain: 'ethereum' }, { address: evm(1), chain: 'ethereum' }])
  const k2 = buildTaskScopeKey('wallet-balance-check', undefined, [{ address: evm(1), chain: 'ethereum' }, { address: evm(2), chain: 'ethereum' }])
  assert.equal(k1, k2)
  console.log('PASS: duplicate rejection — active tasks with matching type+scopeKey rejected; finished scopes allowed again')

  // 3. Cadence (min 60s floor) & chip/toast formatting
  assert.equal(TASK_MIN_COOLDOWN_SEC, 60)
  assert.equal(enforceTaskCooldownSec('address-type-check', 5), 60)
  assert.equal(enforceTaskCooldownSec('wallet-balance-check', 0), 60)
  assert.equal(enforceTaskCooldownSec('wallet-balance-check', 180), 180)
  assert.equal(enforceTaskCooldownSec('wallet-balance-check', 999), 600)
  assert.equal(formatTasksChipLabel({ tasks: [{ ...mockT1, status: 'running', checked: 400, total: 541, nextBatchInSec: 19 }, mockT2] }), 'Tasks · 400/541 · 19s +1')
  assert.equal(formatTaskCompletionToast({ ...mockT2, status: 'done', label: 'Selected check', checked: 50, funded: 3, errors: 1 }), 'Selected check: 50 checked, 3 funded, 1 errors')
  console.log('PASS: cadence — enforces 60s minimum cooldown for both task types and formats live chip + completion summary toast')

  // 4. Persistence (IDB + localStorage fallback, zero secrets, never persists Sheet scope)
  const idbBacking = new Map<string, string>(), idb = makeMockIdb(idbBacking), ls = new MemLs()
  const leaky = { address: evm(88), chain: 'ethereum', secret: 'leak', privateKey: '0x123' }
  assert.equal(payloadContainsSecretFields(leaky), true)
  const clean = sanitizePublicTaskItem(leaky)
  assert(clean !== null && !('secret' in clean) && !('privateKey' in clean))
  const sheetTask: BackgroundTaskRecord = { ...mockT2, id: 't-sheet', isSheetScope: true, pendingItems: [clean] }
  const persistable: BackgroundTaskRecord = { ...mockT1, id: 't-save', pendingItems: [clean] }
  const saved = await savePendingTasksSnapshot([sheetTask, persistable], { indexedDB: idb, localStorage: ls })
  assert.equal(saved.storage, 'indexeddb')
  assert.equal(saved.savedCount, 1)
  const rawJson = idbBacking.get(TASKS_IDB_KEY) ?? ''
  assert(!rawJson.includes('t-sheet') && !rawJson.includes('secret') && !rawJson.includes('0x123'))
  const snapLs = await loadPendingTasksSnapshot({ indexedDB: null, localStorage: ls })
  assert.equal(snapLs?.tasks.length, 1)
  assert(Boolean(ls.getItem(TASKS_STORAGE_KEY)))
  console.log('PASS: persistence & reload safety — IDB primary + localStorage fallback save only non-Sheet public addresses with zero secrets')

  // 5. Full store test: single-active scheduling, duplicate rejection, batch callbacks, visibility pause, cancel mid-run, and reload resume
  const store = useBackgroundTaskStore
  useWalletStore.setState({ wallets: [], trackedAddresses: [] })
  const events: string[] = []
  let activeRpc = 0, maxConcurrentRpc = 0
  store.getState().configureRuntimeDeps({
    storageDeps: { indexedDB: idb, localStorage: ls }, tickMs: 4,
    classifyBatchFn: async (addrs, chain) => {
      activeRpc += 1; maxConcurrentRpc = Math.max(maxConcurrentRpc, activeRpc); events.push(`type:${addrs.length}`)
      await sleep(15); activeRpc -= 1
      const out: Record<string, { kind: 'EOA' | 'Contract' | 'Address'; subLabel: null; displayLabel: string; chain: string; address: string; checkedAt: string }> = {}
      for (const a of addrs) out[a.toLowerCase()] = { kind: 'EOA', subLabel: null, displayLabel: 'EOA', chain, address: a, checkedAt: new Date().toISOString() }
      return out
    },
    patchTypesBatchFn: async (items) => patchSavedAddressTypesBatch(items, { customFetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }) }),
    fetchBalanceFn: async ({ address, chain }) => {
      activeRpc += 1; maxConcurrentRpc = Math.max(maxConcurrentRpc, activeRpc); events.push(`bal:${address.slice(-4)}`)
      await sleep(2); activeRpc -= 1
      return {
        eth: '0.5', usdt: '0', usdc: '0', status: 'OK', errorTooltip: null, updatedAt: new Date().toISOString(), isStale: false, endpointUsed: 'mock', blockNumber: 1,
        snapshot: { eth: { raw: '5', formatted: '0.5' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, chain, symbol: 'ETH', status: 'ok', endpoint: 'mock', blockNumber: 1, checkedAt: new Date().toISOString() },
      }
    },
    syncBalanceFn: async () => true,
  })
  const unsubCb = store.getState().registerBatchCallback((t, b) => { events.push(`cb:${t.type}:${b.items.length}`) })

  await clearPendingTasksSnapshot({ indexedDB: idb, localStorage: ls })
  const enq1 = await store.getState().enqueueAddressTypeCheck({ label: 'Import types', scopeKey: 'import-A', addresses: Array.from({ length: 110 }, (_, i) => ({ address: evm(i + 1), chain: 'ethereum' })) })
  const dup = await store.getState().enqueueAddressTypeCheck({ label: 'Import types dup', scopeKey: 'import-A', addresses: Array.from({ length: 110 }, (_, i) => ({ address: evm(i + 1), chain: 'ethereum' })) })
  const enq2 = await store.getState().enqueueWalletBalanceCheck({ label: 'Bal check', scopeKey: 'bal-B', addresses: [{ address: evm(901), chain: 'ethereum' }, { address: evm(902), chain: 'ethereum' }] })
  assert.equal(enq1.accepted, true)
  assert.equal(dup.accepted, false); assert.equal(dup.reason, 'duplicate')
  assert.equal(enq2.accepted, true)

  for (let i = 0; i < 40 && (store.getState().tasks.find((t) => t.id === enq1.taskId)?.checked ?? 0) < 50; i += 1) await sleep(10)
  assert.equal(store.getState().tasks.find((t) => t.id === enq1.taskId)?.status, 'running')
  assert.equal(store.getState().tasks.find((t) => t.id === enq2.taskId)?.status, 'queued')

  // Visibility pause freezes countdown, then cancel mid-run triggers enq2 immediately!
  store.getState().setVisibilityHidden(true)
  const frozenSec = store.getState().tasks.find((t) => t.id === enq1.taskId)?.nextBatchInSec ?? 0
  await sleep(25)
  assert.equal(store.getState().tasks.find((t) => t.id === enq1.taskId)?.nextBatchInSec, frozenSec)
  store.getState().setVisibilityHidden(false)
  if (!enq1.taskId) throw new Error('Expected taskId')
  await store.getState().cancelTask(enq1.taskId)

  for (let i = 0; i < 40 && store.getState().tasks.find((t) => t.id === enq2.taskId)?.status !== 'done'; i += 1) await sleep(10)
  assert.equal(store.getState().tasks.find((t) => t.id === enq1.taskId)?.status, 'cancelled')
  assert.equal(store.getState().tasks.find((t) => t.id === enq2.taskId)?.status, 'done')
  assert.equal(store.getState().tasks.find((t) => t.id === enq2.taskId)?.funded, 2)
  assert.equal(maxConcurrentRpc, 1)
  unsubCb()
  console.log('PASS: cancel mid-run & visibility pause — cancelled Task 1 mid-run, promoted queued Task 2 immediately (maxConcurrentRpc=1)')

  // 6. Simulate reload resume
  store.setState({ tasks: [], reloadPromptTasks: [], completionToast: null })
  await savePendingTasksSnapshot([persistable], { indexedDB: idb, localStorage: ls })
  await store.getState().hydrateReloadTasks()
  assert.equal(store.getState().reloadPromptTasks.length, 1)
  await store.getState().acceptReloadTask('t-save')
  for (let i = 0; i < 40 && store.getState().tasks.find((t) => t.id === 't-save')?.status !== 'done'; i += 1) await sleep(10)
  assert.equal(store.getState().tasks.find((t) => t.id === 't-save')?.status, 'done')
  console.log('PASS: resume after reload — hydrateReloadTasks prompted pending task and acceptReloadTask ran it to done')
}

main().catch((err) => { console.error(err); process.exit(1) })
