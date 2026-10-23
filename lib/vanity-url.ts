// lib/vanity-url.ts — Query parameter parser and URL builder for Vanity form (patterns & settings only, never keys/addresses)
import { MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityStopMode } from '@/lib/vanity-rules'
import type { HexPlacementMode, SavedVanityPreset } from '@/lib/vanity-presets'

export const WARN_URL_LENGTH = 1500
const KNOWN_PARAMS = new Set(['p', 'case', 'w', 'stop', 'n', 't', 'max', 'preset'])
const ALLOWED_URL_MODES = new Set<HexPlacementMode>(['prefix', 'suffix', 'contains'])

export interface VanityShareableState {
  patterns: VanityPatternInput[]
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  maxRunMinutes: number
  maxAttemptsCap: number
  presetName?: string
}

export interface VanityUrlParseResult {
  hasAnyParam: boolean
  patterns?: VanityPatternInput[]
  workerCount?: number
  stopMode?: VanityStopMode
  targetMatches?: number
  maxRunMinutes?: number
  maxAttemptsCap?: number
  applied: string[]
  ignored: string[]
}

const cleanHex = (raw: string): string => {
  const trimmed = raw.trim()
  return trimmed.startsWith('0x') || trimmed.startsWith('0X') ? trimmed.slice(2) : trimmed
}

export const parseVanitySearchParams = (
  searchParams: { get: (k: string) => string | null; entries: () => IterableIterator<[string, string]> },
  savedPresets: SavedVanityPreset[]
): VanityUrlParseResult => {
  const entries = Array.from(searchParams.entries())
  if (entries.length === 0) return { hasAnyParam: false, applied: [], ignored: [] }

  const applied: string[] = []
  const ignored: string[] = []
  for (const [key, val] of entries) {
    if (!KNOWN_PARAMS.has(key)) ignored.push(`${key}=${val} (unknown param)`)
  }

  const result: VanityUrlParseResult = { hasAnyParam: true, applied, ignored }

  // 1. Preset lookup (applied first so explicit params can override)
  const rawPreset = searchParams.get('preset')
  if (rawPreset !== null) {
    const cleanName = rawPreset.trim()
    const found = savedPresets.find((pr) => pr.name.toLowerCase() === cleanName.toLowerCase())
    if (found) {
      result.patterns = found.patterns.map((p, i) => ({ ...p, id: `url-pr-${i}` }))
      result.workerCount = Math.min(8, Math.max(1, Math.floor(found.workerCount || 1)))
      result.stopMode = found.stopMode
      result.targetMatches = Math.min(50, Math.max(1, Math.floor(found.targetMatches || 5)))
      result.maxRunMinutes = Math.min(1440, Math.max(1, Math.floor(found.maxRunMinutes || 10)))
      result.maxAttemptsCap = Math.min(1_000_000_000, Math.max(10_000, Math.floor(found.maxAttemptsCap || 50_000_000)))
      applied.push(`preset="${found.name}"`)
    } else {
      ignored.push(`preset="${cleanName || '(empty)'}" (not found)`)
    }
  }

  // 2. Case sensitivity flag (case=1 for EIP-55)
  const rawCase = searchParams.get('case')
  let caseFlag: boolean | undefined
  if (rawCase !== null) {
    if (rawCase === '1' || rawCase.toLowerCase() === 'true') { caseFlag = true; applied.push('case=1 (EIP-55)') }
    else if (rawCase === '0' || rawCase.toLowerCase() === 'false') { caseFlag = false; applied.push('case=0 (case-insensitive)') }
    else ignored.push(`case=${rawCase} (invalid)`)
  }

  // 3. Patterns: p=mode:hex,mode:hex (modes prefix, suffix, contains; max 10)
  const rawP = searchParams.get('p')
  if (rawP !== null) {
    const tokens = rawP.split(',').map((t) => t.trim()).filter(Boolean)
    if (tokens.length === 0) ignored.push('p=(empty)')
    else {
      const validPatterns: VanityPatternInput[] = []
      tokens.forEach((tok, idx) => {
        const colonIdx = tok.indexOf(':')
        if (colonIdx <= 0) { ignored.push(`p[${idx + 1}]="${tok}" (missing mode:hex)`); return }
        const modeRaw = tok.slice(0, colonIdx).trim().toLowerCase() as HexPlacementMode
        const hexRaw = cleanHex(tok.slice(colonIdx + 1))
        if (!ALLOWED_URL_MODES.has(modeRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (unsupported mode)`); return }
        if (!hexRaw || !/^[0-9a-fA-F]+$/.test(hexRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (non-hex)`); return }
        if (hexRaw.length > MAX_VANITY_HEX_LENGTH) { ignored.push(`p[${idx + 1}]="${tok}" (>12 hex chars)`); return }
        if (validPatterns.length >= MAX_VANITY_PATTERNS) { ignored.push(`p[${idx + 1}]="${tok}" (exceeds max ${MAX_VANITY_PATTERNS})`); return }
        const isCase = caseFlag ?? false
        const normalizedHex = isCase ? hexRaw : hexRaw.toLowerCase()
        validPatterns.push({
          id: `url-pat-${validPatterns.length}-${Date.now()}`,
          mode: modeRaw,
          prefix: modeRaw === 'suffix' ? '' : normalizedHex,
          suffix: modeRaw === 'suffix' ? normalizedHex : '',
          caseSensitive: isCase,
        })
      })
      if (validPatterns.length > 0) {
        result.patterns = validPatterns
        applied.push(`p (${validPatterns.length} pattern${validPatterns.length === 1 ? '' : 's'})`)
      }
    }
  } else if (caseFlag !== undefined && result.patterns) {
    result.patterns = result.patterns.map((p) => ({ ...p, caseSensitive: caseFlag }))
  }

  // 4. Workers (w=1..8), Stop mode (stop=matches|time|manual), Target matches (n=1..50), Max minutes (t=1..1440), Max attempts (max)
  const rawW = searchParams.get('w')
  if (rawW !== null) {
    const num = Number(rawW)
    if (!Number.isFinite(num) || rawW.trim() === '') ignored.push(`w=${rawW}`)
    else { const c = Math.min(8, Math.max(1, Math.floor(num))); result.workerCount = c; applied.push(`w=${c}${c !== num ? ` (clamped from ${rawW})` : ''}`) }
  }

  const rawStop = searchParams.get('stop')
  if (rawStop !== null) {
    const s = rawStop.trim().toLowerCase()
    if (s === 'matches') { result.stopMode = 'matches'; applied.push('stop=matches') }
    else if (s === 'time' || s === 'duration') { result.stopMode = 'duration'; applied.push('stop=time') }
    else if (s === 'manual') { result.stopMode = 'manual'; applied.push('stop=manual') }
    else ignored.push(`stop=${rawStop}`)
  }

  const rawN = searchParams.get('n')
  if (rawN !== null) {
    const num = Number(rawN)
    if (!Number.isFinite(num) || rawN.trim() === '') ignored.push(`n=${rawN}`)
    else { const c = Math.min(50, Math.max(1, Math.floor(num))); result.targetMatches = c; applied.push(`n=${c}${c !== num ? ` (clamped from ${rawN})` : ''}`) }
  }

  const rawT = searchParams.get('t')
  if (rawT !== null) {
    const num = Number(rawT)
    if (!Number.isFinite(num) || rawT.trim() === '') ignored.push(`t=${rawT}`)
    else { const c = Math.min(1440, Math.max(1, Math.floor(num))); result.maxRunMinutes = c; applied.push(`t=${c}m${c !== num ? ` (clamped from ${rawT})` : ''}`) }
  }

  const rawMax = searchParams.get('max')
  if (rawMax !== null) {
    const num = Number(rawMax)
    if (!Number.isFinite(num) || num <= 0 || rawMax.trim() === '') ignored.push(`max=${rawMax}`)
    else { const c = Math.min(1_000_000_000, Math.max(10_000, Math.floor(num))); result.maxAttemptsCap = c; applied.push(`max=${c.toLocaleString()}${c !== num ? ' (clamped)' : ''}`) }
  }

  return result
}

export const buildVanityShareQuery = (state: VanityShareableState): string => {
  const params = new URLSearchParams()
  const serializedPatterns: string[] = []
  let anyCaseSensitive = false

  for (const pat of state.patterns.slice(0, MAX_VANITY_PATTERNS)) {
    const mode = pat.mode ?? 'prefix'
    if (pat.caseSensitive) anyCaseSensitive = true
    const p = cleanHex(pat.prefix)
    const s = cleanHex(pat.suffix)
    if (mode === 'prefix' && p) serializedPatterns.push(`prefix:${p}`)
    else if (mode === 'suffix' && (s || p)) serializedPatterns.push(`suffix:${s || p}`)
    else if (mode === 'contains' && (p || s)) serializedPatterns.push(`contains:${p || s}`)
    else if (mode === 'both' && p && s) {
      serializedPatterns.push(`prefix:${p}`)
      if (serializedPatterns.length < MAX_VANITY_PATTERNS) serializedPatterns.push(`suffix:${s}`)
    }
  }

  if (serializedPatterns.length > 0) params.set('p', serializedPatterns.join(','))
  if (anyCaseSensitive) params.set('case', '1')
  params.set('w', String(Math.min(8, Math.max(1, Math.floor(state.workerCount)))))
  params.set('stop', state.stopMode === 'duration' ? 'time' : state.stopMode)
  params.set('n', String(Math.min(50, Math.max(1, Math.floor(state.targetMatches)))))
  params.set('t', String(Math.min(1440, Math.max(1, Math.floor(state.maxRunMinutes)))))
  params.set('max', String(Math.min(1_000_000_000, Math.max(10_000, Math.floor(state.maxAttemptsCap)))))
  if (state.presetName?.trim()) params.set('preset', state.presetName.trim())

  return params.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',')
}

export const buildVanityShareUrl = (baseUrl: string, state: VanityShareableState): string => {
  const query = buildVanityShareQuery(state)
  return query ? `${baseUrl}?${query}` : baseUrl
}
