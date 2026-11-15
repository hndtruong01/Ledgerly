// lib/address-traits/index.ts — Public entry point for unified address trait detection, cohort uniqueness, drift, and speed-calibrated ranking
export { detect, detectFromBody } from './detect'
export { ALL_TRAIT_KINDS, buildCohortTraitIndex, formatCohortExclusivity, TRAIT_KIND_META } from './cohort'
export { computeRarityDrift } from './drift'
export { buildTraitPatternMapping, type PatternMappingResult } from './pattern-map'
export { buildFeasibilityCrossRef, classifyFeasibilityQuadrant, rank } from './rank'
export {
  DEFAULT_PER_WORKER_BASELINE_SPEED,
  getBaselineFallbackSpeed,
  MEASURED_SPEED_STORAGE_KEY,
  readStoredMeasuredVanitySpeed,
  resolveTraitSpeedCalibration,
  saveMeasuredVanitySpeed,
} from './speed-store'
export type * from './types'
