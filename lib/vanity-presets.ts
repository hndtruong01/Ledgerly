// lib/vanity-presets.ts — Built-in quick pattern groups, Word-to-Hex leet helper, My Presets (max 30), and Run History (max 50)
import type { VanityPatternInput, VanityPatternMode, VanityStopMode, VanityStopReason } from '@/lib/vanity-rules'

export const MAX_SAVED_PRESETS = 30
export const MAX_HISTORY_ENTRIES = 50
export const PRESETS_STORAGE_KEY = 'ledgerly.vanity.presets.v1'
export const HISTORY_STORAGE_KEY = 'ledgerly.vanity.history.v1'

export type QuickChipMode = 'prefix' | 'suffix' | 'contains'

export interface QuickPatternChip {
  id: string
  hex: string
  label: string
  defaultMode: QuickChipMode
}

export interface QuickPatternGroup {
  id: string
  title: string
  chips: QuickPatternChip[]
}

export const BUILTIN_QUICK_PATTERN_GROUPS: QuickPatternGroup[] = [
  {
    id: 'purpose-suffixes', title: 'Purpose suffixes',
    chips: [
      { id: 'ps-dead', hex: 'dead', label: 'dead (test wallet)', defaultMode: 'suffix' },
      { id: 'ps-cafe', hex: 'cafe', label: 'cafe (daily spending)', defaultMode: 'suffix' },
      { id: 'ps-decade', hex: 'decade', label: 'decade (long-term)', defaultMode: 'suffix' },
    ],
  },
  {
    id: 'vn-lucky', title: 'Vietnam lucky numbers',
    chips: ['6868', '8888', '3939', '7979', '1368', '6789', '6688', '9999'].map((hex) => ({
      id: `vn-${hex}`, hex, label: hex, defaultMode: 'suffix' as const,
    })),
  },
  {
    id: 'hex-words', title: 'Real hex words',
    chips: ['dead', 'beef', 'cafe', 'face', 'fade', 'feed', 'deed', 'bead', 'facade', 'c0ffee', 'f00d'].map((hex) => ({
      id: `hw-${hex}`, hex, label: hex, defaultMode: 'prefix' as const,
    })),
  },
]

export const computeQuickChipOdds = (hex: string, mode: QuickChipMode): number => {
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
  hex: string
  note: string
  prefixOdds: number
  suffixOdds: number
  containsOdds: number
}

export interface WordToHexAnalysis {
  raw: string
  clean: string
  valid: boolean
  tooShort: boolean
  blockedAbove8: boolean
  warnAbove6: boolean
  unmappedLetters: string[]
  candidates: WordHexCandidate[]
}

export const analyzeWordToHex = (input: string): WordToHexAnalysis => {
  const clean = input.trim().toLowerCase().replace(/\s+/g, '')
  const len = clean.length
  if (len === 0) return { raw: input, clean, valid: false, tooShort: true, blockedAbove8: false, warnAbove6: false, unmappedLetters: [], candidates: [] }
  if (len > 8) return { raw: input, clean, valid: false, tooShort: false, blockedAbove8: true, warnAbove6: true, unmappedLetters: [], candidates: [] }

  const unmappedSet = new Set<string>()
  let mapped = ''
  for (let i = 0; i < len; i += 1) {
    const ch = clean[i]
    const hexCh = LEET_MAP[ch]
    if (!hexCh) unmappedSet.add(ch)
    else mapped += hexCh
  }
  const unmappedLetters = Array.from(unmappedSet)
  if (unmappedLetters.length > 0 || len < 2) {
    return { raw: input, clean, valid: false, tooShort: len < 2, blockedAbove8: false, warnAbove6: len > 6, unmappedLetters, candidates: [] }
  }

  const variants: Array<{ hex: string; note: string }> = [{ hex: mapped, note: 'Primary leet match' }]
  const altVowel = mapped.replace(/e/g, '3').replace(/a/g, '4').replace(/b/g, '8')
  if (altVowel !== mapped) variants.push({ hex: altVowel, note: 'Numeric leet variant' })
  if (mapped.length <= 7) variants.push({ hex: `0${mapped}`, note: 'Leading zero variant' })
  if (mapped.length <= 6) variants.push({ hex: `${mapped}88`, note: 'Lucky 88 suffix variant' })

  const seen = new Set<string>()
  const candidates: WordHexCandidate[] = []
  for (const v of variants) {
    if (v.hex.length > 8 || seen.has(v.hex)) continue
    seen.add(v.hex)
    candidates.push({
      hex: v.hex, note: v.note,
      prefixOdds: computeQuickChipOdds(v.hex, 'prefix'),
      suffixOdds: computeQuickChipOdds(v.hex, 'suffix'),
      containsOdds: computeQuickChipOdds(v.hex, 'contains'),
    })
  }
  return { raw: input, clean, valid: true, tooShort: false, blockedAbove8: false, warnAbove6: len > 6, unmappedLetters: [], candidates }
}

export interface SavedVanityPreset {
  id: string; name: string; patterns: VanityPatternInput[]; workerCount: number; stopMode: VanityStopMode
  targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number; updatedAt: string
}

export interface VanityRunHistoryEntry {
  id: string; timestamp: string; patterns: VanityPatternInput[]; patternSummary: string; mode: string
  workerCount: number; stopMode: VanityStopMode; targetMatches: number; targetSeconds: number
  maxRunMinutes: number; maxAttemptsCap: number; attempts: number; durationMs: number; speed: number
  stopReason: VanityStopReason; matchCount: number
}

export const sanitizePatternListForStorage = (patterns: VanityPatternInput[]): VanityPatternInput[] =>
  patterns.slice(0, 10).map((p, idx) => ({
    id: p.id || `pat-${idx}`, mode: (p.mode ?? 'prefix') as VanityPatternMode,
    prefix: (p.prefix || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12),
    suffix: (p.suffix || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12),
    length: p.length, freeChars: Boolean(p.freeChars), caseSensitive: Boolean(p.caseSensitive),
  }))

export const loadVanityPresets = (): SavedVanityPreset[] => {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PRESETS_STORAGE_KEY) || '[]') as SavedVanityPreset[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_SAVED_PRESETS) : []
  } catch { return [] }
}

export const saveVanityPresets = (presets: SavedVanityPreset[]): SavedVanityPreset[] => {
  const capped = presets.slice(0, MAX_SAVED_PRESETS).map((pr) => ({ ...pr, patterns: sanitizePatternListForStorage(pr.patterns) }))
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(capped)) } catch { /* ignore */ } }
  return capped
}

export const syncPresetsToAppSettings = async (presets: SavedVanityPreset[]): Promise<boolean> => {
  try {
    const res = await fetch('/api/settings', {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'global', vanityPresets: saveVanityPresets(presets) }),
    })
    return res.ok
  } catch { return false }
}

export const loadVanityHistory = (): VanityRunHistoryEntry[] => {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) || '[]') as VanityRunHistoryEntry[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ENTRIES) : []
  } catch { return [] }
}

export const saveVanityHistory = (entries: VanityRunHistoryEntry[]): VanityRunHistoryEntry[] => {
  const capped = entries.slice(0, MAX_HISTORY_ENTRIES).map((e) => ({ ...e, patterns: sanitizePatternListForStorage(e.patterns) }))
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(capped)) } catch { /* ignore */ } }
  return capped
}
