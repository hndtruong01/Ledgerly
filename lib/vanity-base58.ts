// lib/vanity-base58.ts — Parallel Base58 vanity address validation, probability math, dictionary words, and verified key derivation for Bitcoin, Solana, and Tron

import { wordlist } from '@scure/bip39/wordlists/english.js'
import { addressFromPrivateKeyBytes, hexToBytes } from '@/lib/btc'
import { solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { tronAccountFromPrivateKeyBytes } from '@/lib/chains/tron'
import { CONFIRM_EXPECTED_SECONDS, MAX_ALLOWED_EXPECTED_SECONDS } from '@/lib/vanity-rules'
import type { ChainFamily, SupportedChain } from '@/types/wallet'

export const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export const BASE58_EXCLUDED_CHARS: readonly string[] = ['0', 'O', 'I', 'l']
export const BECH32_ALPHABET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
export const BECH32_EXCLUDED_CHARS: readonly string[] = ['1', 'b', 'i', 'o']
const BASE58_CHAR_SET = new Set<string>(BASE58_ALPHABET.split(''))
const BECH32_CHAR_SET = new Set<string>(BECH32_ALPHABET.split(''))

export type Base58VanityChain = 'bitcoin-p2wpkh' | 'bitcoin-p2tr' | 'bitcoin-p2pkh' | 'bitcoin-p2sh' | 'solana' | 'tron'
export type Base58PlacementMode = 'prefix' | 'suffix' | 'contains'
export type NonEvmEncoding = 'base58' | 'bech32'

export interface Base58ChainSpec {
  id: Base58VanityChain
  label: string
  walletChain: SupportedChain
  family: ChainFamily
  encoding: NonEvmEncoding
  fixedLeadingChar: string | null
  typicalLength: number
  variablePositions: number
  defaultBaselineSpeed: number
}

export const BASE58_CHAIN_SPECS: Record<Base58VanityChain, Base58ChainSpec> = {
  'bitcoin-p2wpkh': {
    id: 'bitcoin-p2wpkh', label: 'Bitcoin Native SegWit (bc1q...)', walletChain: 'bitcoin', family: 'bitcoin',
    encoding: 'bech32', fixedLeadingChar: 'bc1q', typicalLength: 42, variablePositions: 38, defaultBaselineSpeed: 1800,
  },
  'bitcoin-p2tr': {
    id: 'bitcoin-p2tr', label: 'Bitcoin Taproot (bc1p...)', walletChain: 'bitcoin', family: 'bitcoin',
    encoding: 'bech32', fixedLeadingChar: 'bc1p', typicalLength: 62, variablePositions: 58, defaultBaselineSpeed: 1400,
  },
  'bitcoin-p2pkh': {
    id: 'bitcoin-p2pkh', label: 'Bitcoin Legacy P2PKH (1...)', walletChain: 'bitcoin', family: 'bitcoin',
    encoding: 'base58', fixedLeadingChar: '1', typicalLength: 34, variablePositions: 33, defaultBaselineSpeed: 1800,
  },
  'bitcoin-p2sh': {
    id: 'bitcoin-p2sh', label: 'Bitcoin Nested SegWit P2SH (3...)', walletChain: 'bitcoin', family: 'bitcoin',
    encoding: 'base58', fixedLeadingChar: '3', typicalLength: 34, variablePositions: 33, defaultBaselineSpeed: 1600,
  },
  solana: {
    id: 'solana', label: 'Solana Ed25519 (Base58)', walletChain: 'solana', family: 'solana',
    encoding: 'base58', fixedLeadingChar: null, typicalLength: 44, variablePositions: 44, defaultBaselineSpeed: 2400,
  },
  tron: {
    id: 'tron', label: 'Tron Mainnet (T...)', walletChain: 'tron', family: 'tron',
    encoding: 'base58', fixedLeadingChar: 'T', typicalLength: 34, variablePositions: 33, defaultBaselineSpeed: 2100,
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
  const lower = ch.toLowerCase(), upper = ch.toUpperCase()
  if (lower === upper) return 1 / 58
  return BASE58_CHAR_SET.has(lower) && BASE58_CHAR_SET.has(upper) ? 2 / 58 : 1 / 58
}

export const findInvalidBase58Chars = (raw: string): string[] => {
  const invalid: string[] = []
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (!BASE58_CHAR_SET.has(ch) && !invalid.includes(ch)) invalid.push(ch)
  }
  return invalid
}

export const findInvalidBech32Chars = (raw: string): string[] => {
  const lower = raw.toLowerCase(), invalid: string[] = []
  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower[i]
    if (!BECH32_CHAR_SET.has(ch) && !invalid.includes(ch)) invalid.push(ch)
  }
  return invalid
}

const invalidResult = (
  error: string,
  invalidChars: string[],
  cleanPattern: string,
  effectiveVariablePattern: string = ''
): Base58ValidationResult => ({
  valid: false, error, invalidChars, cleanPattern, effectiveVariablePattern,
  probability: 0, oddsOneIn: 0, expectedSeconds: 0, exceeds24h: false, exceeds30d: false,
})

export const validateBase58Pattern = (params: {
  rawPattern: string
  chain: Base58VanityChain
  mode: Base58PlacementMode
  caseSensitive: boolean
  effectiveSpeed: number
}): Base58ValidationResult => {
  const spec = BASE58_CHAIN_SPECS[params.chain]
  const isBech32 = spec.encoding === 'bech32'
  const trimmed = params.rawPattern.trim()
  if (!trimmed) {
    return invalidResult(`Enter at least 1 ${isBech32 ? 'Bech32' : 'Base58'} character.`, [], '')
  }

  let effectivePattern = isBech32 ? trimmed.toLowerCase() : trimmed
  if (params.mode === 'prefix' && spec.fixedLeadingChar !== null) {
    const lead = isBech32 ? spec.fixedLeadingChar.toLowerCase() : spec.fixedLeadingChar
    if (effectivePattern.startsWith(lead)) effectivePattern = effectivePattern.slice(lead.length)
  }

  const invalidChars = isBech32 ? findInvalidBech32Chars(effectivePattern) : findInvalidBase58Chars(trimmed)
  if (invalidChars.length > 0) {
    if (isBech32) {
      const excludedFound = invalidChars.filter((c) => BECH32_EXCLUDED_CHARS.includes(c))
      const detail = excludedFound.length > 0
        ? `Bech32 excludes 1, b, i, o (found: ${excludedFound.map((c) => `'${c}'`).join(', ')}).`
        : `Invalid Bech32 character(s): ${invalidChars.map((c) => `'${c}'`).join(', ')}.`
      return invalidResult(`${detail} Allowed: 0, 2-9, a, c-h, j-n, p-z.`, invalidChars, trimmed)
    }
    const excludedFound = invalidChars.filter((c) => BASE58_EXCLUDED_CHARS.includes(c))
    const detail = excludedFound.length > 0
      ? `Base58 excludes ambiguous characters 0, O, I, l (found: ${excludedFound.map((c) => `'${c}'`).join(', ')}).`
      : `Invalid Base58 character(s): ${invalidChars.map((c) => `'${c}'`).join(', ')}.`
    return invalidResult(`${detail} Allowed: 1-9, A-H, J-N, P-Z, a-k, m-z.`, invalidChars, trimmed)
  }

  if (effectivePattern.length === 0) {
    return invalidResult(`Add at least 1 character after '${spec.fixedLeadingChar ?? ''}'.`, [], trimmed)
  }
  if (effectivePattern.length > 12) {
    return invalidResult(`${isBech32 ? 'Bech32' : 'Base58'} pattern length cannot exceed 12 variable characters.`, [], trimmed, effectivePattern)
  }

  let singleWindowProb = 1
  for (let i = 0; i < effectivePattern.length; i += 1) {
    singleWindowProb *= isBech32 ? 1 / 32 : charMatchProbabilityBase58(effectivePattern[i], params.caseSensitive)
  }
  const windows = params.mode === 'contains' ? Math.max(1, spec.variablePositions - effectivePattern.length + 1) : 1
  const probability = Math.min(1, singleWindowProb * windows)
  const oddsOneIn = probability > 0 ? Math.max(1, Math.round(1 / probability)) : Number.MAX_SAFE_INTEGER
  const expectedSeconds = oddsOneIn / Math.max(1, params.effectiveSpeed)

  return {
    valid: true, error: null, invalidChars: [], cleanPattern: isBech32 ? trimmed.toLowerCase() : trimmed,
    effectiveVariablePattern: effectivePattern, probability, oddsOneIn, expectedSeconds,
    exceeds24h: expectedSeconds > CONFIRM_EXPECTED_SECONDS,
    exceeds30d: expectedSeconds > MAX_ALLOWED_EXPECTED_SECONDS,
  }
}

export const BASE58_DICTIONARY_WORDS: readonly string[] = (() => {
  const unique = new Set<string>()
  for (const raw of wordlist) {
    const w = raw.trim()
    if (w.length >= 3 && w.length <= 6 && findInvalidBase58Chars(w).length === 0) unique.add(w)
  }
  return Array.from(unique).sort((a, b) => (a.length !== b.length ? a.length - b.length : a.localeCompare(b)))
})()

export const BECH32_DICTIONARY_WORDS: readonly string[] = (() => {
  const unique = new Set<string>()
  for (const raw of wordlist) {
    const w = raw.trim().toLowerCase()
    if (w.length >= 3 && w.length <= 6 && findInvalidBech32Chars(w).length === 0) unique.add(w)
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
  const startOffset = spec.fixedLeadingChar ? spec.fixedLeadingChar.length : 0
  const body = params.address.slice(startOffset)
  const useCase = spec.encoding === 'base58' && params.caseSensitive
  const pat = useCase ? params.effectivePattern : params.effectivePattern.toLowerCase()
  const target = useCase ? body : body.toLowerCase()
  if (!pat) return [0, startOffset]
  if (params.mode === 'prefix') return target.startsWith(pat) ? [startOffset, startOffset + pat.length] : null
  if (params.mode === 'suffix') return target.endsWith(pat) ? [params.address.length - pat.length, params.address.length] : null
  const idx = target.indexOf(pat)
  return idx >= 0 ? [startOffset + idx, startOffset + idx + pat.length] : null
}

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

export const deriveBase58CandidateFromBytes = (
  secret32: Uint8Array,
  chain: Base58VanityChain
): { address: string; secretHex: string; secretFormatted: string } => {
  if (chain === 'bitcoin-p2wpkh') {
    const res = addressFromPrivateKeyBytes(secret32, 'p2wpkh')
    return { address: res.address, secretHex: bytesToHex(secret32), secretFormatted: res.wif }
  }
  if (chain === 'bitcoin-p2tr') {
    const res = addressFromPrivateKeyBytes(secret32, 'p2tr')
    return { address: res.address, secretHex: bytesToHex(secret32), secretFormatted: res.wif }
  }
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
  if (rederived.address !== params.reportedAddress) throw new Error('Non-EVM re-derivation address mismatch')
  const range = matchBase58Address({
    address: rederived.address, chain: params.chain, mode: params.mode,
    effectivePattern: params.effectivePattern, caseSensitive: params.caseSensitive,
  })
  if (!range) throw new Error('Re-derived non-EVM address does not satisfy pattern')
  return { address: rederived.address, secretFormatted: rederived.secretFormatted, highlightRange: range }
}
