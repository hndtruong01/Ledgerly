// lib/partial-key-recovery/index.ts — Public API for Partial Key Recovery combinadics, sharding, and resumption
export type {
  BlankSlot,
  KeyGranularity,
  KeyRecoveryCursor,
  KeyRecoveryShard,
  KeyRecoverySpeedEstimate,
  ParsedKeyTemplate,
} from './recovery-types'

export type {
  PartialKeyRecoveryWorkerStartPayload,
  PartialKeyRecoveryLogSample,
  PartialKeyRecoveryProgressEvent,
  PartialKeyRecoveryMatchEvent,
  PartialKeyRecoveryFinishedEvent,
  PartialKeyRecoveryErrorEvent,
  PartialKeyRecoveryWorkerMessage,
} from './worker-types'

export {
  parseKeyTemplate,
  sanitizeKeyTemplateInput,
} from './key-template'

export {
  fillInToIndex,
  indexToFillIn,
  indexToPrivateKey,
  materializePrivateKey,
  privateKeyToIndex,
} from './enumerator'

export {
  createRecoveryShards,
  findShardForIndex,
} from './sharding'

export {
  advanceRecoveryCursor,
  createRecoveryCursor,
  getNextKeyIndex,
} from './cursor'

export {
  computeSpeedEstimate,
  formatCombinationCount,
  formatRecoveryDuration,
} from './estimates'

export {
  runPartialKeyRecoverySearch,
} from './worker-runner'

export {
  startPartialKeyRecoveryPool,
  type PartialKeyRecoveryPoolOptions,
  type PartialKeyRecoveryPoolHandle,
} from './pool'

export {
  clearSavedRecoveryProgress,
  computeBigIntPercent,
  computeTemplateSignature,
  loadSavedRecoveryProgress,
  saveRecoveryProgress,
  type PersistedRecoveryProgress,
} from './storage'

export {
  buildRecoveryLogSnapshot,
  clearRecoveryWorkerLog,
  createRecoveryLogState,
  flushRecoveryLogIfDue,
  forceRecoveryLogSnapshot,
  PKR_LOG_INTERVAL_MS,
  PKR_LOG_RING_CAPACITY,
  pushRecoveryShardProgress,
  recordRecoveryLogMatch,
  resetRecoveryLogForRun,
  setRecoveryLogRunStatus,
  syncIdleRecoveryShards,
  type RecoveryLogEvent,
  type RecoveryMatchSaveState,
  type RecoveryRecentMatchSnapshot,
  type RecoveryShardCardSnapshot,
  type RecoveryWorkerCardStatus,
  type RecoveryWorkerLogSnapshot,
  type RecoveryWorkerLogState,
} from './worker-log'
