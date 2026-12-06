// scripts/test-vanity-pattern-list-ui.ts — Offline unit tests for 500-row Vanity pattern list search, filters, 25/page pagination, and compiled-row stability
import { compileVanityConfig, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '../lib/vanity'
import {
  DEFAULT_PATTERN_FILTER_STATE,
  filterPatternRows,
  getPatternRowError,
  isPatternRowEmpty,
  isSameCompiledPatternRow,
  paginatePatternRows,
  PATTERNS_PER_PAGE,
} from '../lib/vanity-pattern-list-helpers'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}

const make500Patterns = (): VanityPatternInput[] => {
  const out: VanityPatternInput[] = []
  for (let i = 0; i < MAX_VANITY_PATTERNS; i += 1) {
    const hex = i.toString(16).padStart(4, '0')
    if (i === 121) {
      out.push({ id: `pat-${i}`, mode: 'prefix', prefix: 'zzzz', suffix: '', label: 'broken-hex' })
    } else if (i === 241) {
      out.push({ id: `pat-${i}`, mode: 'prefix', prefix: '', suffix: '', label: 'blank-row' })
    } else if (i % 10 === 0) {
      out.push({ id: `pat-${i}`, mode: 'suffix', prefix: '', suffix: hex, label: `vip-${i}`, targetGroupId: 'grp-vip', targetGroupLabel: 'VIP' })
    } else {
      out.push({ id: `pat-${i}`, mode: 'prefix', prefix: hex, suffix: '' })
    }
  }
  return out
}

const GROUPS: VanityTargetGroup[] = [{ id: 'grp-vip', label: 'VIP', mode: 'and-all', minRules: 2, enforcement: 'worker' }]

function main(): void {
  const rows = make500Patterns()

  const allRes = filterPatternRows(rows, GROUPS, DEFAULT_PATTERN_FILTER_STATE)
  assert(allRes.counts.total === 500 && allRes.counts.matched === 500, 'full list has 500 items')
  assert(allRes.counts.invalid === 1 && allRes.invalidIndices[0] === 121, 'identifies exact invalid row across all 500 rows')
  assert(allRes.counts.empty === 1 && isPatternRowEmpty(rows[241]), 'identifies exact empty row across all 500 rows')
  console.log('PASS case 1: full-list scan at 500 rows computes total=500, invalid=1 (#121), empty=1 (#241)')

  const page1 = paginatePatternRows(allRes.items, 1, PATTERNS_PER_PAGE)
  const page20 = paginatePatternRows(allRes.items, 20, PATTERNS_PER_PAGE)
  const clampedPage = paginatePatternRows(allRes.items, 99, PATTERNS_PER_PAGE)
  assert(PATTERNS_PER_PAGE === 25, 'reuses 25/page pagination size')
  assert(page1.totalPages === 20 && page1.items.length === 25 && page1.startIndex === 0, 'page 1 slices first 25 rows')
  assert(page20.items.length === 25 && page20.items[0].originalIndex === 475 && page20.items[24].originalIndex === 499, 'page 20 preserves originalIndex 475..499')
  assert(clampedPage.currentPage === 20, 'out-of-range page clamps cleanly to totalPages')
  console.log('PASS case 2: 25/page pagination spans 20 pages for 500 rows and preserves originalIndex')

  const searchRes = filterPatternRows(rows, GROUPS, { ...DEFAULT_PATTERN_FILTER_STATE, search: 'vip-490' })
  assert(searchRes.items.length === 1 && searchRes.items[0].originalIndex === 490, 'search finds item #490 beyond page 1')
  console.log('PASS case 3: full-list search locates #vip-490 beyond page 1 while keeping originalIndex=490')

  const modeRes = filterPatternRows(rows, GROUPS, { ...DEFAULT_PATTERN_FILTER_STATE, mode: 'suffix' })
  assert(modeRes.items.length === 50 && modeRes.items.every((x) => x.pattern.mode === 'suffix'), 'mode filter selects all 50 suffix rows')
  const groupRes = filterPatternRows(rows, GROUPS, { ...DEFAULT_PATTERN_FILTER_STATE, group: 'grp-vip' })
  const ungroupedRes = filterPatternRows(rows, GROUPS, { ...DEFAULT_PATTERN_FILTER_STATE, group: 'ungrouped' })
  assert(groupRes.items.length === 50 && ungroupedRes.items.length === 450, 'group and ungrouped filters partition all 500 rows cleanly')
  console.log('PASS case 4: mode and group/ungrouped filters partition all 500 rows accurately')

  const invalidRes = filterPatternRows(rows, GROUPS, { ...DEFAULT_PATTERN_FILTER_STATE, onlyInvalid: true })
  const emptyRes = filterPatternRows(rows, GROUPS, { ...DEFAULT_PATTERN_FILTER_STATE, onlyEmpty: true })
  assert(invalidRes.items.length === 1 && invalidRes.items[0].originalIndex === 121 && getPatternRowError(rows[121], 121) !== null, 'invalid filter isolates row 121')
  assert(emptyRes.items.length === 1 && emptyRes.items[0].originalIndex === 241, 'empty filter isolates row 241')
  console.log('PASS case 5: invalid and empty filters isolate rows #121 and #241 from full 500-row list')

  const valid500 = rows.map((r, i) => (i === 121 ? { ...r, prefix: 'beef' } : r))
  const c1 = compileVanityConfig({ patterns: valid500, targetGroups: GROUPS })
  const edited = valid500.map((r, i) => (i === 0 ? { ...r, suffix: 'cafe' } : r))
  const c2 = compileVanityConfig({ patterns: edited, targetGroups: GROUPS })
  assert(c1.compiledPatterns[0] !== c2.compiledPatterns[0] && !isSameCompiledPatternRow(c1.compiledPatterns[0], c2.compiledPatterns[0]), 'edited row compiled entry differs')
  assert(c1.compiledPatterns[1] !== c2.compiledPatterns[1] && isSameCompiledPatternRow(c1.compiledPatterns[1], c2.compiledPatterns[1]), 'unedited sibling compiled entry passes equality comparator')
  console.log('PASS case 6: isSameCompiledPatternRow detects edited row #0 change while matching all unedited sibling compiled records')
}

main()
