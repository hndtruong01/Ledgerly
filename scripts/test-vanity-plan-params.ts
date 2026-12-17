// scripts/test-vanity-plan-params.ts — Offline tests for per-type plan params, slot allocation, overlap, subset suppression, odds, and backward compat
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { expandVanityDraft, serializeCompactDraft, createDefaultVanityDraftState } from '../lib/vanity-draft-store'
import {
  buildPlan,
  computeAddressSlotAllocation,
  createDefaultAddressPlanConfig,
  createDefaultPlanTypeParams,
  MAX_PLAN_PATTERNS,
  parseCustomSlotList,
  type TypesPerAddressMap,
} from '../lib/vanity-plan'
import { sanitizeVanitySharedPlanPayload } from '../lib/vanity-shared-plan'

const ADDR_A = '0xdeadbeefcafebabe111122223333444455556666'
const ADDR_B = '0xabcdef0123456789abcdef0123456789abcdef01'

const run = (): void => {
  // 1. Default Both 2+2 + Fixed 4 (inner) moves inward from occupied edges
  const defCfg = createDefaultAddressPlanConfig(undefined, ['both', 'fixed-positions'])
  assert.equal(defCfg.bothPrefixLen, 2)
  assert.equal(defCfg.bothSuffixLen, 2)
  assert.equal(defCfg.fixedCount, 4)
  assert.equal(defCfg.fixedStrategy, 'inner')
  assert.equal(defCfg.overlapMode, 'avoid')
  const planDefault = buildPlan([ADDR_A], { [ADDR_A]: defCfg }, { speed: 100_000 })
  const fixedPat = planDefault.patterns.find((p) => p.patternKind === 'fixed-positions')
  assert.deepEqual(fixedPat?.planSlots, [2, 3, 36, 37], 'Inner must pick inward from Both 2+2 edges {0,1,38,39}')
  console.log('PASS case 1: default Both 2+2 + Fixed 4 · inner picks [2,3,36,37] inward from occupied edges')

  // 2. Prefix + Suffix + Both + Contains occupied slots force Fixed inward past occupied edges
  const allocFull = computeAddressSlotAllocation(ADDR_A, {
    enabledKinds: ['prefix', 'suffix', 'both', 'fixed-positions', 'contains'],
    prefixLen: 4, suffixLen: 4, bothPrefixLen: 2, bothSuffixLen: 2,
    fixedCount: 4, fixedStrategy: 'inner', containsLen: 4, containsMode: 'middle', overlapMode: 'avoid',
  })
  assert.deepEqual(allocFull.containsSlots, [18, 19, 20, 21])
  assert.deepEqual(allocFull.fixedSlots, [4, 5, 34, 35])
  assert.ok(allocFull.fixedSlots.every((s) => !allocFull.occupiedSlots.includes(s)))
  console.log('PASS case 2: Prefix(0..3) + Suffix(36..39) + Contains(18..21) leave Fixed inner picking [4,5,34,35]')

  // 3. Clamping with note when fewer free positions remain
  const allocTight = computeAddressSlotAllocation(ADDR_A, {
    enabledKinds: ['prefix', 'suffix', 'both', 'fixed-positions', 'contains'],
    prefixLen: 12, suffixLen: 12, bothPrefixLen: 6, bothSuffixLen: 6,
    fixedCount: 9, fixedStrategy: 'inner', containsLen: 12, containsMode: 'middle', overlapMode: 'avoid',
  })
  assert.equal(allocTight.occupiedSlots.length, 36)
  assert.equal(allocTight.freeSlots.length, 4)
  assert.equal(allocTight.actualFixedCount, 4)
  assert.equal(allocTight.wasFixedClamped, true)
  assert.ok(allocTight.clampNote && allocTight.clampNote.includes('Clamped Fixed from 9 to 4'))
  console.log('PASS case 3: Fixed 9 clamps to 4 free positions with descriptive clampNote')

  // 4. Styles: spread, random with stored seed, contains random with seed, custom list 0..39 validation
  const allocSpread = computeAddressSlotAllocation(ADDR_A, {
    enabledKinds: ['both', 'fixed-positions'],
    bothPrefixLen: 2, bothSuffixLen: 2, fixedCount: 4, fixedStrategy: 'spread', overlapMode: 'avoid',
  })
  assert.deepEqual(allocSpread.fixedSlots, [2, 14, 25, 37])

  const rand1a = computeAddressSlotAllocation(ADDR_A, { enabledKinds: ['both', 'fixed-positions'], fixedCount: 4, fixedStrategy: 'random', fixedSeed: 42 })
  const rand1b = computeAddressSlotAllocation(ADDR_A, { enabledKinds: ['both', 'fixed-positions'], fixedCount: 4, fixedStrategy: 'random', fixedSeed: 42 })
  const rand2 = computeAddressSlotAllocation(ADDR_A, { enabledKinds: ['both', 'fixed-positions'], fixedCount: 4, fixedStrategy: 'random', fixedSeed: 999 })
  assert.deepEqual(rand1a.fixedSlots, rand1b.fixedSlots)
  assert.notDeepEqual(rand1a.fixedSlots, rand2.fixedSlots)
  assert.ok(rand1a.fixedSlots.every((s) => !rand1a.occupiedSlots.includes(s)))

  const cntRand1 = computeAddressSlotAllocation(ADDR_A, { enabledKinds: ['contains'], containsLen: 4, containsMode: 'random', containsSeed: 101 })
  const cntRand2 = computeAddressSlotAllocation(ADDR_A, { enabledKinds: ['contains'], containsLen: 4, containsMode: 'random', containsSeed: 202 })
  assert.notEqual(cntRand1.containsOffset, cntRand2.containsOffset)

  const parsedCustom = parseCustomSlotList('0, 5, 39, 40, -1, abc, 12')
  assert.deepEqual(parsedCustom.slots, [0, 5, 39, 12])
  assert.deepEqual(parsedCustom.invalidTokens, ['40', '-1', 'abc'])
  const allocCustomSkip = computeAddressSlotAllocation(ADDR_A, {
    enabledKinds: ['both', 'fixed-positions'], bothPrefixLen: 2, bothSuffixLen: 2,
    fixedCount: 4, fixedStrategy: 'custom', fixedManualSlots: [0, 5, 12, 39], overlapMode: 'avoid',
  })
  assert.deepEqual(allocCustomSkip.fixedSlots, [5, 12])
  assert.deepEqual(allocCustomSkip.skippedCustomOverlapSlots, [0, 39])
  console.log('PASS case 4: spread, deterministic seeded random (Fixed & Contains), and custom 0..39 validation/skipping verified')

  // 5. Overlap up-to N% and allow modes
  const allocUpTo25 = computeAddressSlotAllocation(ADDR_A, {
    enabledKinds: ['both', 'fixed-positions'], bothPrefixLen: 2, bothSuffixLen: 2,
    fixedCount: 4, fixedStrategy: 'inner', overlapMode: 'up-to', overlapMaxPercent: 25,
  })
  const ov25 = allocUpTo25.fixedSlots.filter((s) => allocUpTo25.occupiedSlots.includes(s)).length
  assert.equal(ov25, 1, 'up-to 25% of 4 slots allows at most 1 overlapping slot')

  const allocAllow = computeAddressSlotAllocation(ADDR_A, {
    enabledKinds: ['both', 'fixed-positions'], bothPrefixLen: 2, bothSuffixLen: 2,
    fixedCount: 4, fixedStrategy: 'inner', overlapMode: 'allow',
  })
  assert.deepEqual(allocAllow.fixedSlots, [0, 1, 38, 39])
  console.log('PASS case 5: overlap modes avoid (0), up-to 25% (1/4), and allow (4/4) allocate slots accurately')

  // 6. Subset and exact duplicate suppression: subset never created even under allow overlap
  const allowDupPlan = buildPlan([ADDR_A], {
    [ADDR_A]: {
      enabledKinds: ['both', 'fixed-positions'], bothPrefixLen: 2, bothSuffixLen: 2,
      fixedCount: 4, fixedStrategy: 'inner', overlapMode: 'allow',
    },
  })
  assert.equal(allowDupPlan.dedupedCount, 1)
  assert.equal(allowDupPlan.droppedDuplicatesCount, 1)

  const subsetPlan = buildPlan([ADDR_A], {
    [ADDR_A]: {
      enabledKinds: ['prefix', 'both', 'fixed-positions'], prefixLen: 2, bothPrefixLen: 2, bothSuffixLen: 2,
      fixedCount: 2, fixedStrategy: 'custom', fixedManualSlots: [0, 1], overlapMode: 'allow',
    },
  })
  assert.equal(subsetPlan.droppedDuplicatesCount + subsetPlan.droppedSubsetsCount, 2)
  assert.equal(subsetPlan.patterns.length, 1)
  assert.equal(subsetPlan.patterns[0]?.patternKind, 'both')
  console.log('PASS case 6: exact duplicate and subset patterns dropped cleanly (neither Prefix 2 nor Fixed {0,1} emitted with Both 2+2)')

  // 7. Per-address odds & 500-pattern cap preserved
  const addrs200 = Array.from({ length: 200 }, (_, i) => `0x${createHash('sha256').update(`cap-addr-${i}`).digest('hex').slice(0, 40)}`)
  const map200: TypesPerAddressMap = {}
  for (let i = 0; i < addrs200.length; i += 1) {
    const a = addrs200[i] ?? ''
    map200[a] = {
      enabledKinds: ['prefix', 'suffix', 'both', 'fixed-positions'],
      prefixLen: 4, suffixLen: 4, bothPrefixLen: 2, bothSuffixLen: 2, fixedCount: 4, fixedStrategy: 'inner',
    }
  }
  const bigPlan = buildPlan(addrs200, map200, { speed: 100_000 })
  assert.equal(bigPlan.cappedCount, MAX_PLAN_PATTERNS)
  assert.equal(bigPlan.wasCapped, true)
  const oddsA = planDefault.perAddressOddsByAddress[ADDR_A.toLowerCase()]
  assert.ok(oddsA && oddsA.patternCount === 2 && oddsA.expectedAttempts > 0 && oddsA.formattedTime.length > 0)
  console.log(`PASS case 7: 500-pattern cap (${bigPlan.cappedCount}/${MAX_PLAN_PATTERNS} from ${bigPlan.dedupedCount}) and perAddressOdds returned`)

  // 8. Old saved plans and legacy compact draft payloads load unchanged
  const legacyShared = sanitizeVanitySharedPlanPayload({
    patterns: [{ id: 'old-1', mode: 'prefix', prefix: 'dead', suffix: '' }],
    targetGroups: [],
    options: { workerCount: 4, stopMode: 'matches', targetMatches: 2 },
  })
  assert.equal(legacyShared.ok, true)
  const legacyDraft = createDefaultVanityDraftState(false)
  legacyDraft.addressPlan.addresses = [ADDR_B]
  legacyDraft.addressPlan.configs[ADDR_B.toLowerCase()] = {
    enabledKinds: ['both', 'fixed-positions'], fixedCount: 4, fixedStrategy: 'smart', containsLen: 4, containsOffset: 8,
  }
  const roundTripped = expandVanityDraft(JSON.parse(serializeCompactDraft(legacyDraft)))
  assert.ok(roundTripped)
  assert.equal(roundTripped.addressPlan.configs[ADDR_B.toLowerCase()]?.fixedStrategy, 'smart')
  assert.equal(roundTripped.addressPlan.configs[ADDR_B.toLowerCase()]?.containsOffset, 8)
  const defParams = createDefaultPlanTypeParams()
  assert.equal(defParams.fixedStrategy, 'inner')
  console.log('PASS case 8: legacy shared plans and legacy compact drafts (fixedStrategy: smart, containsOffset: 8) load unchanged')
}

run()
