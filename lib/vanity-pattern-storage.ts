// lib/vanity-pattern-storage.ts — Debounce-friendly localStorage persistence for working EVM pattern rows and Base58 pattern state

import { serializeVanityPatterns } from '@/lib/url-state/parser'
import type { Base58PlacementMode, Base58VanityChain, NonEvmSecretMode } from '@/lib/vanity-base58'
import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import {
  MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, type VanityCharCountComparator,
  type VanityCharCountTarget, type VanityPalindromeLengthMode, type VanityPatternInput, type VanityPatternMode, type VanityTargetGroup,
} from '@/lib/vanity-rules'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'

export const VANITY_WORKING_PATTERNS_KEY = 'ledgerly.vanity.working_patterns.v1'
export const VANITY_BASE58_STATE_KEY = 'ledgerly.vanity.base58_state.v1'

export interface Base58WorkingPatternState {
  chain: Base58VanityChain; mode: Base58PlacementMode; pattern: string; caseSensitive: boolean; secretMode?: NonEvmSecretMode
}

export interface LoadedWorkingVanityPatterns {
  patterns: VanityPatternInput[]
  targetGroups?: VanityTargetGroup[]
  lastUrlP: string
}

const VALID_MODES: ReadonlyArray<VanityPatternMode> = [
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere',
  'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions',
]
const VALID_B58_CHAINS: ReadonlyArray<Base58VanityChain> = ['bitcoin-p2wpkh', 'bitcoin-p2tr', 'bitcoin-p2pkh', 'bitcoin-p2sh', 'solana', 'tron', 'sui', 'aptos']
const VALID_B58_MODES: ReadonlyArray<Base58PlacementMode> = ['prefix', 'suffix', 'contains']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const findMode = (v: unknown): VanityPatternMode => (typeof v === 'string' ? VALID_MODES.find((m) => m === v) : undefined) ?? 'prefix'
const readOptionalString = (v: unknown, maxLen: number): string | undefined => {
  if (typeof v !== 'string') return undefined
  const clean = v.trim().slice(0, maxLen)
  return clean.length > 0 ? clean : undefined
}

const parseCharCountsField = (v: unknown): VanityCharCountTarget[] | undefined => {
  if (!Array.isArray(v)) return undefined
  const out: VanityCharCountTarget[] = []
  for (const item of v) {
    if (!isRecord(item)) continue
    if (typeof item.char === 'string' && /^[0-9a-fA-F]$/.test(item.char) && typeof item.count === 'number' && Number.isFinite(item.count)) {
      out.push({ char: item.char, count: Math.max(1, Math.min(40, Math.floor(item.count))) })
    }
  }
  return out.length > 0 ? out : undefined
}

const parseFixedPositionsField = (v: unknown): Record<number, string> | undefined => {
  if (!isRecord(v)) return undefined
  const raw: Record<number, string> = {}
  for (const [k, val] of Object.entries(v)) {
    const idx = Number.parseInt(k, 10)
    if (Number.isInteger(idx) && idx >= 0 && idx < 40 && typeof val === 'string' && /^[0-9a-fA-F]$/.test(val)) raw[idx] = val
  }
  const normalized = parseFixedPositionsSpec(raw)
  return Object.keys(normalized).length > 0 ? normalized : undefined
}

const sanitizeOnePattern = (raw: unknown, idx: number): VanityPatternInput | null => {
  if (!isRecord(raw)) return null
  const mode = findMode(raw.mode)
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : `pat-${idx}`
  const prefix = typeof raw.prefix === 'string' ? raw.prefix.slice(0, 64) : ''
  const suffix = typeof raw.suffix === 'string' ? raw.suffix.slice(0, 12) : ''
  const length = typeof raw.length === 'number' && Number.isFinite(raw.length) ? Math.max(1, Math.min(40, Math.floor(raw.length))) : undefined
  const targetMatches = typeof raw.targetMatches === 'number' && Number.isFinite(raw.targetMatches) ? Math.max(1, Math.min(100, Math.floor(raw.targetMatches))) : undefined
  const charCounts = parseCharCountsField(raw.charCounts)
  const charCountComparator: VanityCharCountComparator | undefined = raw.charCountComparator === 'exact' ? 'exact' : raw.charCountComparator === 'at-least' ? 'at-least' : undefined
  const palindromeLengthMode: VanityPalindromeLengthMode | undefined = raw.palindromeLengthMode === 'exact' ? 'exact' : raw.palindromeLengthMode === 'min' ? 'min' : undefined
  const substrings = Array.isArray(raw.substrings) ? raw.substrings.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(0, 8) : undefined
  const fixedPositions = parseFixedPositionsField(raw.fixedPositions)
  const label = readOptionalString(raw.label, MAX_VANITY_PATTERN_LABEL_LENGTH)
  const sourceAddress = readOptionalString(raw.sourceAddress, 64)
  const patternKind = readOptionalString(raw.patternKind, 32)
  const batchTag = readOptionalString(raw.batchTag, 48)
  const targetGroupId = readOptionalString(raw.targetGroupId, 48)
  const targetGroupLabel = readOptionalString(raw.targetGroupLabel, MAX_VANITY_PATTERN_LABEL_LENGTH)
  const encoding = raw.encoding === 'base58' ? 'base58' : raw.encoding === 'evm' ? 'evm' : undefined
  return {
    id, mode, ...(encoding ? { encoding } : {}), prefix, suffix,
    ...(length !== undefined ? { length } : {}),
    ...(typeof raw.freeChars === 'boolean' ? { freeChars: raw.freeChars } : {}),
    ...(typeof raw.caseSensitive === 'boolean' ? { caseSensitive: raw.caseSensitive } : {}),
    ...(label ? { label } : {}),
    ...(typeof raw.labelAuto === 'boolean' ? { labelAuto: raw.labelAuto } : {}),
    ...(raw.disabled === true ? { disabled: true } : {}),
    ...(targetMatches !== undefined ? { targetMatches } : {}),
    ...(charCounts ? { charCounts } : {}),
    ...(charCountComparator ? { charCountComparator } : {}),
    ...(palindromeLengthMode ? { palindromeLengthMode } : {}),
    ...(substrings && substrings.length > 0 ? { substrings } : {}),
    ...(fixedPositions ? { fixedPositions } : {}),
    ...(sourceAddress ? { sourceAddress } : {}),
    ...(patternKind ? { patternKind } : {}),
    ...(batchTag ? { batchTag } : {}),
    ...(targetGroupId ? { targetGroupId } : {}),
    ...(targetGroupLabel ? { targetGroupLabel } : {}),
  }
}

export const computePatternsUrlKey = (patterns: readonly VanityPatternInput[]): string =>
  serializeVanityPatterns(
    patterns.slice(0, MAX_VANITY_PATTERNS).map((p, idx) => ({
      id: p.id || `pat-${idx}`,
      mode: p.mode ?? 'prefix',
      prefix: p.prefix,
      suffix: p.suffix,
      ...(p.length !== undefined ? { length: p.length } : {}),
      ...(p.palindromeLengthMode ? { palindromeLengthMode: p.palindromeLengthMode } : {}),
      ...(p.freeChars ? { freeChars: true } : {}),
      ...(p.caseSensitive ? { caseSensitive: true } : {}),
      ...(p.label?.trim() ? { label: p.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}),
    }))
  )

export const shouldRestoreWorkingPatterns = (
  stored: LoadedWorkingVanityPatterns | null,
  params: URLSearchParams
): stored is LoadedWorkingVanityPatterns => {
  if (!stored || stored.patterns.length === 0) return false
  if (params.get('plan')?.trim() || params.get('preset')?.trim()) return false
  const urlP = params.get('patterns') ?? params.get('p')
  if (!urlP) return true
  return urlP === stored.lastUrlP || computePatternsUrlKey(stored.patterns) === urlP
}

export const loadWorkingVanityPatterns = (): LoadedWorkingVanityPatterns | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(VANITY_WORKING_PATTERNS_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    const rawList = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.patterns) ? parsed.patterns : null
    if (!rawList) return null
    const out: VanityPatternInput[] = []
    for (let i = 0; i < rawList.length && out.length < MAX_VANITY_PATTERNS; i += 1) {
      const clean = sanitizeOnePattern(rawList[i], i)
      if (clean) out.push(clean)
    }
    if (out.length === 0) return null
    const lastUrlP = isRecord(parsed) && typeof parsed.lastUrlP === 'string' ? parsed.lastUrlP : ''
    const targetGroups = isRecord(parsed) ? sanitizeTargetGroups(parsed.targetGroups) : []
    return { patterns: out, ...(targetGroups.length > 0 ? { targetGroups } : {}), lastUrlP }
  } catch {
    return null
  }
}

export const saveWorkingVanityPatterns = (patterns: readonly VanityPatternInput[], targetGroups?: readonly VanityTargetGroup[]): void => {
  if (typeof window === 'undefined') return
  try {
    const clean: VanityPatternInput[] = []
    for (let i = 0; i < patterns.length && clean.length < MAX_VANITY_PATTERNS; i += 1) {
      const item = sanitizeOnePattern(patterns[i], i)
      if (item) clean.push(item)
    }
    const cleanGroups = sanitizeTargetGroups(targetGroups)
    window.localStorage.setItem(
      VANITY_WORKING_PATTERNS_KEY,
      JSON.stringify({ patterns: clean, ...(cleanGroups.length > 0 ? { targetGroups: cleanGroups } : {}), lastUrlP: computePatternsUrlKey(clean) })
    )
  } catch { /* ignore */ }
}

export const loadWorkingBase58State = (): Base58WorkingPatternState | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(VANITY_BASE58_STATE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return null
    const chain = VALID_B58_CHAINS.find((c) => c === parsed.chain) ?? null
    const mode = VALID_B58_MODES.find((m) => m === parsed.mode) ?? null
    const pattern = typeof parsed.pattern === 'string' ? parsed.pattern.slice(0, 24) : null
    const caseSensitive = typeof parsed.caseSensitive === 'boolean' ? parsed.caseSensitive : true
    const secretMode: NonEvmSecretMode = parsed.secretMode === 'seed-12' ? 'seed-12' : 'raw-key'
    if (!chain || !mode || pattern === null) return null
    return { chain, mode, pattern, caseSensitive, secretMode }
  } catch { return null }
}

export const saveWorkingBase58State = (state: Base58WorkingPatternState): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(VANITY_BASE58_STATE_KEY, JSON.stringify({
      chain: state.chain, mode: state.mode, pattern: state.pattern.slice(0, 24),
      caseSensitive: Boolean(state.caseSensitive), secretMode: state.secretMode === 'seed-12' ? 'seed-12' : 'raw-key',
    }))
  } catch { /* ignore */ }
}
