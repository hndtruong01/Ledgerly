// scripts/test-vanity-target-groups.ts — Verification suite for Vanity Target Groups (AND/Min-K, Overlap/Conflict compiler, Digest + String Matchers, and Save Gate)
import { getAddress } from 'viem'
import { createVanityAutoSaveBatcher } from '../lib/vanity-auto-save-batcher'
import { compileNibblePatterns, matchDigestAgainstCompiled } from '../lib/vanity-byte-matcher'
import { sanitizeVanityMatchMetaDoc } from '../lib/vanity-matches-bulk'
import { buildPlan } from '../lib/vanity-plan/build-plan'
import { groupPatternsByLabelPrefix, sanitizeTargetGroups } from '../lib/vanity-target-groups'
import { assignRowTargetGroup, ungroupTargetGroup, updateTargetGroupConfig } from '../lib/vanity-target-ui-actions'
import {
  compileVanityConfig,
  createPatternCounters,
  createVanityStepper,
  matchAddressAgainstRules,
  type VanityPatternInput,
  type VanityTargetGroup,
} from '../lib/vanity'
import type { VanityMatchEntry } from '../lib/vanity-sync'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    console.error(`FAIL: ${msg}`)
    process.exit(1)
  }
  console.log(`PASS: ${msg}`)
}

const addressBodyToDigest = (bodyLower: string): Uint8Array => {
  const clean = bodyLower.toLowerCase().replace(/^0x/, '').padEnd(40, '0').slice(0, 40)
  const digest = new Uint8Array(32)
  for (let i = 0; i < 20; i += 1) {
    digest[12 + i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return digest
}

const runTests = async (): Promise<void> => {
  // 1. Screenshot scenario: 7 rules for #0x8999...5a0b with overlapping fixed slots
  const rawScreenshotPatterns: VanityPatternInput[] = [
    { id: 'r1', mode: 'contains', prefix: '79cc', suffix: '', label: '0x8999…5a0b · contains (79cc)' },
    { id: 'r2', mode: 'repeat-anywhere', prefix: '5', suffix: '', length: 3, label: '0x8999…5a0b · traits (repeat)' },
    { id: 'r3', mode: 'repeat-anywhere', prefix: '9', suffix: '', length: 3, label: '0x8999…5a0b · traits (repeat)' },
    { id: 'r4', mode: 'prefix', prefix: '8999', suffix: '', label: '0x8999…5a0b · prefix (0x8999)' },
    { id: 'r5', mode: 'suffix', prefix: '', suffix: '5a0b', label: '0x8999…5a0b · suffix (…5a0b)' },
    { id: 'r6', mode: 'both', prefix: '89', suffix: '0b', label: '0x8999…5a0b · both (89…0b)' },
    {
      id: 'r7', mode: 'fixed-positions', prefix: '0:8,1:9,2:9,3:9', suffix: '',
      fixedPositions: { 0: '8', 1: '9', 2: '9', 3: '9' }, label: '0x8999…5a0b · fixed-positions',
    },
  ]

  const grouped = groupPatternsByLabelPrefix(rawScreenshotPatterns, [])
  assert(grouped.createdCount === 1 && grouped.targetGroups.length === 1, '1a. groupPatternsByLabelPrefix groups shared #0x8999…5a0b prefix into 1 Target Group')
  assert(grouped.patterns.every((p) => p.targetGroupId === grouped.targetGroups[0].id), '1b. All 7 rows assigned to the created Target Group')

  // Check fixed slot deduplication: r4 (prefix 8999), r5 (suffix 5a0b), r6 (both 89..0b), r7 (fixed 0:8,1:9,2:9,3:9) = 8 unique fixed positions, NOT 16!
  const fixedOnlyGroup = compileVanityConfig({
    patterns: grouped.patterns.slice(3),
    targetGroups: grouped.targetGroups,
  })
  assert(fixedOnlyGroup.valid, '1c. Overlapping fixed rules compile without conflict')
  const fixedSummary = fixedOnlyGroup.targetGroupSummaries?.[0]
  assert(fixedSummary?.effectivePositions === 8, `1d. Overlapping fixed rules merge to 8 effective positions (got ${fixedSummary?.effectivePositions})`)

  // 2. Contradictory fixed positions detection
  const conflictGroup = compileVanityConfig({
    patterns: [
      { id: 'c1', mode: 'prefix', prefix: '8999', suffix: '', targetGroupId: 'g-conf', targetGroupLabel: 'Conflict' },
      { id: 'c2', mode: 'fixed-positions', prefix: '0:a', suffix: '', fixedPositions: { 0: 'a' }, targetGroupId: 'g-conf', targetGroupLabel: 'Conflict' },
    ],
    targetGroups: [{ id: 'g-conf', label: 'Conflict', mode: 'and-all', minRules: 2, enforcement: 'worker' }],
  })
  assert(!conflictGroup.valid && Boolean(conflictGroup.error?.includes("pos 0: '8' vs 'a'")), '2. Contradictory fixed slots rejected with conflict error')

  // 3. Two-level evaluator: (Target A: AND-all) OR (Target B: Min-2-of-3) OR (Standalone OR)
  const targetGroups: VanityTargetGroup[] = [
    { id: 'tgt-a', label: 'Target A', mode: 'and-all', minRules: 2, enforcement: 'worker' },
    { id: 'tgt-b', label: 'Target B', mode: 'min-k', minRules: 2, enforcement: 'worker' },
  ]
  const multiPatterns: VanityPatternInput[] = [
    { id: 'a1', mode: 'prefix', prefix: '8999', suffix: '', targetGroupId: 'tgt-a', targetGroupLabel: 'Target A' },
    { id: 'a2', mode: 'suffix', prefix: '', suffix: '5a0b', targetGroupId: 'tgt-a', targetGroupLabel: 'Target A' },
    { id: 'b1', mode: 'prefix', prefix: 'cafe', suffix: '', targetGroupId: 'tgt-b', targetGroupLabel: 'Target B' },
    { id: 'b2', mode: 'contains', prefix: '79cc', suffix: '', targetGroupId: 'tgt-b', targetGroupLabel: 'Target B' },
    { id: 'b3', mode: 'suffix', prefix: '', suffix: 'babe', targetGroupId: 'tgt-b', targetGroupLabel: 'Target B' },
    { id: 'st1', mode: 'prefix', prefix: 'dead', suffix: '' },
  ]
  const multiCompiled = compileVanityConfig({ patterns: multiPatterns, targetGroups })
  assert(multiCompiled.valid, '3a. Multi-target + standalone config compiles')
  const nibbleCompiled = compileNibblePatterns(multiCompiled.compiledPatterns)

  // Partial hit on Target A (only prefix 8999, missing suffix 5a0b) -> rejected in worker mode
  const partialADigest = addressBodyToDigest('8999111111111111111111111111111111110000')
  const partialAHit = matchDigestAgainstCompiled(partialADigest, nibbleCompiled, multiCompiled.compiledPatterns, {})
  assert(partialAHit === null, '3b. Partial hit on AND-all Target A is rejected by worker byte/nibble matcher')

  // Full hit on Target A (prefix 8999 AND suffix 5a0b) -> accepted!
  const fullADigest = addressBodyToDigest('8999111111111111111111111111111111115a0b')
  const fullAHit = matchDigestAgainstCompiled(fullADigest, nibbleCompiled, multiCompiled.compiledPatterns, {})
  assert(
    fullAHit !== null && fullAHit.hit.targetGroupId === 'tgt-a' && fullAHit.hit.matchedRuleCount === 2 && fullAHit.hit.totalGroupRules === 2 && fullAHit.hit.targetQualified === true,
    '3c. Full hit on Target A (2/2 rules) is accepted with targetGroupId="tgt-a" and targetQualified=true'
  )

  // Target B (min 2 of 3): 1 of 3 rules -> rejected; 2 of 3 rules -> accepted!
  const bOneOfThree = addressBodyToDigest('cafe111111111111111111111111111111110000')
  assert(matchDigestAgainstCompiled(bOneOfThree, nibbleCompiled, multiCompiled.compiledPatterns, {}) === null, '3d. 1/3 hit on Min-2-of-3 Target B is rejected')
  const bTwoOfThree = addressBodyToDigest('cafe111179cc1111111111111111111111110000')
  const bHit = matchDigestAgainstCompiled(bTwoOfThree, nibbleCompiled, multiCompiled.compiledPatterns, {})
  assert(
    bHit !== null && bHit.hit.targetGroupId === 'tgt-b' && bHit.hit.matchedRuleCount === 2 && bHit.hit.totalGroupRules === 3 && bHit.hit.targetQualified === true,
    '3e. 2/3 hit on Min-2-of-3 Target B is accepted'
  )

  // Standalone OR rule still matches independently
  const standaloneDigest = addressBodyToDigest('dead111111111111111111111111111111110000')
  const stHit = matchDigestAgainstCompiled(standaloneDigest, nibbleCompiled, multiCompiled.compiledPatterns, {})
  assert(stHit !== null && stHit.hit.targetGroupId === undefined && stHit.hit.matchedPatternIds[0] === 'st1', '3f. Standalone OR pattern matches independently alongside Target Groups')

  // 4. Save Gate enforcement mode: partial hits emit with targetQualified=false and are blocked from Auto-Save & Manual Save
  const saveGateGroups: VanityTargetGroup[] = [
    { id: 'tgt-sg', label: 'SaveGate Target', mode: 'and-all', minRules: 2, enforcement: 'save-gate' },
  ]
  const sgCompiled = compileVanityConfig({
    patterns: [
      { id: 'sg1', mode: 'prefix', prefix: '8999', suffix: '', targetGroupId: 'tgt-sg', targetGroupLabel: 'SaveGate Target' },
      { id: 'sg2', mode: 'suffix', prefix: '', suffix: '5a0b', targetGroupId: 'tgt-sg', targetGroupLabel: 'SaveGate Target' },
    ],
    targetGroups: saveGateGroups,
  })
  const sgNibbles = compileNibblePatterns(sgCompiled.compiledPatterns)
  const sgPartial = matchDigestAgainstCompiled(partialADigest, sgNibbles, sgCompiled.compiledPatterns, createPatternCounters(sgCompiled.compiledPatterns))
  assert(
    sgPartial !== null && sgPartial.hit.targetGroupId === 'tgt-sg' && sgPartial.hit.matchedRuleCount === 1 && sgPartial.hit.totalGroupRules === 2 && sgPartial.hit.targetQualified === false,
    '4a. Save Gate mode emits partial 1/2 hit for UI display with targetQualified=false'
  )

  let backendCalls = 0
  const statusUpdates: Record<string, string> = {}
  const batcher = createVanityAutoSaveBatcher({
    batchSize: 1,
    readLiveToggle: () => true,
    onStatusesBatch: (u) => Object.assign(statusUpdates, u),
    saveBackend: async (items) => {
      backendCalls += items.length
      return { total: items.length, processed: items.length, succeeded: items.length, failed: 0, failures: [] }
    },
    saveMetaBulk: async () => true,
  })

  const dummyKey = '0x1111111111111111111111111111111111111111111111111111111111111111'
  const partialEntry: VanityMatchEntry = {
    id: 'm-partial', address: getAddress('0x8999111111111111111111111111111111110000'), privateKey: dummyKey,
    matchedPattern: 'Target: SaveGate Target (1/2)', highlightRanges: [[0, 4]], attempts: 10, elapsedMs: 5,
    targetGroupId: 'tgt-sg', targetGroupLabel: 'SaveGate Target', matchedRuleCount: 1, totalGroupRules: 2, targetQualified: false,
  }
  const qualifiedEntry: VanityMatchEntry = {
    id: 'm-full', address: getAddress('0x8999111111111111111111111111111111115a0b'), privateKey: dummyKey,
    matchedPattern: 'Target: SaveGate Target (2/2)', highlightRanges: [[0, 4], [36, 40]], attempts: 20, elapsedMs: 10,
    targetGroupId: 'tgt-sg', targetGroupLabel: 'SaveGate Target', matchedRuleCount: 2, totalGroupRules: 2, targetQualified: true,
  }

  batcher.enqueue(partialEntry, 'run-1')
  await batcher.flush()
  assert(backendCalls === 0 && statusUpdates['m-partial'] === 'Not saved', '4b. Auto-Save batcher blocks partial hit (targetQualified=false) from remote storage')

  batcher.enqueue(qualifiedEntry, 'run-1')
  await batcher.flush()
  assert(backendCalls === 1 && statusUpdates['m-full'] === 'Saved', '4c. Auto-Save batcher saves qualified hit (targetQualified=true)')

  // 5. Address Plan groupByAddress + UI action helpers + metadata sanitization + live stepper
  const plan = buildPlan(['0x8999111111111111111111111111111111115a0b'], {}, { groupByAddress: true })
  assert(Boolean(plan.targetGroups && plan.targetGroups.length === 1 && plan.patterns.every((p) => p.targetGroupId === plan.targetGroups?.[0]?.id)), '5a. buildPlan(groupByAddress: true) groups generated patterns into a Target Group')

  const uiAssigned = assignRowTargetGroup([{ id: 'p0', mode: 'prefix', prefix: 'a', suffix: '', label: 'Vault · prefix' }], [], 0, '__new__')
  const uiUpdated = updateTargetGroupConfig(uiAssigned.patterns, uiAssigned.targetGroups, uiAssigned.targetGroups[0].id, { mode: 'min-k', minRules: 2, enforcement: 'save-gate' })
  const uiUngrouped = ungroupTargetGroup(uiUpdated.patterns, uiUpdated.targetGroups, uiAssigned.targetGroups[0].id)
  assert(uiAssigned.targetGroups.length === 1 && uiUpdated.targetGroups[0].enforcement === 'save-gate' && uiUngrouped.targetGroups.length === 0, '5b. UI action helpers assign, update, and ungroup cleanly')

  const metaDoc = sanitizeVanityMatchMetaDoc({ ...qualifiedEntry, privateKey: dummyKey, seedPhrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about' }, 'user-1', 0)
  assert(metaDoc !== null && metaDoc.privateKey === '' && !('seedPhrase' in metaDoc) && metaDoc.targetGroupId === 'tgt-sg' && sanitizeTargetGroups(saveGateGroups).length === 1, '5c. Metadata sanitizer preserves Target Group fields and strips all secrets')

  const stepper = createVanityStepper()
  const easyGroup = compileVanityConfig({
    patterns: [
      { id: 'e1', mode: 'prefix', prefix: 'a', suffix: '', targetGroupId: 'g-easy', targetGroupLabel: 'Easy' },
      { id: 'e2', mode: 'contains', prefix: 'b', suffix: '', targetGroupId: 'g-easy', targetGroupLabel: 'Easy' },
    ],
    targetGroups: [{ id: 'g-easy', label: 'Easy', mode: 'and-all', minRules: 2, enforcement: 'worker' }],
  })
  const stepRes = stepper.stepBatch(easyGroup.compiledPatterns, 512)
  assert(stepRes.matches.length > 0 && stepRes.matches.every((m) => m.targetGroupId === 'g-easy' && m.targetQualified === true && m.address.slice(2).toLowerCase().startsWith('a') && m.address.slice(2).toLowerCase().includes('b')), '5d. Live secp256k1 stepper finds real addresses satisfying combined Target Group rules')
}

void runTests()
