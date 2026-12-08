// lib/vanity-rules.ts — Per-pattern vanity modes (including fixed-positions & multi-substring AND), 2^160 space counts, odds, and formatting helpers
import type { VanityAddressSpaceInfo, VanityOddsDisplayMode } from '@/lib/vanity-address-space'
import { computeEvmAddressSpaceCount } from '@/lib/vanity-address-space'
import type {
  VanityCharCountComparator,
  VanityCharCountTarget,
} from '@/lib/vanity-char-count'
import type { FixedPositionMap } from '@/lib/vanity-fixed-positions'
import type { VanityPalindromeLengthMode } from '@/lib/vanity-palindrome'

export { compileVanityConfig } from '@/lib/vanity-compile'
export { computeEvmAddressSpaceCount }
export type {
  FixedPositionMap,
  VanityAddressSpaceInfo,
  VanityCharCountComparator,
  VanityCharCountTarget,
  VanityOddsDisplayMode,
  VanityPalindromeLengthMode,
}

export const WARN_VANITY_HEX_LENGTH = 8
export const WARN_EXPECTED_SECONDS = 36_000
export const CONFIRM_EXPECTED_SECONDS = 86_400
export const MAX_ALLOWED_EXPECTED_SECONDS = 2_592_000
export const MAX_VANITY_HEX_LENGTH = 12
export const MAX_VANITY_PATTERNS = 500
export const MAX_VANITY_PATTERN_LABEL_LENGTH = 30

export type VanityPatternMode =
  | 'prefix'
  | 'suffix'
  | 'both'
  | 'contains'
  | 'repeat-start'
  | 'repeat-anywhere'
  | 'mirror'
  | 'same-ends'
  | 'char-count'
  | 'palindrome-anywhere'
  | 'multi-substring-and'
  | 'fixed-positions'

export type VanityMatchMode = VanityPatternMode | 'either'
export type VanityStopMode = 'matches' | 'duration' | 'manual'
export type VanityStopReason =
  | 'Target matches reached'
  | 'Time limit reached'
  | 'Attempts limit reached'
  | 'User stop'
  | 'Interrupted by reload'

export type VanityTargetGroupMode = 'and-all' | 'any' | 'min-k'
export type VanityTargetGroupEnforcement = 'worker' | 'save-gate'
export type VanityMultiAndEncoding = 'evm' | 'base58'
export type VanityPatternSource = 'plan' | 'manual'

export interface VanityTargetGroup {
  id: string
  label: string
  mode: VanityTargetGroupMode
  minRules: number
  enforcement: VanityTargetGroupEnforcement
  targetMatches?: number
}

export interface CompiledTargetGroupSummary {
  id: string; label: string; mode: VanityTargetGroupMode; minRules: number; totalRules: number
  enforcement: VanityTargetGroupEnforcement; targetMatches?: number; effectivePositions: number
  probability: number; oddsOneIn: number; conflicts: string[]; exceedsOver9: boolean
}

export interface VanityPatternInput {
  id: string
  mode?: VanityPatternMode
  source?: VanityPatternSource
  encoding?: VanityMultiAndEncoding
  prefix: string
  suffix: string
  length?: number
  freeChars?: boolean
  caseSensitive?: boolean
  label?: string
  labelAuto?: boolean
  disabled?: boolean
  targetMatches?: number
  charCounts?: VanityCharCountTarget[]
  charCountComparator?: VanityCharCountComparator
  palindromeLengthMode?: VanityPalindromeLengthMode
  substrings?: string[]
  fixedPositions?: FixedPositionMap
  sourceAddress?: string
  patternKind?: string
  batchTag?: string
  targetGroupId?: string
  targetGroupLabel?: string
}

export const resolvePatternSource = (pat: Pick<VanityPatternInput, 'id' | 'source' | 'sourceAddress' | 'batchTag'>): VanityPatternSource => {
  if (pat.source === 'plan' || pat.source === 'manual') return pat.source
  if (pat.sourceAddress?.trim() || pat.id.startsWith('plan-') || pat.batchTag?.startsWith('plan-')) return 'plan'
  return 'manual'
}

export interface CompiledVanityPattern {
  id: string; mode: VanityPatternMode; source?: VanityPatternSource; encoding?: VanityMultiAndEncoding; label: string; customLabel?: string
  cleanPrefix: string; cleanSuffix: string; length: number; freeChars: boolean; caseSensitive: boolean
  alphaCount: number; effectiveHexChars: number; probability: number; oddsOneIn: number
  matchingSpaceCount?: VanityAddressSpaceInfo; targetMatches?: number
  charCounts?: VanityCharCountTarget[]; charCountComparator?: VanityCharCountComparator
  palindromeLengthMode?: VanityPalindromeLengthMode; substrings?: string[]; fixedPositions?: FixedPositionMap
  warning?: string | null; sourceAddress?: string; patternKind?: string; batchTag?: string
  targetGroupId?: string; targetGroupLabel?: string
  targetGroupMode?: VanityTargetGroupMode; targetGroupMinRules?: number; targetGroupEnforcement?: VanityTargetGroupEnforcement
  targetGroupTargetMatches?: number
}

export interface VanityPatternCounter { tested: number; hits: number }
export type VanityPerPatternCounters = Record<string, VanityPatternCounter>

export interface VanityPatternMatchResult {
  label: string; customLabel?: string; matchedPatternIds: string[]; matchedLabels: string[]
  matchedCustomLabels?: string[]; highlightRanges: Array<[number, number]>
  sourceAddress?: string; patternKind?: string; batchTag?: string
  targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
}

export interface VanitySearchConfigValidation {
  valid: boolean; compiledPatterns: CompiledVanityPattern[]; combinedProbability: number
  combinedExpectedAttempts: number; combinedSpaceCount?: VanityAddressSpaceInfo
  maxHexChars: number; exceedsWarningThreshold: boolean; nearImpossibleWarnings?: string[]
  targetGroupSummaries?: CompiledTargetGroupSummary[]; error: string | null
}

export const formatDurationEta = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 0.1s'
  if (seconds < 1) return `${Math.max(0.1, seconds).toFixed(1)}s`
  if (seconds < 60) return `~${Math.ceil(seconds)}s`
  if (seconds < 3600) return `~${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
  if (seconds < 86400) return `~${(seconds / 3600).toFixed(1)} hrs`
  if (seconds < 86400 * 365 * 100) return `~${(seconds / 86400).toFixed(1)} days`
  return '> 100 yrs'
}

export const formatProbabilityReadout = (attempts: number, expectedAttempts: number): { text: string; barPct: number } => {
  if (attempts <= 0 || expectedAttempts <= 0) return { text: '0.000%', barPct: 0 }
  const prob = 1 - Math.exp(-attempts / expectedAttempts)
  const pct = prob * 100
  const barPct = Math.min(100, Math.max(0, pct))
  if (pct <= 0) return { text: '0.000%', barPct: 0 }
  if (pct < 0.001) return { text: `${pct.toExponential(3)}%`, barPct }
  return { text: `${Math.min(99.999, pct).toFixed(3)}%`, barPct }
}

export const addPatternToVanityList = (
  prevPatterns: readonly VanityPatternInput[],
  entry: VanityPatternInput
): VanityPatternInput[] => {
  const normMode = entry.mode ?? 'prefix'
  const normPre = (entry.prefix || '').trim().toLowerCase()
  const normSuf = (entry.suffix || '').trim().toLowerCase()
  const normCs = Boolean(entry.caseSensitive)

  if (
    prevPatterns.length === 1 &&
    !(prevPatterns[0].prefix || '').trim() &&
    !(prevPatterns[0].suffix || '').trim() &&
    prevPatterns[0].mode !== 'palindrome-anywhere'
  ) {
    return [entry]
  }

  const isDuplicate = prevPatterns.some((p) => {
    const pMode = p.mode ?? 'prefix'
    const pPre = (p.prefix || '').trim().toLowerCase()
    const pSuf = (p.suffix || '').trim().toLowerCase()
    const pCs = Boolean(p.caseSensitive)
    return pMode === normMode && pPre === normPre && pSuf === normSuf && pCs === normCs
  })
  if (isDuplicate || prevPatterns.length >= MAX_VANITY_PATTERNS) return [...prevPatterns]
  return [...prevPatterns, entry]
}
