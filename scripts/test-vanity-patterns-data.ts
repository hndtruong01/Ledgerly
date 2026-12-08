// scripts/test-vanity-patterns-data.ts — Offline tests for collapsible Vanity patterns data layer (tagging, group stats, auto view mode, highlight ranges, 500 patterns)
import assert from 'node:assert/strict'
import { buildPlan } from '../lib/vanity-plan/build-plan'
import {
  buildPlanEntrySummaries,
  computeMatchHighlightRanges,
  computePatternHighlightRanges,
  computeTargetGroupStats,
  partitionPatternSections,
  PATTERNS_AUTO_FULL_MAX,
  resolvePatternsViewMode,
  sortGroupStatsResultsFirst,
  tagVanityPatterns,
} from '../lib/vanity-patterns-data'
import type { VanityPatternInput, VanityTargetGroup } from '../lib/vanity-rules'

// Case 1: Source (address plan vs manual) & Target Group tagging + section partitioning
const runCase1 = (): void => {
  const addr1 = '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01'
  const built = buildPlan([addr1], { [addr1]: ['prefix', 'suffix'] }, { groupByAddress: true })
  assert.ok(built.patterns.every((p) => p.source === 'plan'))
  const manualPat: VanityPatternInput = { id: 'man-1', mode: 'prefix', prefix: 'cafe', suffix: '', label: 'CafeManual' }
  const badPat: VanityPatternInput = { id: 'bad-1', mode: 'prefix', prefix: 'zzzz', suffix: '' }
  const emptyPat: VanityPatternInput = { id: 'emp-1', mode: 'prefix', prefix: '', suffix: '' }
  const groups = built.targetGroups ?? []
  const tagged = tagVanityPatterns([...built.patterns, manualPat, badPat, emptyPat], groups)
  assert.equal(tagged[0].source, 'plan')
  assert.ok(tagged[0].targetGroupId)
  assert.ok(tagged[0].targetGroupLabel)
  const manualTagged = tagged.find((t) => t.rowId === 'man-1')
  assert.equal(manualTagged?.source, 'manual')
  assert.equal(manualTagged?.targetGroupId, null)
  const sections = partitionPatternSections(tagged)
  assert.equal(sections.planItems.length, built.patterns.length)
  assert.equal(sections.manualItems.length, 1)
  assert.equal(sections.invalidItems.length, 1)
  assert.equal(sections.emptyItems.length, 1)
  console.log('PASS case 1: patterns tagged with source (plan/manual) & targetGroup and partitioned into sections')
}

// Case 2: Per-group stats (searching, done, idle, hits vs target, progress, lastHitAtMs, matched labels, float sorting)
const runCase2 = (): void => {
  const groups: VanityTargetGroup[] = [
    { id: 'g-idle', label: 'AlphaIdle', mode: 'and-all', minRules: 2, enforcement: 'worker', targetMatches: 2 },
    { id: 'g-search', label: 'BetaSearch', mode: 'any', minRules: 1, enforcement: 'worker', targetMatches: 3 },
    { id: 'g-done', label: 'GammaDone', mode: 'and-all', minRules: 2, enforcement: 'worker', targetMatches: 2 },
  ]
  const patterns: VanityPatternInput[] = [
    { id: 'p1', mode: 'prefix', prefix: 'aa', suffix: '', targetGroupId: 'g-idle', disabled: true },
    { id: 'p2', mode: 'prefix', prefix: 'bb', suffix: '', targetGroupId: 'g-search', label: 'BetaPre' },
    { id: 'p3', mode: 'suffix', prefix: '', suffix: 'cc', targetGroupId: 'g-done', label: 'GammaSuf' },
    { id: 'p4', mode: 'prefix', prefix: 'dd', suffix: '', targetGroupId: 'g-done', label: 'GammaPre' },
  ]
  const results = [
    { id: 'r1', address: '0xbb00000000000000000000000000000000000001', matchedPattern: '0xbb…', matchedLabels: ['BetaPre'], attempts: 100, elapsedMs: 120, foundAtMs: 1_000, targetGroupId: 'g-search', targetQualified: true },
    { id: 'r2', address: '0xdd000000000000000000000000000000000000cc', matchedPattern: 'GammaPre + GammaSuf', matchedLabels: ['GammaPre', 'GammaSuf'], attempts: 250, elapsedMs: 220, foundAtMs: 2_500, targetGroupId: 'g-done', targetQualified: true },
    { id: 'r3', address: '0xdd000000000000000000000000000000000001cc', matchedPattern: 'GammaPre + GammaSuf', matchedLabels: ['GammaPre', 'GammaSuf'], attempts: 350, elapsedMs: 310, foundAtMs: 3_500, targetGroupId: 'g-done', targetQualified: true },
  ]
  const stats = computeTargetGroupStats({ patterns, targetGroups: groups, results, isRunning: true })
  const byId = new Map(stats.map((s) => [s.groupId, s]))
  assert.equal(byId.get('g-idle')?.status, 'idle')
  assert.equal(byId.get('g-idle')?.hits, 0)
  assert.equal(byId.get('g-idle')?.progress, 0)
  assert.equal(byId.get('g-search')?.status, 'searching')
  assert.equal(byId.get('g-search')?.hits, 1)
  assert.equal(byId.get('g-search')?.target, 3)
  assert.ok(Math.abs((byId.get('g-search')?.progress ?? 0) - 1 / 3) < 1e-6)
  assert.equal(byId.get('g-search')?.lastHitAtMs, 1_000)
  assert.deepEqual(byId.get('g-search')?.matchedPatternLabels, ['BetaPre'])
  assert.equal(byId.get('g-done')?.status, 'done')
  assert.equal(byId.get('g-done')?.hits, 2)
  assert.equal(byId.get('g-done')?.progress, 1)
  assert.equal(byId.get('g-done')?.lastHitAtMs, 3_500)
  assert.deepEqual(byId.get('g-done')?.matchedPatternLabels, ['GammaPre', 'GammaSuf'])
  const floated = sortGroupStatsResultsFirst(stats)
  assert.deepEqual(floated.map((g) => g.groupId), ['g-done', 'g-search', 'g-idle'])
  console.log('PASS case 2: per-group stats report searching/done/idle, hits/target, progress, lastHitAtMs, matched labels & result-float order')
}

// Case 3: Auto view mode <=10 full vs >10 summary + manual override
const runCase3 = (): void => {
  assert.equal(PATTERNS_AUTO_FULL_MAX, 10)
  assert.equal(resolvePatternsViewMode(0, 'auto').mode, 'full')
  assert.equal(resolvePatternsViewMode(10, 'auto').mode, 'full')
  assert.equal(resolvePatternsViewMode(11, 'auto').mode, 'summary')
  assert.equal(resolvePatternsViewMode(500, 'auto').mode, 'summary')
  assert.equal(resolvePatternsViewMode(500, 'full').mode, 'full')
  assert.equal(resolvePatternsViewMode(500, 'full').isAuto, false)
  assert.equal(resolvePatternsViewMode(3, 'summary').mode, 'summary')
  assert.equal(resolvePatternsViewMode(3, 'summary').isAuto, false)
  console.log('PASS case 3: auto view mode uses full rows up to 10 patterns, summary above 10, and respects manual overrides')
}

// Case 4: Match-highlight helper for prefix, suffix, both, fixed-positions (EVM case-insensitive & Base58 case-sensitive)
const runCase4 = (): void => {
  const evmAddr = '0xDeAd00112233445566778899aAbBcCdDeEfFBeEf'
  assert.deepEqual(computePatternHighlightRanges(evmAddr, { mode: 'prefix', prefix: 'dead', suffix: '' }), [[0, 4]])
  assert.deepEqual(computePatternHighlightRanges(evmAddr, { mode: 'suffix', prefix: '', suffix: 'beef' }), [[36, 40]])
  assert.deepEqual(computePatternHighlightRanges(evmAddr, { mode: 'both', prefix: 'DEAD', suffix: 'BEEF' }), [[0, 4], [36, 40]])
  assert.deepEqual(computePatternHighlightRanges(evmAddr, { mode: 'fixed-positions', prefix: '0:d,1:e,38:e,39:f', suffix: '' }), [[0, 2], [38, 40]])
  assert.deepEqual(computeMatchHighlightRanges(evmAddr, [
    { mode: 'prefix', prefix: 'dead', suffix: '' },
    { mode: 'fixed-positions', prefix: '10:3,39:F', suffix: '' },
  ]), [[0, 4], [10, 11], [39, 40]])

  const solAddr = 'Sol11111111111111111111111111111111111111XYZ'
  assert.deepEqual(computePatternHighlightRanges(solAddr, { mode: 'prefix', encoding: 'base58', prefix: 'Sol', suffix: '' }), [[0, 3]])
  assert.deepEqual(computePatternHighlightRanges(solAddr, { mode: 'prefix', encoding: 'base58', prefix: 'sol', suffix: '' }), [])
  assert.deepEqual(computePatternHighlightRanges(solAddr, { mode: 'suffix', encoding: 'base58', prefix: '', suffix: 'XYZ' }), [[41, 44]])
  assert.deepEqual(computePatternHighlightRanges(solAddr, { mode: 'both', encoding: 'base58', prefix: 'Sol', suffix: 'XYZ' }), [[0, 3], [41, 44]])
  assert.deepEqual(computePatternHighlightRanges(solAddr, { mode: 'fixed-positions', encoding: 'base58', prefix: '0:S,2:l,43:Z', suffix: '' }), [[0, 1], [2, 3], [43, 44]])
  assert.deepEqual(computePatternHighlightRanges(solAddr, { mode: 'fixed-positions', encoding: 'base58', prefix: '0:s,43:z', suffix: '' }), [])
  console.log('PASS case 4: match-highlight helper covers prefix/suffix/both/fixed-positions for EVM (case-insensitive) & Base58 (case-sensitive)')
}

// Case 5: Scale test with 500 patterns across plan & manual groups
const runCase5 = (): void => {
  const addresses = Array.from({ length: 125 }, (_, i) => {
    const hex = (0x1000 + i).toString(16).padStart(4, '0')
    return `0x${hex}${'0'.repeat(14)}${hex}${'1'.repeat(14)}${hex}`
  })
  const typeMap = Object.fromEntries(addresses.map((a) => [a, ['prefix', 'suffix', 'both', 'contains'] as const]))
  const plan = buildPlan(addresses, typeMap, { groupByAddress: true })
  assert.equal(plan.patterns.length, 500)
  const groups = plan.targetGroups ?? []
  const t0 = performance.now()
  const tagged = tagVanityPatterns(plan.patterns, groups)
  const view = resolvePatternsViewMode(tagged.length, 'auto')
  const stats = computeTargetGroupStats({
    patterns: plan.patterns, targetGroups: groups,
    results: [{ id: 'hit-1', address: addresses[5], matchedPattern: '0xaa', attempts: 99, elapsedMs: 15, targetGroupId: groups[5].id, targetQualified: true }],
    isRunning: true,
  })
  const byId = new Map(stats.map((s) => [s.groupId, s]))
  const summaries = buildPlanEntrySummaries({ taggedPatterns: tagged, groupStatsById: byId, isRunning: true })
  const elapsed = performance.now() - t0
  assert.equal(tagged.length, 500)
  assert.ok(tagged.every((t) => t.source === 'plan' && Boolean(t.targetGroupId)))
  assert.equal(view.mode, 'summary')
  assert.equal(summaries.length, 125)
  assert.equal(byId.get(groups[5].id)?.status, 'done')
  assert.equal(byId.get(groups[5].id)?.hits, 1)
  assert.ok(elapsed < 250, `Expected 500-pattern computation <250ms, took ${elapsed.toFixed(1)}ms`)
  console.log(`PASS case 5: 500 patterns tagged, summarized (${summaries.length} plan cards), grouped (${stats.length} groups), view=${view.mode} in ${elapsed.toFixed(1)}ms`)
}

runCase1()
runCase2()
runCase3()
runCase4()
runCase5()
