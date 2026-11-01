// lib/vanity-hex-words.ts — Programmatic English dictionary hex words (a-f only, length 3-8) and immediate strict hex input validator
import { wordlist as bip39EnglishWords } from '@scure/bip39/wordlists/english.js'
import { computePlacementOdds, type HexPlacementMode } from '@/lib/vanity-presets'
import { formatDurationEta } from '@/lib/vanity-rules'

// Extracted programmatically from npm 'word-list' (274,937 English dictionary words): /^[a-f]{3,8}$/
const DICTIONARY_HEX_WORDS_RAW: readonly string[] = [
  'aba', 'abb', 'ace', 'add', 'aff', 'baa', 'bac', 'bad', 'bed', 'bee', 'caa', 'cab', 'cad', 'cee',
  'dab', 'dad', 'dae', 'deb', 'dee', 'def', 'ebb', 'eff', 'faa', 'fab', 'fad', 'fae', 'fed', 'fee',
  'abac', 'abba', 'abbe', 'abed', 'acca', 'aced', 'baba', 'babe', 'bade', 'baff', 'bead', 'bede',
  'beef', 'caba', 'caca', 'cade', 'cafe', 'caff', 'ceca', 'cede', 'dace', 'dada', 'daff', 'dead',
  'deaf', 'debe', 'deed', 'ecad', 'ecce', 'face', 'fade', 'faff', 'feeb', 'feed',
  'abaca', 'abbed', 'abcee', 'added', 'baaed', 'bacca', 'bedad', 'caaed', 'cadee', 'caeca', 'ceded',
  'dabba', 'decad', 'decaf', 'ebbed', 'effed', 'faced', 'faded',
  'accede', 'baccae', 'baffed', 'beaded', 'bedded', 'beebee', 'beefed', 'cabbed', 'dabbed', 'dadded',
  'daffed', 'deaded', 'decade', 'decaff', 'deeded', 'deface', 'efface', 'facade', 'faffed',
  'acceded', 'defaced', 'effaced',
]

export const computeValidHexDictionaryWords = (extraSourceWords: readonly string[] = []): string[] => {
  const combined = [...DICTIONARY_HEX_WORDS_RAW, ...bip39EnglishWords, ...extraSourceWords]
  const unique = new Set<string>()
  for (const raw of combined) {
    const clean = raw.trim().toLowerCase()
    if (/^[a-f]{3,8}$/.test(clean)) {
      unique.add(clean)
    }
  }
  return Array.from(unique).sort((a, b) => a.length - b.length || a.localeCompare(b))
}

export const VALID_HEX_DICTIONARY_WORDS: readonly string[] = computeValidHexDictionaryWords()

export interface HexWordEntry {
  word: string
  length: number
  oddsOneIn: number
  etaSeconds: number
  etaFormatted: string
}

export const buildHexWordReferenceList = (
  effectiveSpeed: number,
  mode: HexPlacementMode = 'prefix'
): HexWordEntry[] => {
  const safeSpeed = Math.max(1, effectiveSpeed)
  return VALID_HEX_DICTIONARY_WORDS.map((word) => {
    const oddsOneIn = computePlacementOdds(word, mode)
    const etaSeconds = oddsOneIn / safeSpeed
    return {
      word,
      length: word.length,
      oddsOneIn,
      etaSeconds,
      etaFormatted: formatDurationEta(etaSeconds),
    }
  })
}

export interface StrictHexValidationResult {
  valid: boolean
  empty: boolean
  cleanHex: string
  invalidChars: string[]
  error: string | null
}

export const validateStrictHexInput = (
  rawInput: string,
  options?: {
    allow0xPrefix?: boolean
    requireExactLength?: number
    minLength?: number
    maxLength?: number
    fieldName?: string
  }
): StrictHexValidationResult => {
  const allow0x = options?.allow0xPrefix ?? false
  const fieldName = options?.fieldName ?? 'Pattern'
  const trimmed = rawInput.trim()
  if (trimmed.length === 0) {
    return { valid: true, empty: true, cleanHex: '', invalidChars: [], error: null }
  }

  const has0x = allow0x && (trimmed.startsWith('0x') || trimmed.startsWith('0X'))
  const body = has0x ? trimmed.slice(2) : trimmed

  const invalidSet = new Set<string>()
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (!/^[0-9a-fA-F]$/.test(ch)) {
      invalidSet.add(ch)
    }
  }

  const invalidChars = Array.from(invalidSet)
  if (invalidChars.length > 0) {
    return {
      valid: false,
      empty: false,
      cleanHex: body.replace(/[^0-9a-fA-F]/g, ''),
      invalidChars,
      error: `${fieldName} contains non-hex character(s): ${invalidChars.map((c) => `"${c}"`).join(', ')}. Only 0–9 and a–f are allowed.`,
    }
  }

  if (options?.requireExactLength !== undefined && body.length !== options.requireExactLength) {
    return {
      valid: false,
      empty: false,
      cleanHex: body,
      invalidChars: [],
      error: `${fieldName} must be exactly ${options.requireExactLength} hex characters (currently ${body.length}).`,
    }
  }

  if (options?.minLength !== undefined && body.length < options.minLength) {
    return {
      valid: false,
      empty: false,
      cleanHex: body,
      invalidChars: [],
      error: `${fieldName} requires at least ${options.minLength} hex characters (currently ${body.length}).`,
    }
  }

  if (options?.maxLength !== undefined && body.length > options.maxLength) {
    return {
      valid: false,
      empty: false,
      cleanHex: body,
      invalidChars: [],
      error: `${fieldName} exceeds maximum of ${options.maxLength} hex characters (currently ${body.length}).`,
    }
  }

  return {
    valid: true,
    empty: false,
    cleanHex: body,
    invalidChars: [],
    error: null,
  }
}
