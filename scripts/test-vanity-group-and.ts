// scripts/test-vanity-group-and.ts — Offline table-driven tests (fixed addresses only, zero key generation) for Target Groups (ALL/ANY) & Multi-AND
import { compileNibblePatterns, matchDigestAgainstCompiled } from '@/lib/vanity-byte-matcher'
import { compileVanityConfig } from '@/lib/vanity-compile'
import { matchAddressAgainstRules, matchAddressAgainstRulesNaive } from '@/lib/vanity-matcher'
import { checkMultiSubstringAndMatch, validateMultiSubstrings } from '@/lib/vanity-multi-and'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'
import { areAllPoolTargetsSatisfied, createTargetPoolTrackerState, filterRemainingPoolPatterns, recordQualifiedPoolMatch } from '@/lib/vanity-target-pool'

const bodyToDigest = (addrOrBody: string): Uint8Array => {
  const clean = addrOrBody.replace(/^0x/i, '').toLowerCase().padEnd(40, '0').slice(0, 40)
  const out = new Uint8Array(32)
  for (let i = 0; i < 20; i += 1) out[12 + i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

const assert = (cond: boolean, name: string, detail?: string): void => {
  if (!cond) { console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`); process.exit(1) }
  console.log(`PASS ${name}`)
}

const gAll: VanityTargetGroup[] = [{ id: 'g-all', label: 'Team ALL', mode: 'and-all', minRules: 2, enforcement: 'worker' }]
const gAny: VanityTargetGroup[] = [{ id: 'g-any', label: 'Team ANY', mode: 'any', minRules: 1, enforcement: 'worker', targetMatches: 2 }]
const allRows: VanityPatternInput[] = [
  { id: 'r1', mode: 'prefix', prefix: 'dead', suffix: '', targetGroupId: 'g-all', label: 'Head' },
  { id: 'r2', mode: 'suffix', prefix: '', suffix: 'beef', targetGroupId: 'g-all', label: 'Tail' },
]
const anyRows: VanityPatternInput[] = [
  { id: 'a1', mode: 'prefix', prefix: 'dead', suffix: '', targetGroupId: 'g-any', label: 'DeadPre' },
  { id: 'a2', mode: 'prefix', prefix: 'cafe', suffix: '', targetGroupId: 'g-any', label: 'CafePre' },
  { id: 'a3', mode: 'suffix', prefix: '', suffix: '9999', targetGroupId: 'g-any', label: 'NinesTail' },
]

interface GroupCase {
  name: string; groups: VanityTargetGroup[]; patterns: VanityPatternInput[]; addr: string
  eip55?: string; expectMatch: boolean; expectIds?: string[]; expectGroupId?: string
}

const cases: GroupCase[] = [
  { name: 'ALL partial rejected', groups: gAll, patterns: allRows, addr: '0xdead111111111111111111111111111111110000', expectMatch: false },
  { name: 'ALL full accepted with all ids', groups: gAll, patterns: allRows, addr: '0xdead11111111111111111111111111111111beef', expectMatch: true, expectIds: ['r1', 'r2'], expectGroupId: 'g-all' },
  { name: 'ANY compiles without positional conflict and accepts 1 hit', groups: gAny, patterns: anyRows, addr: '0xcafe111111111111111111111111111111110000', expectMatch: true, expectIds: ['a2'], expectGroupId: 'g-any' },
  { name: 'ANY records all matching rows when multiple hit', groups: gAny, patterns: anyRows, addr: '0xdead111111111111111111111111111111119999', expectMatch: true, expectIds: ['a1', 'a3'], expectGroupId: 'g-any' },
  { name: 'Ungrouped standalone row matches independently alongside ALL group', groups: gAll, patterns: [...allRows, { id: 'solo', mode: 'prefix', prefix: '7777', suffix: '', label: 'Solo7777' }], addr: '0x7777111111111111111111111111111111110000', expectMatch: true, expectIds: ['solo'] },
  { name: 'Single-row ALL group works', groups: [{ id: 'g-one', label: 'OneAll', mode: 'and-all', minRules: 1, enforcement: 'worker' }], patterns: [{ id: 'o1', mode: 'suffix', prefix: '', suffix: 'face', targetGroupId: 'g-one', label: 'OneTail' }], addr: '0x111111111111111111111111111111111111face', expectMatch: true, expectIds: ['o1'], expectGroupId: 'g-one' },
  { name: 'Single-row ANY group works', groups: [{ id: 'g-one-any', label: 'OneAny', mode: 'any', minRules: 1, enforcement: 'worker', targetMatches: 1 }], patterns: [{ id: 'oa1', mode: 'prefix', prefix: 'babe', suffix: '', targetGroupId: 'g-one-any', label: 'BabePre' }], addr: '0xbabe111111111111111111111111111111110000', expectMatch: true, expectIds: ['oa1'], expectGroupId: 'g-one-any' },
  { name: 'Multi-AND row requires prefix + suffix + substrings together', groups: [], patterns: [{ id: 'm1', mode: 'multi-substring-and', encoding: 'evm', prefix: 'dead', suffix: 'beef', substrings: ['cafe', 'babe'], label: 'MultiEVM' }], addr: '0xdead0000cafe000000000000babe00000000beef', expectMatch: true, expectIds: ['m1'] },
  { name: 'Multi-AND row missing suffix is rejected', groups: [], patterns: [{ id: 'm2', mode: 'multi-substring-and', encoding: 'evm', prefix: 'dead', suffix: 'beef', substrings: ['cafe', 'babe'] }], addr: '0xdead0000cafe000000000000babe000000000000', expectMatch: false },
  { name: 'Multi-AND EVM caseSensitive enforces exact EIP-55 case', groups: [], patterns: [{ id: 'm3', mode: 'multi-substring-and', encoding: 'evm', prefix: 'Ab', suffix: 'Cd', substrings: ['eF'], caseSensitive: true, label: 'MultiCS' }], addr: '0xab000000ef0000000000000000000000000000cd', eip55: 'Ab000000eF0000000000000000000000000000Cd', expectMatch: true, expectIds: ['m3'] },
]

for (const tc of cases) {
  const cfg = compileVanityConfig({ patterns: tc.patterns, targetGroups: tc.groups })
  const nibs = compileNibblePatterns(cfg.compiledPatterns)
  const eip = tc.eip55
  const getEip55 = eip ? () => eip : undefined
  const hitStr = matchAddressAgainstRules(tc.addr, cfg.compiledPatterns, getEip55)
  const hitNaive = matchAddressAgainstRulesNaive(tc.addr, cfg.compiledPatterns, getEip55)
  const digHit = !eip ? matchDigestAgainstCompiled(bodyToDigest(tc.addr), nibs, cfg.compiledPatterns, {}) : null
  const okStr = tc.expectMatch ? hitStr !== null && hitNaive !== null : hitStr === null && hitNaive === null
  const okDig = eip ? true : tc.expectMatch ? digHit !== null : digHit === null
  const okIds = !tc.expectIds || (hitStr !== null && hitStr.matchedPatternIds.join(',') === tc.expectIds.join(','))
  const okGrp = tc.expectGroupId === undefined || (hitStr?.targetGroupId === tc.expectGroupId)
  assert(cfg.valid && okStr && okDig && okIds && okGrp, tc.name)
}

// ANY group shares ONE targetMatches across all members in target-pool
{
  const cfg = compileVanityConfig({ patterns: anyRows, targetGroups: gAny })
  const map = new Map(cfg.compiledPatterns.map((p) => [p.id, p]))
  const st = createTargetPoolTrackerState()
  recordQualifiedPoolMatch(st, ['a1', 'a3'], map, true)
  const after1 = areAllPoolTargetsSatisfied({ allPatterns: cfg.compiledPatterns, state: st, dropFulfilledPatterns: true, seenAddressCount: 1, maxMatches: 99 })
  recordQualifiedPoolMatch(st, ['a2'], map, true)
  const after2 = areAllPoolTargetsSatisfied({ allPatterns: cfg.compiledPatterns, state: st, dropFulfilledPatterns: true, seenAddressCount: 2, maxMatches: 99 })
  const rem = filterRemainingPoolPatterns(cfg.compiledPatterns, cfg.compiledPatterns, st, true)
  assert(!after1 && after2 && st.perGroupHits['g-any'] === 2 && rem.length === 0, 'ANY group shares one targetMatches count across members and drops together')
}

// Multi-AND Base58 rules: excludes 0/O/I/l, preserves case sensitivity by default, never strips 0x
{
  const inv0 = validateMultiSubstrings(['Cafe'], true, { prefix: '0x11', encoding: 'base58' })
  const invO = validateMultiSubstrings(['Oak'], true, { prefix: 'SoL', encoding: 'base58' })
  const okB58 = validateMultiSubstrings(['Moon'], true, { prefix: 'SoL', suffix: '9z', encoding: 'base58' })
  const cfgB58 = compileVanityConfig({ patterns: [{ id: 'b1', mode: 'multi-substring-and', encoding: 'base58', prefix: 'SoL', suffix: '9z', substrings: ['Moon'] }] })
  const hitExact = matchAddressAgainstRules('SoLabcMoonxyz9z', cfgB58.compiledPatterns)
  const missLower = matchAddressAgainstRules('solabcmoonxyz9z', cfgB58.compiledPatterns)
  const rawCheck = checkMultiSubstringAndMatch('SoLabcMoonxyz9z', ['Moon'], true, { prefix: 'SoL', suffix: '9z', encoding: 'base58' })
  assert(!inv0.valid && !invO.valid && okB58.valid && cfgB58.valid && hitExact !== null && missLower === null && rawCheck.matches, 'Multi-AND Base58 rejects 0/O/I/l, keeps 0x literal, and enforces case sensitivity')
}
