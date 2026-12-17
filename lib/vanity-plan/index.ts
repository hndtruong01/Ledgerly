// lib/vanity-plan/index.ts — Public exports for Vanity Address Plan builder, slot allocation, defaults, and types
export {
  ALL_VANITY_PLAN_KINDS,
  buildPlan,
  createDefaultAddressPlanConfig,
  DEFAULT_ENABLED_PLAN_KINDS,
  formatPlanBatchTag,
  formatPlanPatternLabel,
  formatShortPlanAddress,
  MAX_PLAN_ADDRESSES,
  MAX_PLAN_PATTERNS,
  normalizeAddressPlanConfig,
} from './build-plan'
export type {
  AddressPlanItemConfig,
  AddressPlanPerAddressOdds,
  AddressPlanSlotAllocation,
  BuildPlanOptions,
  PlanContainsMode,
  PlanFixedStyle,
  PlanOverlapMode,
  PlannedVanityPattern,
  PlanSlotInfo,
  PlanSlotRole,
  TypesPerAddressEntry,
  TypesPerAddressMap,
  VanityPlanBuildResult,
  VanityPlanCombinedEstimate,
  VanityPlanKind,
  VanityPlanRunMode,
  VanityPlanTypeParams,
} from './types'
export { computeAddressSlotAllocation } from './slot-allocation'
export { computePerAddressOdds, dedupeAndSuppressSubsets, extractAnchoredConstraintMap } from './overlap-dedupe'
export {
  applyAddressesToPlanState,
  computePickableSourceCounts,
  filterPickableBySource,
  isValidEvmAddressInput,
  parsePastedEvmAddresses,
  removeAddressesFromPlanState,
  type AddressPlanSourceCounts,
  type AddressPlanSourceFilter,
  type ParsedPasteAddressesResult,
} from './address-input'
export { mergePlanPatternsIntoRows, type MergePlanPatternsResult } from './merge-plan'
export {
  applyKindsToAllConfigs,
  applySettingsToConfigs,
  createDefaultPlanTypeParams,
  formatFixedSkipNote,
  formatPlanChipSummary,
  normalizePlanKindList,
  normalizePlanTypeParams,
  parseCustomSlotList,
  parseStoredPlanDefaultKinds,
  parseStoredPlanDefaultSettings,
  PLAN_DEFAULT_KINDS_STORAGE_KEY,
  PLAN_DEFAULT_SETTINGS_STORAGE_KEY,
  PLAN_KIND_LABELS,
  togglePlanKind,
  type PlanDefaultSettings,
} from './default-kinds'
export {
  ADDRESS_PLAN_ROWS_PER_PAGE,
  filterPlanAddresses,
  paginatePlanAddresses,
  summarizeAddressPlanRow,
  type AddressPlanFilterCounts,
  type AddressPlanRowStatusFilter,
  type AddressPlanRowSummary,
  type FilteredAddressPlanRows,
} from './row-filter'
export {
  computeQuickSelectPlan,
  countSelectedVisibleOptions,
  parseCustomTopCount,
  QUICK_SELECT_TOP_PRESETS,
  type QuickSelectCandidate,
  type QuickSelectCounts,
  type QuickSelectMode,
  type QuickSelectParams,
  type QuickSelectResult,
} from './quick-select'
