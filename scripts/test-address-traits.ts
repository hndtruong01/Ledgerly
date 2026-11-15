// scripts/test-address-traits.ts — Unit tests for unified lib/address-traits detect, cohort indexing, drift, and feasibility ranking
import {
  buildCohortTraitIndex,
  buildFeasibilityCrossRef,
  computeRarityDrift,
  detect,
  rank,
  resolveTraitSpeedCalibration,
} from '../lib/address-traits'
import { deriveNotableTraitList, deriveRankedQuickUseTraits } from '../lib/vanity-quick-use'

let passed = 0
let failed = 0

const assert = (condition: boolean, msg: string): void => {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${msg}`)
  } else {
    failed += 1
    console.error(`  ✗ FAIL: ${msg}`)
  }
}

console.log('--- 1. Canonical detect(address) & post-check searchability gating ---')
{
  const addr = '0x0000dead9876543210000000000000000000cafe'
  const hits = detect(addr)
  assert(hits.some((h) => h.kind === 'leading_zeros' && h.signatureKey === 'leading_zeros:4'), 'Detects leading_zeros:4 with normalized signatureKey')
  assert(hits.some((h) => h.kind === 'leet_word' && h.signatureKey === 'leet_word:dead' && h.isSearchable && h.pattern?.mode === 'contains'), 'Detects DEAD with canonical contains pattern')
  assert(hits.some((h) => h.kind === 'leet_word' && h.signatureKey === 'leet_word:cafe' && h.pattern?.mode === 'suffix'), 'Detects CAFE at suffix with canonical suffix pattern')
  const quickList = deriveRankedQuickUseTraits(addr)
  assert(quickList.every((r) => r.hit.isSearchable && r.hit.pattern !== null), 'Quick Use ranked list excludes non-searchable post-check traits')
  assert(deriveNotableTraitList(addr).length === quickList.length, 'deriveNotableTraitList delegates cleanly to shared detect + rank')
}

console.log('\n--- 2. Cohort index deduplication & 1-of-N exclusivity across all categories ---')
{
  const cohort = [
    { id: 'v1', label: 'Vault 1', address: '0x0000dead11112222333344445555666677778888', chainFamily: 'evm' },
    { id: 's1', label: 'Sheet Dup', address: '0x0000DEAD11112222333344445555666677778888', chainFamily: 'evm' },
    { id: 'v2', label: 'Vault 2', address: '0x0000babe1234567890abcdef1234567890abcdef', chainFamily: 'evm' },
    { id: 'w1', label: 'Watch 1', address: '0x000077778888999900001111222233334444cafe', chainFamily: 'evm' },
  ]
  const index = buildCohortTraitIndex(cohort)
  assert(index.totalWallets === 3, `Deduplicates cross-source addresses cleanly (got ${index.totalWallets} unique wallets)`)
  assert(index.signatureStats['leading_zeros:4']?.walletCount === 3, 'Counts 3 of 3 sharing leading_zeros:4')
  assert(index.signatureStats['leet_word:cafe']?.walletCount === 1, 'Tracks 1-of-1 exclusivity on leet_word:cafe')
  assert(index.categoryStats.leet_word.uniqueOneOfOneSignatures >= 2, 'Aggregates uniqueOneOfOneSignatures inside category stats')
}

console.log('\n--- 3. Speed-calibrated ranking & Feasibility Cross-Reference ---')
{
  const cohort = buildCohortTraitIndex([
    { id: 'a1', label: 'A1', address: '0x0000111122223333444455556666777788889999' },
    { id: 'a2', label: 'A2', address: '0x0000222233334444555566667777888899991111' },
    { id: 'a3', label: 'A3', address: '0x000033334444555566667777888899990000cafe' },
  ])
  const targetHits = detect('0x000033334444555566667777888899990000cafe')
  const ranked = rank(targetHits, { cohortIndex: cohort, speed: 200_000, searchableOnly: true })
  const cafeIdx = ranked.findIndex((r) => r.hit.signatureKey === 'leet_word:cafe')
  const zeroIdx = ranked.findIndex((r) => r.hit.signatureKey === 'leading_zeros:4')
  assert(cafeIdx !== -1 && zeroIdx !== -1 && cafeIdx < zeroIdx, 'Ranks unique searchable 1-of-1 CAFE ahead of saturated 3-of-3 leading_zeros:4')

  const crossRef = buildFeasibilityCrossRef(cohort, { speed: 200_000, source: 'measured-benchmark', updatedAt: null })
  const zeroEntry = crossRef.find((c) => c.signatureKey === 'leading_zeros:4')
  assert(zeroEntry !== undefined && zeroEntry.estimatedSeconds < 1, 'Computes sub-second duration for 4 leading zeros at 200k/s')
  assert(resolveTraitSpeedCalibration([{ speed: 125_000, timestamp: '2026-11-10T00:00:00Z' }]).speed >= 125_000, 'Resolves speed calibration cleanly')
}

console.log('\n--- 4. Rarity Drift across timestamps & run history ---')
{
  const wallets = [
    { id: 't1', label: 'Run1-A', address: '0x0000111122223333444455556666777788889999', createdAt: '2026-11-01T10:00:00Z' },
    { id: 't2', label: 'Run1-B', address: '0x0000123411112222333344445555666677778888', createdAt: '2026-11-02T10:00:00Z' },
    { id: 't3', label: 'Run2-A', address: '0x00000000deadbeef111122223333444455556666', createdAt: '2026-11-12T10:00:00Z' },
    { id: 't4', label: 'Run2-B', address: '0x00000000cafebabe111122223333444455556666', createdAt: '2026-11-13T10:00:00Z' },
  ]
  const runs = [
    { id: 'run-1', timestamp: '2026-11-01T09:59:50Z', source: 'vanity', patternSummary: 'prefix:0000', mode: 'prefix', attempts: 50000, speed: 150000, matchCount: 2 },
    { id: 'run-2', timestamp: '2026-11-12T09:59:50Z', source: 'vanity', patternSummary: 'prefix:00000000', mode: 'prefix', attempts: 400000, speed: 180000, matchCount: 2 },
  ]
  const drift = computeRarityDrift({ wallets, runs })
  assert(drift.hasTimestampData && drift.hasRunData, 'Populates both timeline and run drift views')
  assert(drift.earlyVsRecent.driftDirection === 'rarer', `Detects rarer drift direction (${drift.earlyVsRecent.rarityDeltaPct}%)`)
  assert(drift.earlyVsRecent.cohortNovelRateRecent > 0, 'Computes positive cohort novelty rate for newly seen traits')
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`)
if (failed > 0) process.exit(1)
