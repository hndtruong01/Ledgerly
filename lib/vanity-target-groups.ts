// lib/vanity-target-groups.ts — Target Group sanitization, 40-nibble positional overlap/conflict compiler, and label grouping helpers
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { computeMultiSubstringAndProbability } from '@/lib/vanity-multi-and'
import {
  MAX_VANITY_PATTERN_LABEL_LENGTH, type CompiledTargetGroupSummary, type CompiledVanityPattern,
  type VanityPatternInput, type VanityTargetGroup, type VanityTargetGroupEnforcement, type VanityTargetGroupMode,
} from '@/lib/vanity-rules'

export const MAX_TARGET_GROUPS = 500

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))

export const sanitizeTargetGroups = (raw: unknown): VanityTargetGroup[] => {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>(), out: VanityTargetGroup[] = []
  for (let i = 0; i < raw.length && out.length < MAX_TARGET_GROUPS; i += 1) {
    const item = raw[i]
    if (!isRecord(item) || typeof item.id !== 'string') continue
    const id = item.id.trim().slice(0, 48)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const labelRaw = typeof item.label === 'string' ? item.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : ''
    const mode: VanityTargetGroupMode = item.mode === 'min-k' ? 'min-k' : item.mode === 'any' ? 'any' : 'and-all'
    const enforcement: VanityTargetGroupEnforcement = item.enforcement === 'save-gate' ? 'save-gate' : 'worker'
    const rawMin = typeof item.minRules === 'number' && Number.isFinite(item.minRules) ? Math.floor(item.minRules) : 2
    const rawTarget = typeof item.targetMatches === 'number' && Number.isFinite(item.targetMatches) ? Math.max(1, Math.min(500, Math.floor(item.targetMatches))) : undefined
    out.push({
      id, label: labelRaw || `Target ${out.length + 1}`, mode,
      minRules: Math.max(1, Math.min(MAX_TARGET_GROUPS, rawMin)), enforcement,
      ...(rawTarget !== undefined ? { targetMatches: rawTarget } : {}),
    })
  }
  return out
}

export const extractLabelGroupKey = (label?: string): string | null => {
  const clean = (label ?? '').trim()
  if (!clean) return null
  const sepIdx = clean.indexOf('·')
  const head = (sepIdx > 0 ? clean.slice(0, sepIdx) : clean).trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH)
  return head.length > 0 ? head : null
}

export const findGroupableLabelPrefixes = (patterns: readonly VanityPatternInput[]): Array<{ key: string; indices: number[] }> => {
  const byKey = new Map<string, number[]>()
  for (let i = 0; i < patterns.length; i += 1) {
    const p = patterns[i]
    if (p.targetGroupId) continue
    const key = extractLabelGroupKey(p.label)
    if (!key) continue
    const list = byKey.get(key)
    if (list) list.push(i)
    else byKey.set(key, [i])
  }
  return Array.from(byKey.entries()).filter(([, indices]) => indices.length >= 2).map(([key, indices]) => ({ key, indices }))
}

export const groupPatternsByLabelPrefix = (
  patterns: readonly VanityPatternInput[], existingGroups: readonly VanityTargetGroup[],
): { patterns: VanityPatternInput[]; targetGroups: VanityTargetGroup[]; createdCount: number } => {
  const candidates = findGroupableLabelPrefixes(patterns)
  if (candidates.length === 0) return { patterns: [...patterns], targetGroups: [...existingGroups], createdCount: 0 }
  const nextGroups = [...existingGroups], indexToGroup = new Map<number, { id: string; label: string }>()
  let createdCount = 0
  for (const { key, indices } of candidates) {
    const existing = nextGroups.find((g) => g.label.trim().toLowerCase() === key.toLowerCase())
    if (existing) {
      for (const idx of indices) indexToGroup.set(idx, { id: existing.id, label: existing.label })
      continue
    }
    if (nextGroups.length >= MAX_TARGET_GROUPS) continue
    const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18) || 'group'
    const created: VanityTargetGroup = { id: `tgt-${slug}-${nextGroups.length + 1}`, label: key, mode: 'and-all', minRules: 2, enforcement: 'worker' }
    nextGroups.push(created); createdCount += 1
    for (const idx of indices) indexToGroup.set(idx, { id: created.id, label: created.label })
  }
  const nextPatterns = patterns.map((p, idx) => {
    const assigned = indexToGroup.get(idx)
    return assigned ? { ...p, targetGroupId: assigned.id, targetGroupLabel: assigned.label } : p
  })
  return { patterns: nextPatterns, targetGroups: nextGroups, createdCount }
}

const extractFixedSlotsFromCompiled = (c: CompiledVanityPattern): Array<{ pos: number; ch: string }> => {
  const slots: Array<{ pos: number; ch: string }> = []
  const pushRange = (start: number, str: string): void => {
    for (let i = 0; i < str.length; i += 1) slots.push({ pos: start + i, ch: str[i] })
  }
  if (c.mode === 'prefix' && c.cleanPrefix) pushRange(0, c.cleanPrefix)
  else if (c.mode === 'suffix' && c.cleanSuffix) pushRange(40 - c.cleanSuffix.length, c.cleanSuffix)
  else if (c.mode === 'both' || (c.mode === 'multi-substring-and' && c.encoding !== 'base58')) {
    if (c.cleanPrefix) pushRange(0, c.cleanPrefix)
    if (c.cleanSuffix) pushRange(40 - c.cleanSuffix.length, c.cleanSuffix)
  } else if (c.mode === 'fixed-positions') {
    const map = c.fixedPositions ?? parseFixedPositionsSpec(c.cleanPrefix)
    for (const [k, v] of Object.entries(map)) {
      const pos = Number.parseInt(k, 10)
      if (Number.isInteger(pos) && pos >= 0 && pos < 40 && v) slots.push({ pos, ch: v[0] })
    }
  } else if ((c.mode === 'mirror' || c.mode === 'same-ends') && !c.freeChars && c.cleanPrefix) {
    pushRange(0, c.cleanPrefix)
    const tail = c.cleanSuffix || (c.mode === 'mirror' ? c.cleanPrefix.split('').reverse().join('') : c.cleanPrefix)
    pushRange(40 - tail.length, tail)
  }
  return slots
}

const computeAtLeastKProbability = (probs: readonly number[], k: number): number => {
  const n = probs.length
  if (n === 0 || k <= 0) return 1
  if (k > n) return 0
  const dp = new Array<number>(k + 1).fill(0)
  dp[0] = 1
  for (let i = 0; i < n; i += 1) {
    const p = Math.max(0, Math.min(1, probs[i])), q = 1 - p
    dp[k] = dp[k] + dp[k - 1] * p
    for (let j = k - 1; j >= 1; j -= 1) dp[j] = dp[j] * q + dp[j - 1] * p
    dp[0] = dp[0] * q
  }
  return Math.max(0, Math.min(1, dp[k]))
}

const analyzeTargetGroup = (group: VanityTargetGroup, members: CompiledVanityPattern[]): CompiledTargetGroupSummary => {
  const slotMap = new Map<number, { lower: string; exact: string; cs: boolean }>(), conflicts: string[] = []
  let nonFixedProb = 1, nonFixedEffHex = 0
  if (group.mode === 'and-all') {
    for (const m of members) {
      const slots = extractFixedSlotsFromCompiled(m)
      for (const s of slots) {
        const lower = s.ch.toLowerCase(), prev = slotMap.get(s.pos)
        if (!prev) slotMap.set(s.pos, { lower, exact: s.ch, cs: m.caseSensitive })
        else if (prev.lower !== lower) conflicts.push(`pos ${s.pos}: '${prev.lower}' vs '${lower}'`)
        else if (prev.cs && m.caseSensitive && prev.exact !== s.ch) conflicts.push(`pos ${s.pos}: case '${prev.exact}' vs '${s.ch}'`)
        else if (!prev.cs && m.caseSensitive) slotMap.set(s.pos, { lower, exact: s.ch, cs: true })
      }
      if (m.mode === 'multi-substring-and') {
        const subOnly = slots.length > 0
          ? computeMultiSubstringAndProbability(m.substrings ?? [], m.caseSensitive, { prefixLen: 0, suffixLen: 0, encoding: m.encoding })
          : null
        nonFixedProb *= Math.max(1e-30, subOnly ? subOnly.probability : m.probability)
        nonFixedEffHex += subOnly ? subOnly.effectiveHexChars : m.effectiveHexChars
      } else if (slots.length === 0) {
        nonFixedProb *= Math.max(1e-30, m.probability); nonFixedEffHex += m.effectiveHexChars
      }
    }
  }
  let fixedAlphaCs = 0
  for (const s of slotMap.values()) if (s.cs && /[a-f]/i.test(s.lower)) fixedAlphaCs += 1
  const fixedProb = slotMap.size > 0 ? Math.pow(16, -slotMap.size) * Math.pow(2, -fixedAlphaCs) : 1
  const andAllProb = conflicts.length > 0 ? 0 : Math.min(1, fixedProb * nonFixedProb)
  const andAllEffPos = Number((slotMap.size + fixedAlphaCs * 0.25 + nonFixedEffHex).toFixed(2))
  const minRules = group.mode === 'and-all' ? members.length : group.mode === 'any' ? 1 : Math.max(1, Math.min(members.length, group.minRules))
  const prob = group.mode === 'and-all' ? andAllProb : computeAtLeastKProbability(members.map((m) => m.probability), minRules)
  const effectivePositions = group.mode === 'and-all' ? andAllEffPos : Number((prob > 0 ? Math.log(1 / prob) / Math.log(16) : 0).toFixed(2))
  const oddsOneIn = prob > 0 ? Math.max(1, Math.round(1 / prob)) : Number.MAX_SAFE_INTEGER
  return {
    id: group.id, label: group.label, mode: group.mode, minRules, totalRules: members.length,
    enforcement: group.enforcement, ...(group.targetMatches ? { targetMatches: group.targetMatches } : {}),
    effectivePositions, probability: prob, oddsOneIn, conflicts,
    exceedsOver9: group.mode === 'and-all' && effectivePositions > 9,
  }
}

export interface TargetGroupsCompileOutput {
  compiledPatterns: CompiledVanityPattern[]; summaries: CompiledTargetGroupSummary[]
  combinedProbability: number; combinedExpectedAttempts: number
  maxGroupHexChars: number; conflictError: string | null; warnings: string[]
}

export const compileTargetGroups = (compiled: CompiledVanityPattern[], rawGroups?: readonly VanityTargetGroup[]): TargetGroupsCompileOutput => {
  const groupDefs = new Map<string, VanityTargetGroup>((rawGroups ?? []).map((g) => [g.id, g]))
  const groupedMembers = new Map<string, CompiledVanityPattern[]>(), standalone: CompiledVanityPattern[] = []
  for (const c of compiled) {
    if (c.targetGroupId) {
      if (!groupDefs.has(c.targetGroupId)) {
        groupDefs.set(c.targetGroupId, { id: c.targetGroupId, label: c.targetGroupLabel?.trim() || c.targetGroupId, mode: 'and-all', minRules: 2, enforcement: 'worker' })
      }
      const list = groupedMembers.get(c.targetGroupId)
      if (list) list.push(c)
      else groupedMembers.set(c.targetGroupId, [c])
    } else standalone.push(c)
  }

  const summaries: CompiledTargetGroupSummary[] = [], resolvedGroupById = new Map<string, VanityTargetGroup>(), warnings: string[] = []
  let conflictError: string | null = null, maxGroupHexChars = 0
  for (const [gId, members] of groupedMembers.entries()) {
    const def = groupDefs.get(gId)
    if (!def) continue
    resolvedGroupById.set(gId, def)
    const sum = analyzeTargetGroup(def, members)
    summaries.push(sum)
    if (sum.conflicts.length > 0 && !conflictError) conflictError = `Target "${sum.label}" has conflicting fixed positions (${sum.conflicts.join('; ')}).`
    if (sum.effectivePositions > maxGroupHexChars) maxGroupHexChars = sum.effectivePositions
    if (sum.exceedsOver9) warnings.push(`Target "${sum.label}" requires ${sum.effectivePositions} merged positions (>9)`)
  }

  const enrichedPatterns = compiled.map((c): CompiledVanityPattern => {
    const g = c.targetGroupId ? resolvedGroupById.get(c.targetGroupId) : undefined
    if (!g) return c
    const count = groupedMembers.get(g.id)?.length ?? 1
    const resolvedMin = g.mode === 'and-all' ? count : g.mode === 'any' ? 1 : Math.max(1, Math.min(count, g.minRules))
    return {
      ...c, targetGroupLabel: g.label, targetGroupMode: g.mode, targetGroupMinRules: resolvedMin,
      targetGroupEnforcement: g.enforcement, ...(g.targetMatches ? { targetGroupTargetMatches: g.targetMatches } : {}),
    }
  })
  const standaloneProb = standalone.reduce((acc, c) => acc + c.probability, 0)
  const groupProb = summaries.reduce((acc, s) => acc + s.probability, 0)
  const combinedProbability = Math.min(1, standaloneProb + groupProb)
  const combinedExpectedAttempts = combinedProbability > 0 ? Math.max(1, Math.round(1 / combinedProbability)) : 0
  return { compiledPatterns: enrichedPatterns, summaries, combinedProbability, combinedExpectedAttempts, maxGroupHexChars, conflictError, warnings }
}
