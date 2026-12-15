// lib/tasks/task-manager-storage.ts — IndexedDB primary + localStorage fallback storage for pending public task addresses (zero secrets, never Sheets)
import { payloadContainsSecretFields, sanitizePublicTaskItem } from '@/lib/tasks/task-manager-helpers'
import type {
  BackgroundTaskRecord,
  PersistedTaskEntry,
  PersistedTasksSnapshot,
  PublicTaskAddressItem,
} from '@/lib/tasks/task-manager-types'

export const TASKS_IDB_NAME = 'ledgerly-background-tasks'
export const TASKS_IDB_STORE = 'tasks'
export const TASKS_IDB_KEY = 'pending'
export const TASKS_STORAGE_KEY = 'ledgerly.background_tasks.v1'

export interface TaskStorageLike { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; removeItem: (key: string) => void }
export interface TaskIdbRequestLike<T = unknown> {
  result: T; error: unknown; onsuccess: ((ev: Event) => unknown) | null; onerror: ((ev: Event) => unknown) | null
}
export interface TaskIdbObjectStoreLike {
  get: (key: string) => TaskIdbRequestLike<unknown>; put: (value: unknown, key?: string) => TaskIdbRequestLike<unknown>; delete: (key: string) => TaskIdbRequestLike<unknown>
}
export interface TaskIdbTransactionLike { oncomplete: ((ev: Event) => unknown) | null; objectStore: (name: string) => TaskIdbObjectStoreLike }
export interface TaskIdbDatabaseLike {
  objectStoreNames: { contains: (name: string) => boolean }; createObjectStore: (name: string) => unknown
  transaction: (storeNames: string, mode: 'readonly' | 'readwrite') => TaskIdbTransactionLike; close: () => void
}
export interface TaskIdbOpenRequestLike extends TaskIdbRequestLike<TaskIdbDatabaseLike> {
  onupgradeneeded: ((ev: IDBVersionChangeEvent) => unknown) | null
}
export interface TaskIdbFactoryLike { open: (name: string, version?: number) => TaskIdbOpenRequestLike }
export interface TaskStorageDeps { indexedDB?: TaskIdbFactoryLike | null; localStorage?: TaskStorageLike | null }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const resolveLs = (deps?: TaskStorageDeps): TaskStorageLike | null => {
  if (deps && 'localStorage' in deps) return deps.localStorage ?? null
  if (typeof window === 'undefined') return null
  try { return window.localStorage } catch { return null }
}
const resolveIdb = (deps?: TaskStorageDeps): TaskIdbFactoryLike | null => {
  if (deps && 'indexedDB' in deps) return deps.indexedDB ?? null
  return typeof indexedDB !== 'undefined' ? indexedDB : null
}

const openTasksDb = (factory: TaskIdbFactoryLike): Promise<TaskIdbDatabaseLike> =>
  new Promise((resolve, reject) => {
    try {
      const req = factory.open(TASKS_IDB_NAME, 1)
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(TASKS_IDB_STORE)) req.result.createObjectStore(TASKS_IDB_STORE) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error instanceof Error ? req.error : new Error('IndexedDB open failed'))
    } catch (err) { reject(err instanceof Error ? err : new Error('IndexedDB unavailable')) }
  })

const runIdbTx = async <T>(
  factory: TaskIdbFactoryLike, mode: 'readonly' | 'readwrite', fallback: T,
  exec: (store: TaskIdbObjectStoreLike, done: (val: T) => void) => void,
): Promise<T> => {
  const db = await openTasksDb(factory)
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TASKS_IDB_STORE, mode)
      tx.oncomplete = () => { try { db.close() } catch {} }
      exec(tx.objectStore(TASKS_IDB_STORE), resolve)
    } catch { try { db.close() } catch {}; resolve(fallback) }
  })
}

export const sanitizePersistedTaskEntry = (raw: unknown): PersistedTaskEntry | null => {
  if (!isRecord(raw) || payloadContainsSecretFields(raw)) return null
  if (raw.isSheetScope === true) return null
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : ''
  const type = raw.type === 'address-type-check' || raw.type === 'wallet-balance-check' ? raw.type : null
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : ''
  const scopeKey = typeof raw.scopeKey === 'string' && raw.scopeKey.trim() ? raw.scopeKey.trim() : ''
  if (!id || !type || !label || !scopeKey) return null
  const rawItems = Array.isArray(raw.pendingItems) ? raw.pendingItems : []
  const pendingItems: PublicTaskAddressItem[] = []
  for (const item of rawItems) { const clean = sanitizePublicTaskItem(item); if (clean) pendingItems.push(clean) }
  if (pendingItems.length === 0) return null
  const checked = typeof raw.checked === 'number' && Number.isFinite(raw.checked) && raw.checked >= 0 ? Math.floor(raw.checked) : 0
  const total = typeof raw.total === 'number' && Number.isFinite(raw.total) ? Math.max(checked + pendingItems.length, Math.floor(raw.total)) : checked + pendingItems.length
  const cooldownSec = typeof raw.cooldownSec === 'number' && Number.isFinite(raw.cooldownSec) ? Math.max(60, Math.floor(raw.cooldownSec)) : 60
  const funded = typeof raw.funded === 'number' && Number.isFinite(raw.funded) ? Math.max(0, Math.floor(raw.funded)) : 0
  const zero = typeof raw.zero === 'number' && Number.isFinite(raw.zero) ? Math.max(0, Math.floor(raw.zero)) : 0
  const errors = typeof raw.errors === 'number' && Number.isFinite(raw.errors) ? Math.max(0, Math.floor(raw.errors)) : 0
  const now = new Date().toISOString()
  return {
    id, type, label, scopeKey, checked, total, cooldownSec, funded, zero, errors, pendingItems,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  }
}

const parseRawSnapshot = (raw: string | null): PersistedTasksSnapshot | null => {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || payloadContainsSecretFields(parsed)) return null
    const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : []
    const tasks: PersistedTaskEntry[] = []
    for (const entry of rawTasks) { const clean = sanitizePersistedTaskEntry(entry); if (clean) tasks.push(clean) }
    if (tasks.length === 0) return null
    return { version: 1, tasks, updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString() }
  } catch { return null }
}

export const savePendingTasksSnapshot = async (
  allTasks: readonly BackgroundTaskRecord[], deps?: TaskStorageDeps,
): Promise<{ storage: 'indexeddb' | 'localStorage' | 'none'; savedCount: number }> => {
  const entries: PersistedTaskEntry[] = []
  for (const t of allTasks) {
    if (t.isSheetScope || (t.status !== 'queued' && t.status !== 'running' && t.status !== 'paused')) continue
    const clean = sanitizePersistedTaskEntry(t)
    if (clean) entries.push(clean)
  }
  if (entries.length === 0) { await clearPendingTasksSnapshot(deps); return { storage: 'none', savedCount: 0 } }
  const snapshot: PersistedTasksSnapshot = { version: 1, tasks: entries, updatedAt: new Date().toISOString() }
  const json = JSON.stringify(snapshot), ls = resolveLs(deps)
  if (ls) { try { ls.setItem(TASKS_STORAGE_KEY, json) } catch {} }
  const idb = resolveIdb(deps)
  if (idb) {
    try {
      const ok = await runIdbTx<boolean>(idb, 'readwrite', false, (store, done) => {
        const req = store.put(json, TASKS_IDB_KEY)
        req.onsuccess = () => done(true); req.onerror = () => done(false)
      })
      if (ok) return { storage: 'indexeddb', savedCount: entries.length }
    } catch {}
  }
  return { storage: ls ? 'localStorage' : 'none', savedCount: entries.length }
}

export const loadPendingTasksSnapshot = async (deps?: TaskStorageDeps): Promise<PersistedTasksSnapshot | null> => {
  const idb = resolveIdb(deps)
  if (idb) {
    try {
      const raw = await runIdbTx<string | null>(idb, 'readonly', null, (store, done) => {
        const req = store.get(TASKS_IDB_KEY)
        req.onsuccess = () => done(typeof req.result === 'string' ? req.result : null); req.onerror = () => done(null)
      })
      const parsed = parseRawSnapshot(raw)
      if (parsed) return parsed
    } catch {}
  }
  const ls = resolveLs(deps)
  if (ls) { try { return parseRawSnapshot(ls.getItem(TASKS_STORAGE_KEY)) } catch { return null } }
  return null
}

export const clearPendingTasksSnapshot = async (deps?: TaskStorageDeps): Promise<void> => {
  const idb = resolveIdb(deps)
  if (idb) {
    try {
      await runIdbTx<void>(idb, 'readwrite', undefined, (store, done) => {
        const req = store.delete(TASKS_IDB_KEY)
        req.onsuccess = () => done(); req.onerror = () => done()
      })
    } catch {}
  }
  const ls = resolveLs(deps)
  if (ls) { try { ls.removeItem(TASKS_STORAGE_KEY) } catch {} }
}
