// lib/tasks/task-manager-helpers.ts — Pure helpers for background task scheduling, duplicate scope rejection, chunking, 60s cooldown floor, secret filtering, and toast/chip labels
import { isActionableChainAddress } from '@/lib/address-type'
import { DEFAULT_BATCH_PAUSE_SEC, MANAGED_CHECK_BATCH_SIZE, MAX_BATCH_PAUSE_SEC } from '@/lib/addresses/paged-check-runner'
import { normalizeChainSlug } from '@/lib/chains/registry'
import type {
  BackgroundTaskRecord,
  BackgroundTaskStatus,
  BackgroundTaskType,
  PublicTaskAddressItem,
} from '@/lib/tasks/task-manager-types'

export const TASK_DEFAULT_BATCH_SIZE = MANAGED_CHECK_BATCH_SIZE
export const TASK_MIN_COOLDOWN_SEC = DEFAULT_BATCH_PAUSE_SEC

const FORBIDDEN_SECRET_KEYS = new Set<string>([
  'secret', 'seed', 'seeds', 'seedphrase', 'mnemonic', 'privatekey',
  'private_key', 'wif', 'encryptedsecret', 'encrypted_secret', 'passphrase',
])

const isPlainRecord = (val: unknown): val is Record<string, unknown> =>
  typeof val === 'object' && val !== null && !Array.isArray(val)

export const payloadContainsSecretFields = (val: unknown): boolean => {
  if (Array.isArray(val)) return val.some((entry) => payloadContainsSecretFields(entry))
  if (!isPlainRecord(val)) return false
  for (const [k, v] of Object.entries(val)) {
    if (FORBIDDEN_SECRET_KEYS.has(k.trim().toLowerCase())) return true
    if (payloadContainsSecretFields(v)) return true
  }
  return false
}

export const sanitizePublicTaskItem = (raw: unknown): PublicTaskAddressItem | null => {
  if (!isPlainRecord(raw)) return null
  const rawAddr = typeof raw.address === 'string' ? raw.address.trim() : ''
  const rawChain = typeof raw.chain === 'string' ? raw.chain.trim() : ''
  if (!rawAddr) return null
  const normChain = normalizeChainSlug(rawChain || 'ethereum', undefined, rawAddr)
  if (!isActionableChainAddress(rawAddr, normChain)) return null
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined
  const chainFamily =
    raw.chainFamily === 'evm' || raw.chainFamily === 'bitcoin' || raw.chainFamily === 'solana' ||
    raw.chainFamily === 'tron' || raw.chainFamily === 'ed25519' || raw.chainFamily === 'cosmos' || raw.chainFamily === 'xrp'
      ? raw.chainFamily
      : undefined
  const storageOrigin = raw.storageOrigin === 'mongodb' || raw.storageOrigin === 'sheet' ? raw.storageOrigin : undefined
  const includeTokens = typeof raw.includeTokens === 'boolean' ? raw.includeTokens : undefined
  const customRpcUrl = typeof raw.customRpcUrl === 'string' && raw.customRpcUrl.trim() ? raw.customRpcUrl.trim() : undefined
  const skipPersist = raw.skipPersist === true ? true : undefined
  return {
    address: rawAddr,
    chain: normChain,
    ...(id ? { id } : {}),
    ...(label ? { label } : {}),
    ...(chainFamily ? { chainFamily } : {}),
    ...(storageOrigin ? { storageOrigin } : {}),
    ...(includeTokens !== undefined ? { includeTokens } : {}),
    ...(customRpcUrl ? { customRpcUrl } : {}),
    ...(skipPersist ? { skipPersist } : {}),
  }
}

export const makeTaskItemKey = (item: Pick<PublicTaskAddressItem, 'address' | 'chain'>): string =>
  `${normalizeChainSlug(item.chain, undefined, item.address)}:${item.address.trim().toLowerCase()}`

export const dedupePublicTaskItems = (items: ReadonlyArray<unknown>): PublicTaskAddressItem[] => {
  const seen = new Set<string>()
  const out: PublicTaskAddressItem[] = []
  for (const raw of items) {
    const clean = sanitizePublicTaskItem(raw)
    if (!clean) continue
    const key = makeTaskItemKey(clean)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

export const buildTaskScopeKey = (
  type: BackgroundTaskType,
  explicitScope?: string,
  items?: readonly PublicTaskAddressItem[],
): string => {
  const cleanScope = explicitScope?.trim()
  if (cleanScope) return `${type}:${cleanScope}`
  const keys = (items ?? []).map((it) => makeTaskItemKey(it)).sort()
  return `${type}:items:${keys.length}:${keys.slice(0, 6).join(',')}:${keys[keys.length - 1] ?? ''}`
}

export const isTaskActiveStatus = (status: BackgroundTaskStatus): boolean =>
  status === 'queued' || status === 'running' || status === 'paused'

export const findDuplicateActiveTask = (
  tasks: readonly BackgroundTaskRecord[],
  type: BackgroundTaskType,
  scopeKey: string,
): BackgroundTaskRecord | null =>
  tasks.find((t) => isTaskActiveStatus(t.status) && t.type === type && t.scopeKey === scopeKey) ?? null

export const pickNextRunnableTask = (tasks: readonly BackgroundTaskRecord[]): BackgroundTaskRecord | null => {
  if (tasks.some((t) => t.status === 'running' || t.status === 'paused')) return null
  return tasks.find((t) => t.status === 'queued') ?? null
}

export interface TaskBatchChunk {
  chain: string
  items: PublicTaskAddressItem[]
}

export const chunkTaskItemsForType = (
  type: BackgroundTaskType,
  items: readonly PublicTaskAddressItem[],
  batchSize: number = TASK_DEFAULT_BATCH_SIZE,
): TaskBatchChunk[] => {
  const effectiveSize = Math.max(1, Math.min(TASK_DEFAULT_BATCH_SIZE, Math.round(batchSize)))
  const clean = dedupePublicTaskItems(items)
  if (type === 'address-type-check') {
    const byChain = new Map<string, PublicTaskAddressItem[]>()
    for (const item of clean) {
      const list = byChain.get(item.chain) ?? []
      list.push(item)
      byChain.set(item.chain, list)
    }
    const chunks: TaskBatchChunk[] = []
    for (const [chain, bucket] of byChain.entries()) {
      for (let i = 0; i < bucket.length; i += effectiveSize) {
        chunks.push({ chain, items: bucket.slice(i, i + effectiveSize) })
      }
    }
    return chunks
  }
  const chunks: TaskBatchChunk[] = []
  for (let i = 0; i < clean.length; i += effectiveSize) {
    const slice = clean.slice(i, i + effectiveSize)
    chunks.push({ chain: slice[0]?.chain ?? 'ethereum', items: slice })
  }
  return chunks
}

export const enforceTaskCooldownSec = (_type: BackgroundTaskType, requestedSec?: number): number => {
  if (typeof requestedSec !== 'number' || !Number.isFinite(requestedSec)) return TASK_MIN_COOLDOWN_SEC
  return Math.max(TASK_MIN_COOLDOWN_SEC, Math.min(MAX_BATCH_PAUSE_SEC, Math.round(requestedSec)))
}

export const formatTasksChipLabel = (params: {
  tasks: readonly BackgroundTaskRecord[]
  reloadCount?: number
  pausedByVisibility?: boolean
}): string => {
  const { tasks, reloadCount = 0, pausedByVisibility = false } = params
  const active = tasks.filter((t) => isTaskActiveStatus(t.status))
  const running = active.find((t) => t.status === 'running') ?? active.find((t) => t.status === 'paused') ?? active[0]
  if (!running) return reloadCount > 0 ? `Tasks · Resume (${reloadCount})` : 'Tasks'
  const extraCount = active.length > 1 ? ` +${active.length - 1}` : ''
  const progress = running.total > 0 ? `${running.checked}/${running.total}` : `${running.checked}`
  if (pausedByVisibility) return `Tasks · ${progress} · hidden${extraCount}`
  if (running.status === 'paused') return `Tasks · ${progress} · paused${extraCount}`
  if (running.nextBatchInSec > 0) return `Tasks · ${progress} · ${running.nextBatchInSec}s${extraCount}`
  return `Tasks · ${progress}${extraCount}`
}

export const formatTaskCompletionToast = (task: BackgroundTaskRecord): string => {
  if (task.type === 'wallet-balance-check') {
    return `${task.label}: ${task.checked} checked, ${task.funded} funded, ${task.errors} errors`
  }
  return `${task.label}: ${task.checked} checked`
}

export const createTaskRecord = (params: {
  id: string; type: BackgroundTaskType; label: string; scopeKey: string
  items: PublicTaskAddressItem[]; cooldownSec?: number; sheetConfig?: BackgroundTaskRecord['sheetConfig']
}): BackgroundTaskRecord => {
  const now = new Date().toISOString()
  const isSheetScope = Boolean(params.sheetConfig)
  return {
    id: params.id, type: params.type, label: params.label, scopeKey: params.scopeKey,
    status: 'queued', checked: 0, total: params.items.length, nextBatchInSec: 0, currentBatch: 0,
    totalBatches: Math.max(1, chunkTaskItemsForType(params.type, params.items).length),
    cooldownSec: enforceTaskCooldownSec(params.type, params.cooldownSec),
    funded: 0, zero: 0, errors: 0, pendingItems: params.items, isSheetScope,
    ...(params.sheetConfig ? { sheetConfig: params.sheetConfig } : {}), createdAt: now, updatedAt: now,
  }
}
