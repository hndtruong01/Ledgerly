// lib/vanity-base58.ts — Parallel Base58 vanity address validation, probability math, dictionary words, and verified key derivation for Bitcoin, Solana, and Tron

import { wordlist } from '@scure/bip39/wordlists/english.js'
import { addressFromPrivateKeyBytes, hexToBytes } from '@/lib/btc'
import { solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { tronAccountFromPrivateKeyBytes } from '@/lib/chains/tron'
import { CONFIRM_EXPECTED_SECONDS, MAX_ALLOWED_EXPECTED_SECONDS } from '@/lib/vanity-rules'
import type { ChainFamily, SupportedChain } from '@/types/wallet'

export const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export const BASE58_EXCLUDED_CHARS: readonly string[] = ['0', 'O', 'I', 'l']
const BASE58_CHAR_SET = new Set<string>(BASE58_ALPHABET.split(''))

export type Base58VanityChain = 'bitcoin-p2pkh' | 'bitcoin-p2sh' | 'solana' | 'tron'
export type Base58PlacementMode = 'prefix' | 'suffix' | 'contains'

export interface Base58ChainSpec {
  id: Base58VanityChain
  label: string
  walletChain: SupportedChain
  family: ChainFamily
  fixedLeadingChar: string | null
  typicalLength: number
  variablePositions: number
  defaultBaselineSpeed: number
}

export const BASE58_CHAIN_SPECS: Record<Base58VanityChain, Base58ChainSpec> = {
  'bitcoin-p2pkh': {
    id: 'bitcoin-p2pkh',
    label: 'Bitcoin Legacy P2PKH (1...)',
    walletChain: 'bitcoin',
    family: 'bitcoin',
    fixedLeadingChar: '1',
    typicalLength: 34,
    variablePositions: 33,
    defaultBaselineSpeed: 1800,
  },
  'bitcoin-p2sh': {
    id: 'bitcoin-p2sh',
    label: 'Bitcoin Nested SegWit P2SH (3...)',
    walletChain: 'bitcoin',
    family: 'bitcoin',
    fixedLeadingChar: '3',
    typicalLength: 34,
    variablePositions: 33,
    defaultBaselineSpeed: 1600,
  },
  solana: {
    id: 'solana',
    label: 'Solana Ed25519 (Base58)',
    walletChain: 'solana',
    family: 'solana',
    fixedLeadingChar: null,
    typicalLength: 44,
    variablePositions: 44,
    defaultBaselineSpeed: 2400,
  },
  tron: {
    id: 'tron',
    label: 'Tron Mainnet (T...)',
    walletChain: 'tron',
    family: 'tron',
    fixedLeadingChar: 'T',
    typicalLength: 34,
    variablePositions: 33,
    defaultBaselineSpeed: 2100,
  },
}

export interface Base58ValidationResult {
  valid: boolean
  error: string | null
  invalidChars: string[]
  cleanPattern: string
  effectiveVariablePattern: string
  probability: number
  oddsOneIn: number
  expectedSeconds: number
  exceeds24h: boolean
  exceeds30d: boolean
}

const charMatchProbabilityBase58 = (ch: string, caseSensitive: boolean): number => {
  if (caseSensitive) return 1 / 58
  const lower = ch.toLowerCase()
  const upper = ch.toUpperCase()
  if (lower === upper) return 1 / 58
  const hasLower = BASE58_CHAR_SET.has(lower)
  const hasUpper = BASE58_CHAR_SET.has(upper)
  return hasLower && hasUpper ? 2 / 58 : 1 / 58
}

export const findInvalidBase58Chars = (raw: string): string[] => {
  const invalid: string[] = []
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (!BASE58_CHAR_SET.has(ch) && !invalid.includes(ch)) {
      invalid.push(ch)
    }
  }
  return invalid
}

export const validateBase58Pattern = (params: {
  rawPattern: string
  chain: Base58VanityChain
  mode: Base58PlacementMode
  caseSensitive: boolean
  effectiveSpeed: number
}): Base58ValidationResult => {
  const spec = BASE58_CHAIN_SPECS[params.chain]
  const trimmed = params.rawPattern.trim()
  if (!trimmed) {
    return {
      valid: false,
      error: 'Enter at least 1 Base58 character.',
      invalidChars: [],
      cleanPattern: '',
      effectiveVariablePattern: '',
      probability: 0,
      oddsOneIn: 0,
      expectedSeconds: 0,
      exceeds24h: false,
      exceeds30d: false,
    }
  }
  const invalidChars = findInvalidBase58Chars(trimmed)
  if (invalidChars.length > 0) {
    const excludedFound = invalidChars.filter((c) => BASE58_EXCLUDED_CHARS.includes(c))
    const detail =
      excludedFound.length > 0
        ? `Base58 excludes ambiguous characters 0, O, I, l (found: ${excludedFound.map((c) => `'${c}'`).join(', ')}).`
        : `Invalid Base58 character(s): ${invalidChars.map((c) => `'${c}'`).join(', ')}.`
    return {
      valid: false,
      error: `${detail} Allowed: 1-9, A-H, J-N, P-Z, a-k, m-z.`,
      invalidChars,
      cleanPattern: trimmed,
      effectiveVariablePattern: '',
      probability: 0,
      oddsOneIn: 0,
      expectedSeconds: 0,
      exceeds24h: false,
      exceeds30d: false,
    }
  }

  let effectivePattern = trimmed
  if (params.mode === 'prefix' && spec.fixedLeadingChar !== null) {
    if (trimmed.startsWith(spec.fixedLeadingChar)) {
      effectivePattern = trimmed.slice(1)
    }
  }
  if (effectivePattern.length > 12) {
    return {
      valid: false,
      error: 'Base58 pattern length cannot exceed 12 variable characters.',
      invalidChars: [],
      cleanPattern: trimmed,
      effectiveVariablePattern: effectivePattern,
      probability: 0,
      oddsOneIn: 0,
      expectedSeconds: 0,
      exceeds24h: false,
      exceeds30d: false,
    }
  }
  let singleWindowProb = 1
  for (let i = 0; i < effectivePattern.length; i += 1) {
    singleWindowProb *= charMatchProbabilityBase58(effectivePattern[i], params.caseSensitive)
  }
  const windows =
    params.mode === 'contains'
      ? Math.max(1, spec.variablePositions - effectivePattern.length + 1)
      : 1
  const probability = effectivePattern.length === 0 ? 1 : Math.min(1, singleWindowProb * windows)
  const oddsOneIn = probability > 0 ? Math.max(1, Math.round(1 / probability)) : Number.MAX_SAFE_INTEGER
  const expectedSeconds = oddsOneIn / Math.max(1, params.effectiveSpeed)

  return {
    valid: true,
    error: null,
    invalidChars: [],
    cleanPattern: trimmed,
    effectiveVariablePattern: effectivePattern,
    probability,
    oddsOneIn,
    expectedSeconds,
    exceeds24h: expectedSeconds > CONFIRM_EXPECTED_SECONDS,
    exceeds30d: expectedSeconds > MAX_ALLOWED_EXPECTED_SECONDS,
  }
}

export const BASE58_DICTIONARY_WORDS: readonly string[] = (() => {
  const unique = new Set<string>()
  for (const raw of wordlist) {
    const w = raw.trim()
    if (w.length >= 3 && w.length <= 6 && findInvalidBase58Chars(w).length === 0) {
      unique.add(w)
    }
  }
  return Array.from(unique).sort((a, b) => (a.length !== b.length ? a.length - b.length : a.localeCompare(b)))
})()

export interface Base58VerifiedMatch {
  id: string
  chain: Base58VanityChain
  address: string
  secretHex: string
  secretFormatted: string
  matchedPattern: string
  highlightRange: [number, number]
  attempts: number
  elapsedMs: number
}

export const matchBase58Address = (params: {
  address: string
  chain: Base58VanityChain
  mode: Base58PlacementMode
  effectivePattern: string
  caseSensitive: boolean
}): [number, number] | null => {
  const spec = BASE58_CHAIN_SPECS[params.chain]
  const startOffset = spec.fixedLeadingChar ? 1 : 0
  const body = params.address.slice(startOffset)
  const pat = params.caseSensitive ? params.effectivePattern : params.effectivePattern.toLowerCase()
  const target = params.caseSensitive ? body : body.toLowerCase()
  if (!pat) return [0, startOffset]
  if (params.mode === 'prefix') {
    return target.startsWith(pat) ? [startOffset, startOffset + pat.length] : null
  }
  if (params.mode === 'suffix') {
    return target.endsWith(pat) ? [params.address.length - pat.length, params.address.length] : null
  }
  const idx = target.indexOf(pat)
  return idx >= 0 ? [startOffset + idx, startOffset + idx + pat.length] : null
}

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

export const deriveBase58CandidateFromBytes = (
  secret32: Uint8Array,
  chain: Base58VanityChain
): { address: string; secretHex: string; secretFormatted: string } => {
  if (chain === 'bitcoin-p2pkh') {
    const res = addressFromPrivateKeyBytes(secret32, 'p2pkh')
    return { address: res.address, secretHex: bytesToHex(secret32), secretFormatted: res.wif }
  }
  if (chain === 'bitcoin-p2sh') {
    const res = addressFromPrivateKeyBytes(secret32, 'p2sh-p2wpkh')
    return { address: res.address, secretHex: bytesToHex(secret32), secretFormatted: res.wif }
  }
  if (chain === 'solana') {
    const res = solanaAccountFromSeedBytes(secret32)
    return { address: res.address, secretHex: res.seedHex, secretFormatted: res.secretKeyBase58 }
  }
  const res = tronAccountFromPrivateKeyBytes(secret32)
  return { address: res.address, secretHex: res.privateKeyHex, secretFormatted: res.privateKeyHex }
}

export const verifyBase58MatchByRederivation = (params: {
  secretHex: string
  reportedAddress: string
  chain: Base58VanityChain
  mode: Base58PlacementMode
  effectivePattern: string
  caseSensitive: boolean
}): { address: string; secretFormatted: string; highlightRange: [number, number] } => {
  const bytes = hexToBytes(params.secretHex)
  const rederived = deriveBase58CandidateFromBytes(bytes, params.chain)
  if (rederived.address !== params.reportedAddress) {
    throw new Error('Base58 re-derivation address mismatch')
  }
  const range = matchBase58Address({
    address: rederived.address,
    chain: params.chain,
    mode: params.mode,
    effectivePattern: params.effectivePattern,
    caseSensitive: params.caseSensitive,
  })
  if (!range) {
    throw new Error('Re-derived Base58 address does not satisfy pattern')
  }
  return {
    address: rederived.address,
    secretFormatted: rederived.secretFormatted,
    highlightRange: range,
  }
}
