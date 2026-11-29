// lib/vanity-url.ts — Query parameter parser and URL serializer for Vanity form (patterns & settings only, never keys/addresses)
import { getDefaultWorkerCount, parseCharCountSpec, serializeCharCountSpec, type VanityCharCountComparator } from '@/lib/vanity'
import { MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityStopMode } from '@/lib/vanity-rules'
import type { SavedVanityPreset } from '@/lib/vanity-presets'

export const WARN_URL_LENGTH = 1500
const KNOWN_PARAMS = new Set(['p', 'w', 'stop', 'n', 't', 'max', 'preset', 'autostart', 'delay', 'save', 'gen', 'scan', 'wc'])
const VALID_MODES = new Set(['prefix', 'suffix', 'contains', 'both', 'repeat-start', 'repeat-anywhere', 'mirror', 'same-ends', 'char-count'])

export const VANITY_URL_DEFAULTS = {
  stopMode: 'matches' as VanityStopMode, targetMatches: 5, maxRunMinutes: 10, maxAttemptsCap: 50_000_000,
}

export interface VanityShareableState {
  patterns: VanityPatternInput[]; workerCount: number; stopMode: VanityStopMode
  targetMatches: number; maxRunMinutes: number; maxAttemptsCap: number
  generationMode?: 'raw-key' | 'seed-12'; seedScanMode?: 'main' | 'fast' | 'wide'; seedWordCount?: 12 | 24
  presetName?: string; defaultWorkerCount?: number
}

export interface VanityUrlParseResult {
  hasAnyParam: boolean; patterns?: VanityPatternInput[]; workerCount?: number; stopMode?: VanityStopMode
  targetMatches?: number; maxRunMinutes?: number; maxAttemptsCap?: number
  generationMode?: 'raw-key' | 'seed-12'; seedScanMode?: 'main' | 'fast' | 'wide'; seedWordCount?: 12 | 24
  presetName?: string; applied: string[]; ignored: string[]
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
    if (!KNOWN_PARAMS.has(key)) ignored.push(`${key}=${val}`)
  }

  const result: VanityUrlParseResult = { hasAnyParam: true, applied, ignored }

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
      if (found.generationMode) result.generationMode = found.generationMode
      if (found.seedScanMode) result.seedScanMode = found.seedScanMode
      if (found.seedWordCount) result.seedWordCount = found.seedWordCount
      result.presetName = found.name
      applied.push(`preset="${found.name}"`)
    } else ignored.push(`preset="${cleanName || '(empty)'}" (not found)`)
  }

  const rawP = searchParams.get('p')
  if (rawP !== null) {
    const tokens = rawP.split(/[|,]/).map((t) => t.trim()).filter(Boolean)
    if (tokens.length === 0) ignored.push('p=(empty)')
    else {
      const validPatterns: VanityPatternInput[] = []
      tokens.forEach((tok, idx) => {
        const parts = tok.split(':')
        if (parts.length < 2) { ignored.push(`p[${idx + 1}]="${tok}" (missing mode:hex)`); return }
        const modeRaw = parts[0].trim().toLowerCase() as VanityPatternInput['mode']
        if (!modeRaw || !VALID_MODES.has(modeRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (unsupported mode)`); return }
        if (validPatterns.length >= MAX_VANITY_PATTERNS) { ignored.push(`p[${idx + 1}]="${tok}" (exceeds max ${MAX_VANITY_PATTERNS})`); return }

        let core = parts[1].trim(), isCase = false, freeChars = false, length: number | undefined, label: string | undefined, cmp: VanityCharCountComparator = 'at-least'
        if (core.endsWith('!')) { isCase = true; core = core.slice(0, -1).trim() }
        for (let j = 2; j < parts.length; j += 1) {
          const flag = parts[j].trim()
          if (flag === 'cs' || flag === 'cs!') isCase = true
          else if (flag === 'free') freeChars = true
          else if (flag === 'exact') cmp = 'exact'
          else if (flag.startsWith('len=')) { const n = Number(flag.slice(4)); if (Number.isFinite(n)) length = Math.max(1, Math.min(8, Math.floor(n))) }
          else if (flag.startsWith('lbl=')) { const rawLbl = flag.slice(4); try { label = decodeURIComponent(rawLbl).trim().slice(0, 30) } catch { label = rawLbl.trim().slice(0, 30) } }
        }

        if (modeRaw === 'char-count') {
          const targets = parseCharCountSpec(core.replace(/~/g, ':'), undefined, isCase)
          if (targets.length === 0) { ignored.push(`p[${idx + 1}]="${tok}" (invalid char-count spec)`); return }
          validPatterns.push({ id: `url-pat-${validPatterns.length}`, mode: 'char-count', prefix: serializeCharCountSpec(targets), suffix: '', charCounts: targets, charCountComparator: cmp, caseSensitive: isCase, ...(label ? { label } : {}) })
          return
        }
        if (modeRaw === 'both') {
          const bParts = core.includes('..') ? core.split('..') : core.split('~')
          if (bParts.length !== 2) { ignored.push(`p[${idx + 1}]="${tok}" (expected both:PREFIX~SUFFIX)`); return }
          const preRaw = cleanHex(bParts[0]), sufRaw = cleanHex(bParts[1])
          if (!isValidHexToken(preRaw) || !isValidHexToken(sufRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (invalid prefix/suffix hex)`); return }
          validPatterns.push({ id: `url-pat-${validPatterns.length}`, mode: 'both', prefix: isCase ? preRaw : preRaw.toLowerCase(), suffix: isCase ? sufRaw : sufRaw.toLowerCase(), caseSensitive: isCase, ...(label ? { label } : {}) })
          return
        }
        if (modeRaw === 'repeat-start' || modeRaw === 'repeat-anywhere' || modeRaw === 'mirror' || modeRaw === 'same-ends') {
          const isFree = freeChars || core === '*' || core === ''
          const hexRaw = isFree ? '' : cleanHex(core)
          if (!isFree && !isValidHexToken(hexRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (invalid hex)`); return }
          validPatterns.push({ id: `url-pat-${validPatterns.length}`, mode: modeRaw, prefix: isFree ? '' : (isCase ? hexRaw : hexRaw.toLowerCase()), suffix: '', ...(length !== undefined ? { length } : {}), ...(isFree ? { freeChars: true } : {}), caseSensitive: isCase, ...(label ? { label } : {}) })
          return
        }
        const hexRaw = cleanHex(core)
        if (!isValidHexToken(hexRaw)) { ignored.push(`p[${idx + 1}]="${tok}" (invalid hex)`); return }
        const normalizedHex = isCase ? hexRaw : hexRaw.toLowerCase()
        validPatterns.push({ id: `url-pat-${validPatterns.length}`, mode: modeRaw, prefix: modeRaw === 'suffix' ? '' : normalizedHex, suffix: modeRaw === 'suffix' ? normalizedHex : '', caseSensitive: isCase, ...(label ? { label } : {}) })
      })
      if (validPatterns.length > 0) {
        result.patterns = validPatterns
        applied.push(`p (${validPatterns.length} pattern${validPatterns.length === 1 ? '' : 's'})`)
      }
    }
  }

  const rawW = searchParams.get('w'), rawStop = searchParams.get('stop'), rawN = searchParams.get('n'), rawT = searchParams.get('t'), rawMax = searchParams.get('max')
  if (rawW !== null) {
    const num = Number(rawW)
    if (!Number.isFinite(num) || rawW.trim() === '') ignored.push(`w=${rawW}`)
    else { const c = Math.min(8, Math.max(1, Math.floor(num))); result.workerCount = c; applied.push(`w=${c}`) }
  }
  if (rawStop !== null) {
    const s = rawStop.trim().toLowerCase()
    if (s === 'matches' || s === 'manual') { result.stopMode = s === 'matches' ? 'matches' : 'manual'; applied.push(`stop=${s}`) }
    else if (s === 'time' || s === 'duration') { result.stopMode = 'duration'; applied.push('stop=time') }
    else ignored.push(`stop=${rawStop}`)
  }
  if (rawN !== null) {
    const num = Number(rawN)
    if (!Number.isFinite(num) || rawN.trim() === '') ignored.push(`n=${rawN}`)
    else { const c = Math.min(50, Math.max(1, Math.floor(num))); result.targetMatches = c; applied.push(`n=${c}`) }
  }
  if (rawT !== null) {
    const num = Number(rawT)
    if (!Number.isFinite(num) || rawT.trim() === '') ignored.push(`t=${rawT}`)
    else { const c = Math.min(1440, Math.max(1, Math.floor(num))); result.maxRunMinutes = c; applied.push(`t=${c}m`) }
  }
  if (rawMax !== null) {
    const num = Number(rawMax)
    if (!Number.isFinite(num) || num <= 0 || rawMax.trim() === '') ignored.push(`max=${rawMax}`)
    else { const c = Math.min(1_000_000_000, Math.max(10_000, Math.floor(num))); result.maxAttemptsCap = c; applied.push(`max=${c.toLocaleString()}`) }
  }
  const rawGen = searchParams.get('gen')?.trim() ?? null, rawScan = searchParams.get('scan')?.trim() ?? null, rawWc = searchParams.get('wc')?.trim() ?? null
  if (rawGen !== null) { if (rawGen === 'raw-key' || rawGen === 'seed-12') { result.generationMode = rawGen; applied.push(`gen=${rawGen}`) } else ignored.push(`gen=${rawGen}`) }
  if (rawScan !== null) { if (rawScan === 'main' || rawScan === 'fast' || rawScan === 'wide') { result.seedScanMode = rawScan; applied.push(`scan=${rawScan}`) } else ignored.push(`scan=${rawScan}`) }
  if (rawWc !== null) { if (rawWc === '12' || rawWc === '24') { result.seedWordCount = rawWc === '24' ? 24 : 12; applied.push(`wc=${result.seedWordCount}`) } else ignored.push(`wc=${rawWc}`) }
  return result
}

export const buildVanityShareQuery = (state: VanityShareableState): string => {
  const params = new URLSearchParams()
  const serializedPatterns: string[] = []
  for (const pat of state.patterns.slice(0, MAX_VANITY_PATTERNS)) {
    const mode = pat.mode ?? 'prefix', isCase = Boolean(pat.caseSensitive), bang = isCase ? '!' : ''
    const lbl = pat.label?.trim() ? `:lbl=${encodeURIComponent(pat.label.trim().slice(0, 30)).replace(/!/g, '%21').replace(/~/g, '%7E')}` : ''
    if (mode === 'char-count') {
      const targets = parseCharCountSpec(pat.prefix, pat.charCounts, isCase)
      if (targets.length > 0) {
        const spec = targets.map((t) => `${t.char}~${t.count}`).join('+')
        const exactPart = pat.charCountComparator === 'exact' ? ':exact' : ''
        serializedPatterns.push(`char-count:${spec}${bang}${exactPart}${lbl}`)
      }
      continue
    }
    const pRaw = cleanHex(pat.prefix), sRaw = cleanHex(pat.suffix)
    const p = isCase ? pRaw : pRaw.toLowerCase(), s = isCase ? sRaw : sRaw.toLowerCase()
    if (mode === 'prefix' && p) serializedPatterns.push(`prefix:${p}${bang}${lbl}`)
    else if (mode === 'suffix' && (s || p)) serializedPatterns.push(`suffix:${s || p}${bang}${lbl}`)
    else if (mode === 'contains' && (p || s)) serializedPatterns.push(`contains:${p || s}${bang}${lbl}`)
    else if (mode === 'both' && p && s) serializedPatterns.push(`both:${p}~${s}${bang}${lbl}`)
    else if (mode === 'repeat-start' || mode === 'repeat-anywhere' || mode === 'mirror' || mode === 'same-ends') {
      const lenPart = pat.length !== undefined ? `:len=${Math.max(1, Math.min(8, Math.floor(pat.length)))}` : ''
      const freePart = pat.freeChars || !p ? ':free' : ''
      serializedPatterns.push(`${mode}:${pat.freeChars || !p ? '*' : p}${bang}${lenPart}${freePart}${lbl}`)
    }
  }
  if (serializedPatterns.length > 0) params.set('p', serializedPatterns.join(','))
  const defaultW = state.defaultWorkerCount ?? getDefaultWorkerCount(), w = Math.min(8, Math.max(1, Math.floor(state.workerCount)))
  if (w !== defaultW) params.set('w', String(w))
  if (state.stopMode !== VANITY_URL_DEFAULTS.stopMode) params.set('stop', state.stopMode === 'duration' ? 'time' : state.stopMode)
  const n = Math.min(50, Math.max(1, Math.floor(state.targetMatches)))
  if (n !== VANITY_URL_DEFAULTS.targetMatches) params.set('n', String(n))
  const t = Math.min(1440, Math.max(1, Math.floor(state.maxRunMinutes)))
  if (t !== VANITY_URL_DEFAULTS.maxRunMinutes) params.set('t', String(t))
  const max = Math.min(1_000_000_000, Math.max(10_000, Math.floor(state.maxAttemptsCap)))
  if (max !== VANITY_URL_DEFAULTS.maxAttemptsCap) params.set('max', String(max))
  if (state.generationMode && state.generationMode !== 'raw-key') params.set('gen', state.generationMode)
  if (state.seedScanMode && state.seedScanMode !== 'main') params.set('scan', state.seedScanMode)
  if (state.seedWordCount === 24) params.set('wc', '24')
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

