// lib/vanity-pattern-list-helpers.ts — Pure search, full-list filter (including source & has-results), 25/page pagination, and memo comparators
import { getPatternRowError, isPatternRowEmpty } from '@/lib/vanity-pattern-row-validate'
import { matchHasTargetOrPatternResults, type TargetGroupStats, type VanityMatchSummaryInput } from '@/lib/vanity-patterns-data'
import {
  resolvePatternSource, type CompiledVanityPattern, type VanityPatternCounter,
  type VanityPatternInput, type VanityPatternMode, type VanityPatternSource,
  type VanityPerPatternCounters, type VanityTargetGroup,
} from '@/lib/vanity-rules'

export { getPatternRowError, isPatternRowEmpty }

export const PATTERNS_PER_PAGE = 25
export const EMPTY_PATTERN_STAT: VanityPatternCounter = { tested: 0, hits: 0 }

export type PatternModeFilter = 'all' | VanityPatternMode
export type PatternGroupFilter = 'all' | 'ungrouped' | string

export interface VanityPatternFilterState {
  search: string
  mode: PatternModeFilter
  group: PatternGroupFilter
  onlyInvalid: boolean
  onlyEmpty: boolean
  onlyHasResults?: boolean
}

export const DEFAULT_PATTERN_FILTER_STATE: VanityPatternFilterState = {
  search: '',
  mode: 'all',
  group: 'all',
  onlyInvalid: false,
  onlyEmpty: false,
  onlyHasResults: false,
}

export interface IndexedPatternItem {
  pattern: VanityPatternInput
  originalIndex: number
  rowId: string
  source: VanityPatternSource
  isEmpty: boolean
  error: string | null
  hasResults: boolean
}

export interface PatternFilterCounts {
  total: number
  matched: number
  invalid: number
  empty: number
  withResults: number
}

export interface FilteredPatternListResult {
  items: IndexedPatternItem[]
  invalidIndices: number[]
  counts: PatternFilterCounts
}

export interface PaginatedPatternListResult {
  items: IndexedPatternItem[]
  currentPage: number
  totalPages: number
  startIndex: number
}

export interface FilterPatternRowsContext {
  patternStats?: VanityPerPatternCounters
  results?: readonly VanityMatchSummaryInput[]
  groupStatsById?: ReadonlyMap<string, TargetGroupStats>
}

const matchesPatternSearch = (
  pattern: VanityPatternInput,
  index: number,
  queryLower: string,
  groupLabelById: ReadonlyMap<string, string>,
): boolean => {
  if (!queryLower) return true
  const mode = (pattern.mode ?? 'prefix').toLowerCase()
  const gLabel = (pattern.targetGroupId ? groupLabelById.get(pattern.targetGroupId) : undefined) ?? pattern.targetGroupLabel ?? ''
  const fields = [
    pattern.prefix,
    pattern.suffix,
    pattern.label ?? '',
    mode,
    gLabel,
    pattern.batchTag ?? '',
    pattern.sourceAddress ?? '',
    `#${index + 1}`,
  ]
  return fields.some((val) => val.toLowerCase().includes(queryLower))
}

export const filterPatternRows = (
  patterns: readonly VanityPatternInput[],
  targetGroups: readonly VanityTargetGroup[],
  filter: VanityPatternFilterState,
  context?: FilterPatternRowsContext,
): FilteredPatternListResult => {
  const queryLower = filter.search.trim().toLowerCase()
  const groupLabelById = new Map<string, string>(targetGroups.map((g) => [g.id, g.label]))
  const items: IndexedPatternItem[] = []
  const invalidIndices: number[] = []
  let emptyCount = 0
  let withResultsCount = 0
  const stats = context?.patternStats ?? {}
  const results = context?.results ?? []
  const groupStatsById = context?.groupStatsById

  for (let i = 0; i < patterns.length; i += 1) {
    const pattern = patterns[i]
    const rowId = pattern.id || `pat-${i}`
    const source = resolvePatternSource(pattern)
    const isEmpty = isPatternRowEmpty(pattern)
    const error = getPatternRowError(pattern, i)
    const hasResults = (stats[rowId]?.hits ?? 0) > 0 || matchHasTargetOrPatternResults(pattern, i, results, groupStatsById)
    if (isEmpty) emptyCount += 1
    if (error) invalidIndices.push(i)
    if (hasResults) withResultsCount += 1

    const mode: VanityPatternMode = pattern.mode ?? 'prefix'
    if (filter.mode !== 'all' && mode !== filter.mode) continue
    if (filter.group === 'ungrouped' && Boolean(pattern.targetGroupId)) continue
    if (filter.group !== 'all' && filter.group !== 'ungrouped' && pattern.targetGroupId !== filter.group) continue
    if (filter.onlyInvalid && !error) continue
    if (filter.onlyEmpty && !isEmpty) continue
    if (filter.onlyHasResults && !hasResults) continue
    if (!matchesPatternSearch(pattern, i, queryLower, groupLabelById)) continue

    items.push({ pattern, originalIndex: i, rowId, source, isEmpty, error, hasResults })
  }

  return {
    items,
    invalidIndices,
    counts: {
      total: patterns.length,
      matched: items.length,
      invalid: invalidIndices.length,
      empty: emptyCount,
      withResults: withResultsCount,
    },
  }
}

export const paginatePatternRows = <T,>(
  items: readonly T[],
  page: number,
  pageSize: number = PATTERNS_PER_PAGE,
): { items: T[]; currentPage: number; totalPages: number; startIndex: number } => {
  const safeSize = Math.max(1, pageSize)
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize))
  const currentPage = Math.max(1, Math.min(page, totalPages))
  const startIndex = (currentPage - 1) * safeSize
  return {
    items: items.slice(startIndex, startIndex + safeSize),
    currentPage,
    totalPages,
    startIndex,
  }
}

export const hasActivePatternFilters = (filter: VanityPatternFilterState): boolean =>
  Boolean(filter.search.trim()) || filter.mode !== 'all' || filter.group !== 'all' || filter.onlyInvalid || filter.onlyEmpty || Boolean(filter.onlyHasResults)

export const isSameCompiledPatternRow = (
  prev: CompiledVanityPattern | undefined,
  next: CompiledVanityPattern | undefined,
): boolean => {
  if (prev === next) return true
  if (!prev || !next) return false
  return (
    prev.id === next.id &&
    prev.mode === next.mode &&
    prev.label === next.label &&
    prev.customLabel === next.customLabel &&
    prev.cleanPrefix === next.cleanPrefix &&
    prev.cleanSuffix === next.cleanSuffix &&
    prev.length === next.length &&
    prev.alphaCount === next.alphaCount &&
    prev.effectiveHexChars === next.effectiveHexChars &&
    prev.probability === next.probability &&
    prev.oddsOneIn === next.oddsOneIn &&
    prev.warning === next.warning
  )
}
