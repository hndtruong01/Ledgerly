// scripts/test-vanity-plan-duplicates.ts — 150-address duplicate/subset regression test for Both + Fixed Positions + Contains
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  buildPlan,
  createDefaultAddressPlanConfig,
  extractAnchoredConstraintMap,
  MAX_PLAN_PATTERNS,
  type PlannedVanityPattern,
  type TypesPerAddressMap,
} from '../lib/vanity-plan'
import { normalizeAddressBody } from '../lib/vanity-positions'
import { sanitizeVanitySharedPlanPayload } from '../lib/vanity-shared-plan'

const makeAddr = (i: number): string =>
  `0x${createHash('sha256').update(`dup-regression-${i}`).digest('hex').slice(0, 40)}`

const constraintPairs = (pat: PlannedVanityPattern): Array<[number, string]> => {
  const map = extractAnchoredConstraintMap(pat)
  if (map) return Array.from(map.entries()).sort((a, b) => a[0] - b[0])
  if (pat.mode === 'contains' && pat.planSlots && pat.prefix) {
    return pat.planSlots.map((slot, idx) => [slot, (pat.prefix[idx] ?? '').toLowerCase()])
  }
  return []
}

const isConstraintSubsetOrEqual = (a: Map<number, string>, b: Map<number, string>): boolean => {
  if (a.size === 0 || b.size === 0 || a.size > b.size) return false
  for (const [k, v] of a.entries()) if (b.get(k) !== v) return false
  return true
}

const run = (): void => {
  const addrs = Array.from({ length: 150 }, (_, i) => makeAddr(i))
  const typesMap: TypesPerAddressMap = {}
  for (const a of addrs) {
    typesMap[a] = createDefaultAddressPlanConfig(undefined, ['both', 'fixed-positions', 'contains'])
  }

  const plan = buildPlan(addrs, typesMap, { speed: 100_000 })

  // Case 1: Count is below 500
  assert.ok(plan.patterns.length > 0 && plan.patterns.length < MAX_PLAN_PATTERNS, `Expected 0 < count < 500, got ${plan.patterns.length}`)
  console.log(`PASS case 1: 150-address plan with Both+Fixed+Contains produced ${plan.patterns.length} patterns (< ${MAX_PLAN_PATTERNS})`)

  // Case 2: Zero exact duplicates and zero subsets across all generated patterns
  let exactDupCount = 0
  let subsetCount = 0
  const anchoredMaps = plan.patterns.map((p) => ({ pat: p, map: extractAnchoredConstraintMap(p) }))
  const containsSet = new Set<string>()
  for (const { pat } of anchoredMaps) {
    if (pat.mode === 'contains') {
      const k = `${pat.prefix.toLowerCase()}|${Boolean(pat.caseSensitive)}`
      if (containsSet.has(k)) exactDupCount += 1
      containsSet.add(k)
    }
  }
  for (let i = 0; i < anchoredMaps.length; i += 1) {
    const a = anchoredMaps[i]
    if (!a?.map) continue
    for (let j = 0; j < anchoredMaps.length; j += 1) {
      if (i === j) continue
      const b = anchoredMaps[j]
      if (!b?.map) continue
      if (isConstraintSubsetOrEqual(a.map, b.map)) {
        if (a.map.size === b.map.size) exactDupCount += 1
        else subsetCount += 1
      }
    }
  }
  assert.equal(exactDupCount, 0, `Expected 0 exact duplicates, got ${exactDupCount}`)
  assert.equal(subsetCount, 0, `Expected 0 subsets, got ${subsetCount}`)
  console.log('PASS case 2: zero exact duplicates and zero subsets across all patterns')

  // Case 3: Same-address Both, Fixed, Contains slots are pairwise disjoint (0 overlap)
  const slotsByAddr = new Map<string, Set<number>>()
  for (const p of plan.patterns) {
    const key = p.sourceAddress.toLowerCase()
    const seen = slotsByAddr.get(key) ?? new Set<number>()
    for (const s of p.planSlots ?? []) {
      assert.equal(seen.has(s), false, `Overlap at slot ${s} on ${key}`)
      seen.add(s)
    }
    slotsByAddr.set(key, seen)
  }
  console.log('PASS case 3: per-address Both, Fixed, and Contains position sets are pairwise disjoint across all 150 addresses')

  // Case 4: Every pattern's positions match its source address characters at those indices
  for (const p of plan.patterns) {
    const body = normalizeAddressBody(p.sourceAddress).toLowerCase()
    const pairs = constraintPairs(p)
    assert.ok(pairs.length > 0, `Pattern ${p.id} produced no position constraints`)
    for (const [slot, ch] of pairs) {
      assert.equal(body[slot], ch, `Slot ${slot} mismatch on ${p.id}: expected '${body[slot]}', got '${ch}'`)
    }
  }
  console.log('PASS case 4: all pattern positions match their source address characters at exact indices')

  // Case 5: Old saved plans load unchanged alongside updated defaults
  const legacySaved = sanitizeVanitySharedPlanPayload({
    patterns: [
      { id: 'legacy-both', mode: 'both', prefix: 'ab', suffix: 'cd' },
      { id: 'legacy-fix', mode: 'fixed-positions', prefix: '4:e,19:f', suffix: '' },
    ],
    targetGroups: [],
    options: { workerCount: 4, stopMode: 'matches', targetMatches: 1 },
  })
  assert.equal(legacySaved.ok, true)
  if (legacySaved.ok) {
    assert.equal(legacySaved.payload.patterns.length, 2)
    assert.equal(legacySaved.payload.patterns[0]?.mode, 'both')
    assert.equal(legacySaved.payload.patterns[1]?.mode, 'fixed-positions')
  }
  console.log('PASS case 5: old saved plans load unchanged')
}

run()
