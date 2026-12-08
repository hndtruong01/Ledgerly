// lib/vanity-presets.ts — Word-to-Hex helper, My Presets (max 100), Run History (max 200), interrupted-run recovery, and MongoDB write-through sync
import { clampPalindromeOddLength } from '@/lib/vanity-palindrome'
import {
  MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPatternMode,
  type VanityStopMode, type VanityStopReason, type VanityTargetGroup,
} from '@/lib/vanity-rules'
import { sanitizeTargetGroups } from '@/lib/vanity-target-groups'
import type { VanityGenerationMode, VanitySeedScanModeOption, VanitySeedWordCount } from '@/lib/vanity-seed-words'
export const MAX_SAVED_PRESETS = 100
export const MAX_HISTORY_ENTRIES = 200
export const PRESETS_STORAGE_KEY = 'ledgerly.vanity.presets.v1'
export const HISTORY_STORAGE_KEY = 'ledgerly.vanity.history.v1'
export const IN_PROGRESS_RUN_KEY = 'ledgerly.vanity.inprogress.v1'
export const LOCAL_IMPORTED_FLAG_KEY = 'ledgerly.vanity.mongoImported.v1'

export type HexPlacementMode = 'prefix' | 'suffix' | 'contains'
export type VanitySyncStatus = 'synced' | 'syncing' | 'offline'

const VALID_PRESET_MODES: ReadonlyArray<VanityPatternMode> = [
  'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere',
  'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions',
]

export const computePlacementOdds = (hex: string, mode: HexPlacementMode): number => {
  const k = hex.length
  if (k <= 0) return 1
  if (mode === 'contains') return Math.max(1, Math.round(1 / Math.min(1, Math.max(1, 40 - k + 1) * Math.pow(16, -k))))
  return Math.max(1, Math.round(Math.pow(16, k)))
}

const LEET_MAP: Record<string, string> = {
  a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'f',
  o: '0', i: '1', l: '1', s: '5', t: '7', g: '9', z: '2',
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
}

export interface WordHexCandidate {
  hex: string; note: string; prefixOdds: number; suffixOdds: number; containsOdds: number
}

export interface WordToHexAnalysis {
  raw: string; clean: string; valid: boolean; tooShort: boolean; blockedAbove8: boolean
  warnAbove6: boolean; unmappedLetters: string[]; nonHexChars: string[]; candidates: WordHexCandidate[]
}

export const analyzeWordToHex = (input: string, strictHexOnly: boolean = false): WordToHexAnalysis => {
  const clean = input.trim().toLowerCase().replace(/^0x/i, '').replace(/\s+/g, '')
  const len = clean.length
  if (len === 0) {
    return { raw: input, clean, valid: false, tooShort: true, blockedAbove8: false, warnAbove6: false, unmappedLetters: [], nonHexChars: [], candidates: [] }
  }

  const unmappedSet = new Set<string>()
  const nonHexSet = new Set<string>()
  let mapped = ''
  for (let i = 0; i < len; i += 1) {
    const ch = clean[i]
    if (!/^[0-9a-f]$/i.test(ch)) nonHexSet.add(ch)
    const hexCh = strictHexOnly ? (/^[0-9a-f]$/i.test(ch) ? ch : undefined) : LEET_MAP[ch]
    if (!hexCh) unmappedSet.add(ch)
    else mapped += hexCh
  }
  const unmappedLetters = Array.from(unmappedSet)
  const nonHexChars = Array.from(nonHexSet)

  if (unmappedLetters.length > 0 || len > 8 || len < 2) {
    return {
      raw: input, clean, valid: false, tooShort: len < 2, blockedAbove8: len > 8,
      warnAbove6: len > 6, unmappedLetters, nonHexChars, candidates: [],
    }
  }

  const variants: Array<{ hex: string; note: string }> = [{ hex: mapped, note: strictHexOnly ? 'Exact hex pattern' : 'Primary leet match' }]
  const altVowel = mapped.replace(/e/g, '3').replace(/a/g, '4').replace(/b/g, '8')
  if (!strictHexOnly && altVowel !== mapped) variants.push({ hex: altVowel, note: 'Numeric leet variant' })
  if (mapped.length <= 7) variants.push({ hex: `0${mapped}`, note: 'Leading zero variant' })
  if (mapped.length <= 6) variants.push({ hex: `${mapped}88`, note: 'Double 88 suffix variant' })

  const seen = new Set<string>()
  const candidates: WordHexCandidate[] = []
  for (const v of variants) {
    if (v.hex.length > 8 || seen.has(v.hex)) continue
    seen.add(v.hex)
    candidates.push({
      hex: v.hex, note: v.note,
      prefixOdds: computePlacementOdds(v.hex, 'prefix'),
      suffixOdds: computePlacementOdds(v.hex, 'suffix'),
      containsOdds: computePlacementOdds(v.hex, 'contains'),
    })
  }
  return { raw: input, clean, valid: true, tooShort: false, blockedAbove8: false, warnAbove6: len > 6, unmappedLetters: [], nonHexChars, candidates }
}

export interface SavedVanityPreset {
  id: string; name: string; patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
  workerCount: number; stopMode: VanityStopMode; generationMode?: VanityGenerationMode; seedScanMode?: VanitySeedScanModeOption; seedWordCount?: VanitySeedWordCount
  targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number; updatedAt: string
}

export interface VanityRunHistoryEntry {
  id: string; timestamp: string; patterns: VanityPatternInput[]; targetGroups?: VanityTargetGroup[]
  patternSummary: string; mode: string; workerCount: number; generationMode?: VanityGenerationMode; seedScanMode?: VanitySeedScanModeOption; seedWordCount?: VanitySeedWordCount
  stopMode: VanityStopMode; targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number
  attempts: number; durationMs: number; speed: number; stopReason: VanityStopReason; interrupted?: boolean; matchCount: number; savedCount?: number; source?: 'vanity' | 'wordlist'
}

export const formatSinglePatternRule = (p: VanityPatternInput): string => {
  const mode = p.mode ?? 'prefix'
  const rawRule = mode === 'char-count'
    ? `char-count:${p.charCountComparator === 'exact' ? 'exact:' : ''}${(p.charCounts ?? []).map((t) => `${t.char}x${t.count}`).join('+') || p.prefix}`
    : mode === 'palindrome-anywhere'
      ? `palindrome-anywhere:${p.palindromeLengthMode === 'min' ? '>=' : ''}${clampPalindromeOddLength(p.length ?? 7)}`
      : mode === 'both' ? `both:${p.prefix}..${p.suffix}` : mode === 'suffix' ? `suffix:${p.suffix || p.prefix}` : mode === 'contains' ? `contains:${p.prefix || p.suffix}` : mode === 'repeat-start' || mode === 'repeat-anywhere' ? `${mode}:${p.freeChars ? 'any' : p.prefix || 'any'}x${p.length ?? 4}` : mode === 'mirror' || mode === 'same-ends' ? `${mode}:${p.freeChars ? `free(${p.length ?? 4})` : p.prefix}` : `prefix:${p.prefix}`
  const custom = p.label?.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH)
  return custom ? `${custom} (${rawRule})` : rawRule
}

export const formatVanityPatternSummary = (patterns: VanityPatternInput[]): string => patterns.map(formatSinglePatternRule).join(' | ')

export const sanitizePatternListForStorage = (patterns: VanityPatternInput[]): VanityPatternInput[] =>
  patterns.slice(0, MAX_VANITY_PATTERNS).map((p, idx) => {
    const cleanLabel = typeof p.label === 'string' && p.label.trim() ? p.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined
    const mode = VALID_PRESET_MODES.find((m) => m === p.mode) ?? 'prefix'
    const cleanCharCounts = Array.isArray(p.charCounts)
      ? p.charCounts
          .filter((t) => t && typeof t.char === 'string' && /^[0-9a-fA-F]$/.test(t.char) && Number.isFinite(t.count) && t.count >= 1 && t.count <= 40)
          .map((t) => ({ char: Boolean(p.caseSensitive) ? t.char : t.char.toLowerCase(), count: Math.floor(t.count) }))
      : undefined
    const rawPrefixModes = mode === 'char-count' || mode === 'fixed-positions' || mode === 'multi-substring-and'
    const encoding = p.encoding === 'base58' ? 'base58' : p.encoding === 'evm' ? 'evm' : undefined
    const isB58Multi = mode === 'multi-substring-and' && encoding === 'base58'
    return {
      id: p.id || `pat-${idx}`, mode, ...(encoding ? { encoding } : {}),
      prefix: rawPrefixModes ? (p.prefix || '').slice(0, 64) : (p.prefix || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12),
      suffix: isB58Multi ? (p.suffix || '').replace(/[^1-9A-HJ-NP-Za-km-z]/g, '').slice(0, 24) : (p.suffix || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12),
      ...(p.length !== undefined ? { length: mode === 'palindrome-anywhere' ? clampPalindromeOddLength(p.length) : p.length } : {}),
      ...(cleanCharCounts ? { charCounts: cleanCharCounts } : {}),
      ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}),
      ...(p.palindromeLengthMode ? { palindromeLengthMode: p.palindromeLengthMode } : {}),
      ...(p.fixedPositions ? { fixedPositions: p.fixedPositions } : {}),
      ...(Array.isArray(p.substrings) ? { substrings: p.substrings.slice(0, 8) } : {}),
      freeChars: Boolean(p.freeChars), caseSensitive: isB58Multi ? p.caseSensitive !== false : Boolean(p.caseSensitive), ...(p.disabled ? { disabled: true } : {}), ...(cleanLabel ? { label: cleanLabel } : {}),
      ...(p.targetGroupId ? { targetGroupId: p.targetGroupId.trim().slice(0, 48) } : {}),
      ...(p.targetGroupLabel ? { targetGroupLabel: p.targetGroupLabel.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) } : {}),
    }
  })

export const loadVanityPresets = (): SavedVanityPreset[] => {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PRESETS_STORAGE_KEY) || '[]') as SavedVanityPreset[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_SAVED_PRESETS) : []
  } catch { return [] }
}

export const saveVanityPresets = (presets: SavedVanityPreset[]): SavedVanityPreset[] => {
  const capped = presets.slice(0, MAX_SAVED_PRESETS).map((pr) => ({ ...pr, patterns: sanitizePatternListForStorage(pr.patterns), ...(pr.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(pr.targetGroups) } : {}) }))
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(capped)) } catch { /* ignore */ } }
  return capped
}

export const loadVanityHistory = (): VanityRunHistoryEntry[] => {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) || '[]') as VanityRunHistoryEntry[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ENTRIES) : []
  } catch { return [] }
}

export const saveVanityHistory = (entries: VanityRunHistoryEntry[]): VanityRunHistoryEntry[] => {
  const capped = entries.slice(0, MAX_HISTORY_ENTRIES).map((e) => ({ ...e, patterns: sanitizePatternListForStorage(e.patterns), ...(e.targetGroups?.length ? { targetGroups: sanitizeTargetGroups(e.targetGroups) } : {}) }))
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(capped)) } catch { /* ignore */ } }
  return capped
}

export const saveInProgressVanityRun = (entry: Omit<VanityRunHistoryEntry, 'stopReason' | 'interrupted'>): void => {
  if (typeof window === 'undefined') return
  try {
    const clean = { ...entry, patterns: sanitizePatternListForStorage(entry.patterns) }
    window.localStorage.setItem(IN_PROGRESS_RUN_KEY, JSON.stringify(clean))
  } catch { /* ignore */ }
}

export const clearInProgressVanityRun = (): void => {
  if (typeof window === 'undefined') return
  try { window.localStorage.removeItem(IN_PROGRESS_RUN_KEY) } catch { /* ignore */ }
}

export const recoverInterruptedVanityRun = (): VanityRunHistoryEntry | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(IN_PROGRESS_RUN_KEY)
    if (!raw) return null
    window.localStorage.removeItem(IN_PROGRESS_RUN_KEY)
    const parsed = JSON.parse(raw) as VanityRunHistoryEntry
    if (!parsed || !parsed.id || !Array.isArray(parsed.patterns)) return null
    return {
      ...parsed,
      patterns: sanitizePatternListForStorage(parsed.patterns),
      stopReason: 'Interrupted by reload',
      interrupted: true,
    }
  } catch { return null }
}

export const syncPresetsToAppSettings = async (presets: SavedVanityPreset[]): Promise<boolean> => {
  try {
    const res = await fetch('/api/vanity/presets', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: saveVanityPresets(presets) }),
    })
    return res.ok
  } catch { return false }
}
