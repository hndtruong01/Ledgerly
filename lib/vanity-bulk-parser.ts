// lib/vanity-bulk-parser.ts — Pure multi-line pattern parser and lossless text exporter for Vanity bulk tools
import { parseCharCountSpec, serializeCharCountSpec, type VanityCharCountComparator } from '@/lib/vanity-char-count'
import { parseFixedPositionsSpec, serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
import { parseMultiSubstrings, resolveMultiAndParts, serializeMultiSubstrings } from '@/lib/vanity-multi-and'
import { getPatternRowError, isPatternRowEmpty } from '@/lib/vanity-pattern-row-validate'
import { MAX_VANITY_PATTERN_LABEL_LENGTH, type VanityPatternInput, type VanityPatternMode } from '@/lib/vanity-rules'

export interface ParsedPatternValidLine { lineNumber: number; raw: string; pattern: VanityPatternInput }
export interface ParsedPatternInvalidLine { lineNumber: number; raw: string; reason: string }
export interface BulkPatternParseResult {
  validEntries: ParsedPatternValidLine[]
  invalidLines: ParsedPatternInvalidLine[]
  totalNonEmptyLines: number
}

const MODE_ALIASES: Record<string, VanityPatternMode> = {
  prefix: 'prefix', suffix: 'suffix', both: 'both', contains: 'contains',
  'repeat-start': 'repeat-start', 'repeat-anywhere': 'repeat-anywhere',
  mirror: 'mirror', 'same-ends': 'same-ends',
  'fixed-positions': 'fixed-positions', fixed: 'fixed-positions',
  'multi-substring-and': 'multi-substring-and', multi: 'multi-substring-and', and: 'multi-substring-and',
  'char-count': 'char-count', 'palindrome-anywhere': 'palindrome-anywhere', palindrome: 'palindrome-anywhere',
}

const strip0x = (v: string): string => v.trim().replace(/^0x/i, '')

const extractLineModifiers = (rawLine: string): {
  core: string; label?: string; caseSensitive: boolean; disabled: boolean
} => {
  let work = rawLine.trim()
  let disabled = false
  let caseSensitive = false
  let label: string | undefined

  const disabledMatch = work.match(/\s+\[(disabled|off)\]\s*$/i)
  if (disabledMatch) {
    disabled = true
    work = work.slice(0, work.length - disabledMatch[0].length).trim()
  }

  const labelIdx = work.search(/(?:\s+#|\s+\|\s*)/)
  if (labelIdx >= 0) {
    const rawTag = work.slice(labelIdx).trim().replace(/^[#|]\s*/, '').slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH)
    if (rawTag) label = rawTag
    work = work.slice(0, labelIdx).trim()
  }

  if (/\s+\[cs\]$/i.test(work)) {
    caseSensitive = true
    work = work.replace(/\s+\[cs\]$/i, '').trim()
  } else if (/:cs$/i.test(work)) {
    caseSensitive = true
    work = work.slice(0, -3).trim()
  }
  return { core: work, label, caseSensitive, disabled }
}

const buildPatternFromMode = (
  mode: VanityPatternMode,
  spec: string,
  rowIndex: number,
  caseSensitive: boolean,
): { ok: true; pattern: VanityPatternInput } | { ok: false; reason: string } => {
  const id = `bulk-${rowIndex}`
  if (mode === 'prefix' || mode === 'contains') {
    const clean = strip0x(spec)
    if (!clean) return { ok: false, reason: `Missing hex value for ${mode}.` }
    return { ok: true, pattern: { id, mode, prefix: caseSensitive ? clean : clean.toLowerCase(), suffix: '', caseSensitive } }
  }
  if (mode === 'suffix') {
    const clean = strip0x(spec)
    if (!clean) return { ok: false, reason: 'Missing hex value for suffix.' }
    return { ok: true, pattern: { id, mode, prefix: '', suffix: caseSensitive ? clean : clean.toLowerCase(), caseSensitive } }
  }
  if (mode === 'both') {
    const parts = spec.includes('..') ? spec.split('..') : spec.includes('+') ? spec.split('+') : spec.split(',')
    if (parts.length !== 2) return { ok: false, reason: '"both" mode requires prefix..suffix.' }
    const p = strip0x(parts[0]), s = strip0x(parts[1])
    if (!p || !s) return { ok: false, reason: '"both" mode requires non-empty prefix and suffix.' }
    return { ok: true, pattern: { id, mode, prefix: caseSensitive ? p : p.toLowerCase(), suffix: caseSensitive ? s : s.toLowerCase(), caseSensitive } }
  }
  if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
    const m = spec.trim().match(/^(any|[0-9a-fA-F])?\s*[x*×]\s*(\d+)$/i) ?? spec.trim().match(/^(\d+)$/)
    if (!m) return { ok: false, reason: `Invalid repeat syntax "${spec}". Use e.g. 0x4 or anyx5.` }
    const isLenOnly = m.length === 2
    const charToken = isLenOnly ? 'any' : (m[1] || 'any').toLowerCase()
    const lenNum = Number.parseInt(isLenOnly ? m[1] : m[2], 10)
    if (!Number.isInteger(lenNum) || lenNum < 3 || lenNum > 8) return { ok: false, reason: 'Repeat length must be 3 to 8.' }
    const freeChars = charToken === 'any'
    return { ok: true, pattern: { id, mode, prefix: freeChars ? '' : charToken, suffix: '', length: lenNum, freeChars, caseSensitive } }
  }
  if (mode === 'mirror' || mode === 'same-ends') {
    const freeMatch = spec.trim().match(/^free\((\d+)\)$/i)
    if (freeMatch) {
      const lenNum = Number.parseInt(freeMatch[1], 10)
      if (!Number.isInteger(lenNum) || lenNum < 1 || lenNum > 8) return { ok: false, reason: `${mode} free length must be 1 to 8.` }
      return { ok: true, pattern: { id, mode, prefix: '', suffix: '', length: lenNum, freeChars: true, caseSensitive } }
    }
    const clean = strip0x(spec)
    if (!clean) return { ok: false, reason: `Missing fixed prefix for ${mode}.` }
    return { ok: true, pattern: { id, mode, prefix: caseSensitive ? clean : clean.toLowerCase(), suffix: '', length: clean.length, freeChars: false, caseSensitive } }
  }
  if (mode === 'fixed-positions') {
    const posMap = parseFixedPositionsSpec(spec)
    return { ok: true, pattern: { id, mode, prefix: serializeFixedPositionsSpec(posMap), suffix: '', fixedPositions: posMap, caseSensitive } }
  }
  if (mode === 'multi-substring-and') {
    const segs = spec.includes('..') ? spec.split('..') : null
    if (segs && segs.length >= 2 && segs.length <= 3) {
      const pre = strip0x(segs[0]), subs = parseMultiSubstrings(segs[1]), suf = segs.length === 3 ? strip0x(segs[2]) : ''
      return { ok: true, pattern: { id, mode, prefix: caseSensitive ? pre : pre.toLowerCase(), suffix: caseSensitive ? suf : suf.toLowerCase(), substrings: subs, caseSensitive } }
    }
    const subs = parseMultiSubstrings(spec)
    return { ok: true, pattern: { id, mode, prefix: '', suffix: '', substrings: subs, caseSensitive } }
  }
  if (mode === 'char-count') {
    const exactMatch = spec.trim().match(/^exact:(.*)$/i)
    const cmp: VanityCharCountComparator = exactMatch ? 'exact' : 'at-least'
    const targets = parseCharCountSpec(exactMatch ? exactMatch[1] : spec, undefined, caseSensitive)
    return { ok: true, pattern: { id, mode, prefix: serializeCharCountSpec(targets), suffix: '', charCounts: targets, charCountComparator: cmp, caseSensitive } }
  }
  const palRaw = spec.trim()
  const isMin = palRaw.startsWith('>=') || palRaw.toLowerCase().startsWith('min:')
  const palMode = isMin ? 'min' : 'exact'
  const numText = palRaw.replace(/^(?:>=|min:|exact:)/i, '').trim()
  if (!/^\d+$/.test(numText)) return { ok: false, reason: `Invalid palindrome length "${spec}".` }
  const oddLen = Number.parseInt(numText, 10)
  return { ok: true, pattern: { id, mode, prefix: String(oddLen), suffix: '', length: oddLen, palindromeLengthMode: palMode, freeChars: true, caseSensitive } }
}

export const parseBulkPatternLines = (text: string): BulkPatternParseResult => {
  const rawLines = text.split(/\r?\n/)
  const validEntries: ParsedPatternValidLine[] = []
  const invalidLines: ParsedPatternInvalidLine[] = []
  let totalNonEmptyLines = 0

  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i].trim()
    if (!raw || raw.startsWith('//') || raw.startsWith(';')) continue
    totalNonEmptyLines += 1
    const lineNumber = i + 1
    const mods = extractLineModifiers(raw)
    if (!mods.core) {
      invalidLines.push({ lineNumber, raw, reason: 'Missing pattern definition before label.' })
      continue
    }
    const colonIdx = mods.core.indexOf(':')
    let mode: VanityPatternMode = 'prefix'
    let spec = mods.core
    if (colonIdx >= 0) {
      const modeKey = mods.core.slice(0, colonIdx).trim().toLowerCase()
      const resolved = MODE_ALIASES[modeKey]
      if (!resolved) {
        invalidLines.push({ lineNumber, raw, reason: `Unknown mode "${modeKey}".` })
        continue
      }
      mode = resolved
      spec = mods.core.slice(colonIdx + 1).trim()
    }
    const built = buildPatternFromMode(mode, spec, validEntries.length, mods.caseSensitive)
    if (!built.ok) {
      invalidLines.push({ lineNumber, raw, reason: built.reason })
      continue
    }
    const pattern: VanityPatternInput = {
      ...built.pattern,
      ...(mods.label ? { label: mods.label, labelAuto: false } : {}),
      ...(mods.disabled ? { disabled: true } : {}),
    }
    if (isPatternRowEmpty(pattern)) {
      invalidLines.push({ lineNumber, raw, reason: 'Pattern line is empty or incomplete.' })
      continue
    }
    const err = getPatternRowError(pattern, lineNumber - 1)
    if (err) {
      invalidLines.push({ lineNumber, raw, reason: err })
      continue
    }
    validEntries.push({ lineNumber, raw, pattern })
  }
  return { validEntries, invalidLines, totalNonEmptyLines }
}

export const exportVanityPatternsToText = (patterns: readonly VanityPatternInput[]): string =>
  patterns.map((p) => {
    const mode: VanityPatternMode = p.mode ?? 'prefix'
    let rule = ''
    if (mode === 'prefix') rule = `prefix:${p.prefix}`
    else if (mode === 'suffix') rule = `suffix:${p.suffix || p.prefix}`
    else if (mode === 'both') rule = `both:${p.prefix}..${p.suffix}`
    else if (mode === 'contains') rule = `contains:${p.prefix || p.suffix}`
    else if (mode === 'repeat-start' || mode === 'repeat-anywhere') rule = `${mode}:${p.freeChars || !p.prefix ? 'any' : p.prefix[0]}x${p.length ?? 4}`
    else if (mode === 'mirror' || mode === 'same-ends') rule = `${mode}:${p.freeChars ? `free(${p.length ?? 4})` : p.prefix}`
    else if (mode === 'fixed-positions') rule = `fixed-positions:${serializeFixedPositionsSpec(p.fixedPositions ?? parseFixedPositionsSpec(p.prefix))}`
    else if (mode === 'multi-substring-and') {
      const parts = resolveMultiAndParts(p)
      const joined = serializeMultiSubstrings(parts.substrings)
      rule = parts.cleanPrefix || parts.cleanSuffix ? `multi-substring-and:${parts.cleanPrefix}..${joined}..${parts.cleanSuffix}` : `multi-substring-and:${joined}`
    }
    else if (mode === 'char-count') rule = `char-count:${p.charCountComparator === 'exact' ? 'exact:' : ''}${serializeCharCountSpec(p.charCounts ?? parseCharCountSpec(p.prefix, undefined, Boolean(p.caseSensitive)))}`
    else rule = `palindrome-anywhere:${p.palindromeLengthMode === 'min' ? 'min:' : 'exact:'}${p.length ?? 7}`

    const parts = [p.caseSensitive ? `${rule}:cs` : rule]
    if (p.label?.trim()) parts.push(`#${p.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH)}`)
    if (p.disabled) parts.push('[disabled]')
    return parts.join(' ')
  }).join('\n')
