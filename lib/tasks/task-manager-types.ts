// lib/tasks/task-manager-types.ts — Shared domain types for the unified global background task manager (address-type-check & wallet-balance-check)
import type { AddressClassification } from '@/lib/address-type'
import type { SheetCheckScopeMode } from '@/lib/sheets/balance-state'
import type { ChainFamily, RowBalanceState, StoredContractType, WalletStorageOrigin } from '@/types/wallet'

export type BackgroundTaskType = 'address-type-check' | 'wallet-balance-check'

export type BackgroundTaskStatus = 'queued' | 'running' | 'paused' | 'done' | 'cancelled' | 'error'

export interface PublicTaskAddressItem {
  address: string
  chain: string
  id?: string
  label?: string
  chainFamily?: ChainFamily
  storageOrigin?: WalletStorageOrigin
  includeTokens?: boolean
  customRpcUrl?: string
  skipPersist?: boolean
}

export interface TypeCheckBatchPatchItem {
  address: string
  chain: string
  id?: string
  contractType: StoredContractType
  displayLabel: string
}

export interface TypeCheckBatchResult {
  type: 'address-type-check'
  batchIndex: number
  chain: string
  checkedAt: string
  items: TypeCheckBatchPatchItem[]
  classifications: Record<string, AddressClassification>
}

export interface WalletBalanceBatchPatchItem {
  address: string
  chain: string
  id?: string
  label?: string
  storageOrigin?: WalletStorageOrigin
  balanceState: RowBalanceState
  syncFailed?: boolean
}

export interface WalletBalanceBatchResult {
  type: 'wallet-balance-check'
  batchIndex: number
  checkedAt: string
  items: WalletBalanceBatchPatchItem[]
  funded: number
  zero: number
  errors: number
  notSyncedCount: number
}

export type BackgroundTaskBatchResult = TypeCheckBatchResult | WalletBalanceBatchResult

export interface SheetTaskRunConfig {
  mode: SheetCheckScopeMode
  olderThanHours: number
  includeRunResults: boolean
  allowedMineAddresses: string[]
  targetChain?: string
  customRpcUrl?: string
}

export interface BackgroundTaskRecord {
  id: string
  type: BackgroundTaskType
  label: string
  scopeKey: string
  status: BackgroundTaskStatus
  checked: number
  total: number
  nextBatchInSec: number
  currentBatch: number
  totalBatches: number
  cooldownSec: number
  funded: number
  zero: number
  errors: number
  pendingItems: PublicTaskAddressItem[]
  isSheetScope?: boolean
  sheetConfig?: SheetTaskRunConfig
  errorMessage?: string
  createdAt: string
  updatedAt: string
}

export interface PersistedTaskEntry {
  id: string
  type: BackgroundTaskType
  label: string
  scopeKey: string
  checked: number
  total: number
  cooldownSec: number
  funded: number
  zero: number
  errors: number
  pendingItems: PublicTaskAddressItem[]
  createdAt: string
  updatedAt: string
}

export interface PersistedTasksSnapshot {
  version: 1
  tasks: PersistedTaskEntry[]
  updatedAt: string
}

export interface EnqueueTaskResponse {
  accepted: boolean
  taskId?: string
  reason?: 'duplicate' | 'empty'
  existingTaskId?: string
}

export type TaskBatchCallback = (
  task: BackgroundTaskRecord,
  batch: BackgroundTaskBatchResult,
) => void | Promise<void>
