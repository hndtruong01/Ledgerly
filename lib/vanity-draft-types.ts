// lib/vanity-draft-types.ts — Versioned schema types and defaults for Vanity working draft storage
import type { Base58WorkingPatternState } from '@/lib/vanity-pattern-storage'
import type { AddressPlanItemConfig, VanityPlanKind, VanityPlanRunMode } from '@/lib/vanity-plan/types'
import { ALL_VANITY_PLAN_KINDS } from '@/lib/vanity-plan/build-plan'
import { MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPatternMode, type VanityStopMode, type VanityTargetGroup } from '@/lib/vanity-rules'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-core'
import type { VanitySeedWordCount } from '@/lib/vanity-seed-words'

export const VANITY_DRAFT_SCHEMA_VERSION = 2
export const VANITY_DRAFT_STORAGE_KEY = 'ledgerly.vanity.draft.v2'
export const VANITY_DRAFT_IDB_NAME = 'ledgerly_vanity_drafts'
export const VANITY_DRAFT_IDB_STORE = 'drafts'
export const VANITY_DRAFT_IDB_KEY = 'active'
export const MAX_DRAFT_PATTERNS = MAX_VANITY_PATTERNS
export const MAX_DRAFT_ADDRESSES = 500
export const DEFAULT_DRAFT_SAVE_DEBOUNCE_MS = 350

export interface VanityDraftAddressPlan {
  addresses: string[]
  configs: Record<string, AddressPlanItemConfig>
  defaultKinds: VanityPlanKind[]
  groupByAddress: boolean
  planRunMode: VanityPlanRunMode
  dropFulfilledPatterns: boolean
}

export interface VanityDraftOptions {
  chainMode: 'evm' | 'base58'
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  targetSeconds: number
  maxRunMinutes: number
  maxAttemptsCap: number
  autoSaveMatches: boolean
  generationMode: 'raw-key' | 'seed-12'
  seedScanMode: VanitySeedScanMode
  seedWordCount: VanitySeedWordCount
  sort?: string
  histSort?: string
}

export interface VanityDraftState {
  v: typeof VANITY_DRAFT_SCHEMA_VERSION
  updatedAt: number
  patterns: VanityPatternInput[]
  targetGroups: VanityTargetGroup[]
  addressPlan: VanityDraftAddressPlan
  options: VanityDraftOptions
  base58?: Base58WorkingPatternState
}

export interface CompactVanityPattern {
  i: string
  m: VanityPatternMode
  src?: 'p' | 'm'
  p?: string
  s?: string
  e?: 'evm' | 'base58'
  l?: number
  f?: 1
  cs?: 1
  d?: 1
  lb?: string
  la?: 1
  tm?: number
  cc?: Array<{ char: string; count: number }>
  cm?: 'exact'
  pl?: 'min' | 'exact'
  fp?: Record<number, string>
  sb?: string[]
  sa?: string
  pk?: string
  bt?: string
  gi?: string
  gl?: string
}

export interface CompactTargetGroup {
  i: string
  l: string
  m: 'and-all' | 'any' | 'min-k'
  k: number
  e: 'worker' | 'save-gate'
  tm?: number
}

export interface CompactAddressPlanConfig {
  ek: VanityPlanKind[]
  pl?: number
  sl?: number
  bpl?: number
  bsl?: number
  fc?: number
  fs?: AddressPlanItemConfig['fixedStrategy']
  fsd?: number
  fb?: number
  fms?: number[]
  cl?: number
  cm?: 'random'
  csd?: number
  co?: number
  om?: 'up-to' | 'allow'
  omp?: number
  tm?: number
  cs?: 1
  lb?: string
}

export interface CompactAddressPlan {
  a: string[]
  c?: Record<string, CompactAddressPlanConfig>
  dk?: VanityPlanKind[]
  ga?: 1
  rm?: '1by1'
  df?: 0
}

export interface CompactVanityOptions {
  cm?: 'b58'
  w?: number
  sm?: VanityStopMode
  tm?: number
  ts?: number
  mr?: number
  ma?: number
  sv?: 1
  gm?: 'seed-12'
  ss?: VanitySeedScanMode
  sw?: 24
  srt?: string
  hs?: string
}

export interface CompactVanityDraftV2 {
  v: typeof VANITY_DRAFT_SCHEMA_VERSION
  ts: number
  p: CompactVanityPattern[]
  g?: CompactTargetGroup[]
  ap?: CompactAddressPlan
  o?: CompactVanityOptions
  b58?: {
    c: Base58WorkingPatternState['chain']
    m: Base58WorkingPatternState['mode']
    p: string
    cs: 0 | 1
    sm?: 'seed-12'
  }
}

export const createEmptyAddressPlanDraft = (): VanityDraftAddressPlan => ({
  addresses: [],
  configs: {},
  defaultKinds: [],
  groupByAddress: false,
  planRunMode: 'together',
  dropFulfilledPatterns: true,
})

export const createDefaultVanityDraftOptions = (): VanityDraftOptions => ({
  chainMode: 'evm',
  workerCount: 4,
  stopMode: 'matches',
  targetMatches: 5,
  targetSeconds: 30,
  maxRunMinutes: 10,
  maxAttemptsCap: 50_000_000,
  autoSaveMatches: false,
  generationMode: 'raw-key',
  seedScanMode: 'main',
  seedWordCount: 12,
  sort: 'attempts:asc',
  histSort: 'time:desc',
})

export const createDefaultVanityDraftState = (includeDefaultPattern: boolean = false): VanityDraftState => ({
  v: VANITY_DRAFT_SCHEMA_VERSION,
  updatedAt: Date.now(),
  patterns: includeDefaultPattern ? [{ id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' }] : [],
  targetGroups: [],
  addressPlan: createEmptyAddressPlanDraft(),
  options: createDefaultVanityDraftOptions(),
})

export const isPlanKind = (v: unknown): v is VanityPlanKind =>
  typeof v === 'string' && ALL_VANITY_PLAN_KINDS.some((k) => k === v)
