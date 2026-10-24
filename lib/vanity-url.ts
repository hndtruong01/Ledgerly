// lib/vanity-url.ts — Query parameter parser and URL serializer for Vanity form (patterns & settings only, never keys/addresses)
import { getDefaultWorkerCount } from '@/lib/vanity'
import { MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityStopMode } from '@/lib/vanity-rules'
import type { SavedVanityPreset } from '@/lib/vanity-presets'

export const WARN_URL_LENGTH = 1500
const KNOWN_PARAMS = new Set(['p', 'w', 'stop', 'n', 't', 'max', 'preset'])
type UrlPatternMode = 'prefix' | 'suffix' | 'contains' | 'both'
const ALLOWED_URL_MODES = new Set<UrlPatternMode>(['prefix', 'suffix', 'contains', 'both'])

export const VANITY_URL_DEFAULTS = {
  stopMode: 'matches' as VanityStopMode,
  targetMatches: 5,
  maxRunMinutes: 10,
  maxAttemptsCap: 50_000_000,
}

export interface VanityShareableState {
  patterns: VanityPatternInput[]
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  maxRunMinutes: number
  maxAttemptsCap: number
  presetName?: string
  defaultWorkerCount?: number
}

export interface VanityUrlParseResult {
  hasAnyParam: boolean
  patterns?: VanityPatternInput[]
  workerCount?: number
  stopMode?: VanityStopMode
  targetMatches?: number
  maxRunMinutes?: number
  maxAttemptsCap?: number
  presetName?: string
  applied: string[]
  ignored: string[]
}

const cleanHex = (raw: string): string => {
  const trimmed = raw.trim()
  return trimmed.startsWith('0x') || trimmed.startsWith('0X') ? trimmed.slice(2) : trimmed
}

const isValidHexToken = (hex: string): boolean =>
  hex.length > 0 && hex.length <= MAX_VANITY_HEX_LENGTH && /^[0-9a-fA-F]+$/.test(hex)

export const parseVanitySearchParams = (
  searchParams: { get: (k: string) => string | null; entries: () => IterableIterator<[string, string]> },
  savedPresets: SavedVanityPreset[] = []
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
      result.targetMatches = Math.min(50, Math.max(1, Math.floor(found.targetMatches || VANITY_URL_DEFAULTS.targetMatches)))
      result.maxRunMinutes = Math.min(1440, Math.max(1, Math.floor(found.maxRunMinutes || VANITY_URL_DEFAULTS.maxRunMinutes)))
      result.maxAttemptsCap = Math.min(1_000_000_000, Math.max(10_000, Math.floor(found.maxAttemptsCap || VANITY_URL_DEFAULTS.maxAttemptsCap)))
      result.presetName = found.name
      applied.push(`preset="${found.name}"`)
    } else {
      ignored.push(`preset="${cleanName || '(empty)'}" (not found)`)
    }
  }

  // 2. Patterns: p=mode:hex[!],both:PREFIX~SUFFIX[!] (modes prefix, suffix, contains, both; max 10)
  const rawP = searchParams.get('p')
  if (rawP !== null) {
    const tokens = rawP.split(',').map((t) => t.trim()).filter(Boolean)
    if (tokens.length === 0) ignored.push('p=(empty)')
    else {
      const validPatterns: VanityPatternInput[] = []
      tokens.forEach((tok, idx) => {
        const colonIdx = tok.indexOf(':')
        if (colonIdx <= 0) { ignored.push(`p[${idx + 1}]="${tok}" (missing mode:hex)`); return }
        const modeRaw = tok.slice(0, colonIdx).trim().toLowerCase() as UrlPatternMode
        if (!ALLOWED_URL_MODES.has(modeRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (unsupported mode)`); return }
        if (validPatterns.length >= MAX_VANITY_PATTERNS) { ignored.push(`p[${idx + 1}]="${tok}" (exceeds max ${MAX_VANITY_PATTERNS})`); return }

        const rawBody = tok.slice(colonIdx + 1).trim()
        const isCase = rawBody.endsWith('!')
        const core = isCase ? rawBody.slice(0, -1).trim() : rawBody

        if (modeRaw === 'both') {
          const parts = core.split('~')
          if (parts.length !== 2) { ignored.push(`p[${idx + 1}]="${tok}" (expected both:PREFIX~SUFFIX)`); return }
          const preRaw = cleanHex(parts[0])
          const sufRaw = cleanHex(parts[1])
          if (!isValidHexToken(preRaw) || !isValidHexToken(sufRaw)) {
            ignored.push(`p[${idx + 1}]="${tok}" (invalid prefix/suffix hex)`)
            return
          }
          validPatterns.push({
            id: `url-pat-${validPatterns.length}`,
            mode: 'both',
            prefix: isCase ? preRaw : preRaw.toLowerCase(),
            suffix: isCase ? sufRaw : sufRaw.toLowerCase(),
            caseSensitive: isCase,
          })
          return
        }

        const hexRaw = cleanHex(core)
        if (!isValidHexToken(hexRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (invalid hex)`); return }
        const normalizedHex = isCase ? hexRaw : hexRaw.toLowerCase()
        validPatterns.push({
          id: `url-pat-${validPatterns.length}`,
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
  }

  // 3. Workers (w=1..8), Stop mode (stop=matches|time|manual), Target matches (n=1..50), Max minutes (t=1..1440), Max attempts (max)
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

  for (const pat of state.patterns.slice(0, MAX_VANITY_PATTERNS)) {
    const mode = pat.mode ?? 'prefix'
    const isCase = Boolean(pat.caseSensitive)
    const bang = isCase ? '!' : ''
    const pRaw = cleanHex(pat.prefix)
    const sRaw = cleanHex(pat.suffix)
    const p = isCase ? pRaw : pRaw.toLowerCase()
    const s = isCase ? sRaw : sRaw.toLowerCase()
    if (mode === 'prefix' && p) serializedPatterns.push(`prefix:${p}${bang}`)
    else if (mode === 'suffix' && (s || p)) serializedPatterns.push(`suffix:${s || p}${bang}`)
    else if (mode === 'contains' && (p || s)) serializedPatterns.push(`contains:${p || s}${bang}`)
    else if (mode === 'both' && p && s) serializedPatterns.push(`both:${p}~${s}${bang}`)
  }

  if (serializedPatterns.length > 0) params.set('p', serializedPatterns.join(','))

  const defaultW = state.defaultWorkerCount ?? getDefaultWorkerCount()
  const w = Math.min(8, Math.max(1, Math.floor(state.workerCount)))
  if (w !== defaultW) params.set('w', String(w))

  if (state.stopMode !== VANITY_URL_DEFAULTS.stopMode) {
    params.set('stop', state.stopMode === 'duration' ? 'time' : state.stopMode)
  }

  const n = Math.min(50, Math.max(1, Math.floor(state.targetMatches)))
  if (n !== VANITY_URL_DEFAULTS.targetMatches) params.set('n', String(n))

  const t = Math.min(1440, Math.max(1, Math.floor(state.maxRunMinutes)))
  if (t !== VANITY_URL_DEFAULTS.maxRunMinutes) params.set('t', String(t))

  const max = Math.min(1_000_000_000, Math.max(10_000, Math.floor(state.maxAttemptsCap)))
  if (max !== VANITY_URL_DEFAULTS.maxAttemptsCap) params.set('max', String(max))

  if (state.presetName?.trim()) params.set('preset', state.presetName.trim())

  return params.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',').replace(/%7E/gi, '~').replace(/%21/gi, '!')
}

export const buildVanityShareUrl = (baseUrl: string, state: VanityShareableState): string => {
  const hashIdx = baseUrl.indexOf('#')
  const baseWithoutHash = hashIdx >= 0 ? baseUrl.slice(0, hashIdx) : baseUrl
  const hash = hashIdx >= 0 ? baseUrl.slice(hashIdx) : ''
  const query = buildVanityShareQuery(state)
  return `${baseWithoutHash}${query ? `?${query}` : ''}${hash}`
}

