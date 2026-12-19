// lib/partial-key-recovery/index.ts — Public API for Partial Key Recovery combinadics, sharding, and resumption
export type {
  BlankSlot,
  ContiguousBlankRange,
  KeyGranularity,
  KeyRecoveryCursor,
  KeyRecoveryShard,
  KeyRecoverySpeedEstimate,
  ParsedKeyTemplate,
} from './recovery-types'

export {
  computeOptimalDpMaskBits,
  createKangarooJumpTable,
  findContiguousBlankRange,
  solveKangarooCollision,
  type KangarooJumpTable,
} from './kangaroo-math'

export {
  parseSecp256k1PublicKey,
  recoverPublicKeyFromRpcTx,
  resolvePublicKeyFromTxHash,
  type ParsedPublicKeyInfo,
} from './public-key-resolver'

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
  pushRecoveryKangarooProgress,
  pushRecoveryShardProgress,
  recordRecoveryLogMatch,
  resetRecoveryLogForRun,
  setRecoveryLogRunStatus,
  syncIdleRecoveryShards,
  type RecoveryEngineMode,
  type RecoveryLogEvent,
  type RecoveryMatchSaveState,
  type RecoveryRecentMatchSnapshot,
  type RecoveryShardCardSnapshot,
  type RecoveryWorkerCardStatus,
  type RecoveryWorkerLogSnapshot,
  type RecoveryWorkerLogState,
} from './worker-log'

export type {
  LocalTemplateEntry,
  RecoveryHistoryFilter,
  RecoveryHistoryRecord,
  RecoveryHistorySource,
  RecoveryHistoryStatus,
  RecoveryHistorySyncState,
  RecoveryKangarooMeta,
  ShardRangeCheckpoint,
} from './history-types'

export {
  computeSummaryFromShards,
  sanitizeRecoveryHistoryRecord,
  stripForbiddenTemplateFields,
  toRemoteSyncPayload,
} from './history-sanitize'

export {
  clearLocalTemplates,
  computeMaskedTemplatePreview,
  computeShardCheckpoints,
  filterRecoveryHistory,
  getLocalTemplate,
  isRecordResumable,
  loadLocalTemplates,
  loadRecoveryHistory,
  loadSaveTemplatesLocallyFlag,
  MAX_RECOVERY_HISTORY,
  mergeRecoveryHistory,
  PKR_HISTORY_KEY,
  PKR_SAVE_TEMPLATES_KEY,
  PKR_TEMPLATES_KEY,
  saveLocalTemplate,
  saveRecoveryHistory,
  setSaveTemplatesLocallyFlag,
} from './history-storage'

export {
  clearRemoteRecoveryHistory,
  deleteRemoteRecoveryHistory,
  fetchRemoteRecoveryHistory,
  getRecordsNeedingRemoteSync,
  pushRemoteRecoveryHistory,
  pushRemoteRecoveryHistoryBatch,
  type FetchRemoteHistoryResult,
} from './history-sync'

export {
  buildRecoveryHistoryRecord,
  type BuildHistoryRecordInput,
} from './history-builder'

export {
  bigIntCeilSqrt,
  BSGS_MAX_BABY_STEPS,
  BSGS_MAX_BITS,
  BSGS_MAX_COMBINATIONS,
  computeRangeBits,
  estimateBsgsParams,
  selectRecoveryEngine,
  type EngineSelectionResult,
} from './engine-selector'

export {
  batchProjectiveToAffineX,
  isPointInfinity,
  pointToEvmAddress,
  prepareBsgsTarget,
  verifyBsgsCandidate,
  type BsgsSolution,
} from './bsgs-math'

export {
  startBsgsSearch,
  type BsgsProgressUpdate,
  type BsgsRunnerHandle,
  type BsgsRunnerInput,
} from './bsgs-runner'

export { pushRecoveryBsgsProgress } from './worker-log'
export type { RecoveryBsgsMeta } from './history-types'
