// lib/vanity-base58.ts — Multi-chain non-EVM vanity validation, probability math, word lists, and raw-key derivation (BTC, SOL, TRX, SUI, APT)
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { addressFromPrivateKeyBytes, hexToBytes } from '@/lib/btc'
import { solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { aptosAccountFromPrivateKeyBytes, suiAccountFromPrivateKeyBytes } from '@/lib/chains/sui-aptos'
import { tronAccountFromPrivateKeyBytes } from '@/lib/chains/tron'
import { CONFIRM_EXPECTED_SECONDS, MAX_ALLOWED_EXPECTED_SECONDS } from '@/lib/vanity-rules'
import type { ChainFamily, SupportedChain } from '@/types/wallet'

export const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export const BASE58_EXCLUDED_CHARS: readonly string[] = ['0', 'O', 'I', 'l']
export const BECH32_ALPHABET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
export const BECH32_EXCLUDED_CHARS: readonly string[] = ['1', 'b', 'i', 'o']
export const HEX_ALPHABET = '0123456789abcdef'
const BASE58_CHAR_SET = new Set<string>(BASE58_ALPHABET.split(''))
const BECH32_CHAR_SET = new Set<string>(BECH32_ALPHABET.split(''))
const HEX_CHAR_SET = new Set<string>(HEX_ALPHABET.split(''))

export type Base58VanityChain =
  | 'bitcoin-p2wpkh' | 'bitcoin-p2tr' | 'bitcoin-p2pkh' | 'bitcoin-p2sh'
  | 'solana' | 'tron' | 'sui' | 'aptos'
export type Base58PlacementMode = 'prefix' | 'suffix' | 'contains'
export type NonEvmEncoding = 'base58' | 'bech32' | 'hex'
export type NonEvmSecretMode = 'raw-key' | 'seed-12'

export interface Base58ChainSpec {
  id: Base58VanityChain; label: string; walletChain: SupportedChain; family: ChainFamily
  encoding: NonEvmEncoding; fixedLeadingChar: string | null
  typicalLength: number; variablePositions: number; defaultBaselineSpeed: number; defaultSeedSpeed: number
}

export const BASE58_CHAIN_SPECS: Record<Base58VanityChain, Base58ChainSpec> = {
  'bitcoin-p2wpkh': { id: 'bitcoin-p2wpkh', label: 'Bitcoin Native SegWit (bc1q...)', walletChain: 'bitcoin', family: 'bitcoin', encoding: 'bech32', fixedLeadingChar: 'bc1q', typicalLength: 42, variablePositions: 38, defaultBaselineSpeed: 1800, defaultSeedSpeed: 350 },
  'bitcoin-p2tr': { id: 'bitcoin-p2tr', label: 'Bitcoin Taproot (bc1p...)', walletChain: 'bitcoin', family: 'bitcoin', encoding: 'bech32', fixedLeadingChar: 'bc1p', typicalLength: 62, variablePositions: 58, defaultBaselineSpeed: 1400, defaultSeedSpeed: 320 },
  'bitcoin-p2pkh': { id: 'bitcoin-p2pkh', label: 'Bitcoin Legacy P2PKH (1...)', walletChain: 'bitcoin', family: 'bitcoin', encoding: 'base58', fixedLeadingChar: '1', typicalLength: 34, variablePositions: 33, defaultBaselineSpeed: 1800, defaultSeedSpeed: 350 },
  'bitcoin-p2sh': { id: 'bitcoin-p2sh', label: 'Bitcoin Nested SegWit P2SH (3...)', walletChain: 'bitcoin', family: 'bitcoin', encoding: 'base58', fixedLeadingChar: '3', typicalLength: 34, variablePositions: 33, defaultBaselineSpeed: 1600, defaultSeedSpeed: 340 },
  solana: { id: 'solana', label: 'Solana Ed25519 (Base58)', walletChain: 'solana', family: 'solana', encoding: 'base58', fixedLeadingChar: null, typicalLength: 44, variablePositions: 44, defaultBaselineSpeed: 2400, defaultSeedSpeed: 400 },
  tron: { id: 'tron', label: 'Tron Mainnet (T...)', walletChain: 'tron', family: 'tron', encoding: 'base58', fixedLeadingChar: 'T', typicalLength: 34, variablePositions: 33, defaultBaselineSpeed: 2100, defaultSeedSpeed: 360 },
  sui: { id: 'sui', label: 'Sui Ed25519 (0x 64-hex)', walletChain: 'sui', family: 'ed25519', encoding: 'hex', fixedLeadingChar: '0x', typicalLength: 66, variablePositions: 64, defaultBaselineSpeed: 2400, defaultSeedSpeed: 400 },
  aptos: { id: 'aptos', label: 'Aptos Ed25519 (0x 64-hex)', walletChain: 'aptos', family: 'ed25519', encoding: 'hex', fixedLeadingChar: '0x', typicalLength: 66, variablePositions: 64, defaultBaselineSpeed: 2400, defaultSeedSpeed: 400 },
}

export interface Base58ValidationResult {
  valid: boolean; error: string | null; invalidChars: string[]; cleanPattern: string
  effectiveVariablePattern: string; probability: number; oddsOneIn: number
  expectedSeconds: number; exceeds24h: boolean; exceeds30d: boolean
}

const charMatchProbabilityBase58 = (ch: string, caseSensitive: boolean): number => {
  if (caseSensitive) return 1 / 58
  const lower = ch.toLowerCase(), upper = ch.toUpperCase()
  return lower !== upper && BASE58_CHAR_SET.has(lower) && BASE58_CHAR_SET.has(upper) ? 2 / 58 : 1 / 58
}

export const findInvalidBase58Chars = (raw: string): string[] => {
  const invalid: string[] = []
  for (let i = 0; i < raw.length; i += 1) { const ch = raw[i]; if (!BASE58_CHAR_SET.has(ch) && !invalid.includes(ch)) invalid.push(ch) }
  return invalid
}

export const findInvalidBech32Chars = (raw: string): string[] => {
  const lower = raw.toLowerCase(), invalid: string[] = []
  for (let i = 0; i < lower.length; i += 1) { const ch = lower[i]; if (!BECH32_CHAR_SET.has(ch) && !invalid.includes(ch)) invalid.push(ch) }
  return invalid
}

export const findInvalidHexChars = (raw: string): string[] => {
  const lower = raw.toLowerCase(), invalid: string[] = []
  for (let i = 0; i < lower.length; i += 1) { const ch = lower[i]; if (!HEX_CHAR_SET.has(ch) && !invalid.includes(ch)) invalid.push(ch) }
  return invalid
}

const invalidResult = (error: string, invalidChars: string[], cleanPattern: string, effectiveVariablePattern = ''): Base58ValidationResult => ({
  valid: false, error, invalidChars, cleanPattern, effectiveVariablePattern,
  probability: 0, oddsOneIn: 0, expectedSeconds: 0, exceeds24h: false, exceeds30d: false,
})

export const validateBase58Pattern = (params: {
  rawPattern: string; chain: Base58VanityChain; mode: Base58PlacementMode; caseSensitive: boolean; effectiveSpeed: number
}): Base58ValidationResult => {
  const spec = BASE58_CHAIN_SPECS[params.chain]
  const enc = spec.encoding, isLowerEnc = enc !== 'base58'
  const encName = enc === 'hex' ? 'Hex' : enc === 'bech32' ? 'Bech32' : 'Base58'
  const trimmed = params.rawPattern.trim()
  if (!trimmed) return invalidResult(`Enter at least 1 ${encName} character.`, [], '')

  let effectivePattern = isLowerEnc ? trimmed.toLowerCase() : trimmed
  if (params.mode === 'prefix' && spec.fixedLeadingChar !== null) {
    const lead = isLowerEnc ? spec.fixedLeadingChar.toLowerCase() : spec.fixedLeadingChar
    if (effectivePattern.startsWith(lead)) effectivePattern = effectivePattern.slice(lead.length)
  }

  const invalidChars = enc === 'hex'
    ? findInvalidHexChars(effectivePattern)
    : enc === 'bech32' ? findInvalidBech32Chars(effectivePattern) : findInvalidBase58Chars(trimmed)
  if (invalidChars.length > 0) {
    if (enc === 'hex') return invalidResult(`Invalid Hex character(s): ${invalidChars.map((c) => `'${c}'`).join(', ')}. Allowed: 0-9, a-f.`, invalidChars, trimmed)
    if (enc === 'bech32') {
      const excl = invalidChars.filter((c) => BECH32_EXCLUDED_CHARS.includes(c))
      const detail = excl.length > 0 ? `Bech32 excludes 1, b, i, o (found: ${excl.map((c) => `'${c}'`).join(', ')}).` : `Invalid Bech32 character(s): ${invalidChars.map((c) => `'${c}'`).join(', ')}.`
      return invalidResult(`${detail} Allowed: 0, 2-9, a, c-h, j-n, p-z.`, invalidChars, trimmed)
    }
    const excl = invalidChars.filter((c) => BASE58_EXCLUDED_CHARS.includes(c))
    const detail = excl.length > 0 ? `Base58 excludes ambiguous characters 0, O, I, l (found: ${excl.map((c) => `'${c}'`).join(', ')}).` : `Invalid Base58 character(s): ${invalidChars.map((c) => `'${c}'`).join(', ')}.`
    return invalidResult(`${detail} Allowed: 1-9, A-H, J-N, P-Z, a-k, m-z.`, invalidChars, trimmed)
  }

  if (effectivePattern.length === 0) return invalidResult(`Add at least 1 character after '${spec.fixedLeadingChar ?? ''}'.`, [], trimmed)
  if (effectivePattern.length > 12) return invalidResult(`${encName} pattern length cannot exceed 12 variable characters.`, [], trimmed, effectivePattern)

  let singleWindowProb = 1
  for (let i = 0; i < effectivePattern.length; i += 1) {
    singleWindowProb *= enc === 'hex' ? 1 / 16 : enc === 'bech32' ? 1 / 32 : charMatchProbabilityBase58(effectivePattern[i], params.caseSensitive)
  }
  const windows = params.mode === 'contains' ? Math.max(1, spec.variablePositions - effectivePattern.length + 1) : 1
  const probability = Math.min(1, singleWindowProb * windows)
  const oddsOneIn = probability > 0 ? Math.max(1, Math.round(1 / probability)) : Number.MAX_SAFE_INTEGER
  const expectedSeconds = oddsOneIn / Math.max(1, params.effectiveSpeed)

  return {
    valid: true, error: null, invalidChars: [], cleanPattern: isLowerEnc ? trimmed.toLowerCase() : trimmed,
    effectiveVariablePattern: effectivePattern, probability, oddsOneIn, expectedSeconds,
    exceeds24h: expectedSeconds > CONFIRM_EXPECTED_SECONDS, exceeds30d: expectedSeconds > MAX_ALLOWED_EXPECTED_SECONDS,
  }
}

export const BASE58_DICTIONARY_WORDS: readonly string[] = (() => {
  const unique = new Set<string>()
  for (const raw of wordlist) { const w = raw.trim(); if (w.length >= 3 && w.length <= 6 && findInvalidBase58Chars(w).length === 0) unique.add(w) }
  return Array.from(unique).sort((a, b) => (a.length !== b.length ? a.length - b.length : a.localeCompare(b)))
})()

export const BECH32_DICTIONARY_WORDS: readonly string[] = (() => {
  const unique = new Set<string>()
  for (const raw of wordlist) { const w = raw.trim().toLowerCase(); if (w.length >= 3 && w.length <= 6 && findInvalidBech32Chars(w).length === 0) unique.add(w) }
  return Array.from(unique).sort((a, b) => (a.length !== b.length ? a.length - b.length : a.localeCompare(b)))
})()

const CURATED_HEX_WORDS: readonly string[] = [
  'ace', 'add', 'bad', 'bed', 'bee', 'cab', 'cad', 'dab', 'dad', 'ebb', 'fad', 'fed', 'fee', '000', '777', '888', '999', 'aaa', 'fff',
  'babe', 'bade', 'bead', 'beef', 'cafe', 'dead', 'deaf', 'deed', 'face', 'fade', 'feed', '0000', '1337', '2025', '2026', '7777', '8888', '9999', 'cafe0', 'dead0',
  'added', 'baked', 'based', 'beaded', 'beefed', 'ceded', 'ebbed', 'faced', 'faded', 'accede', 'decade', 'deface', 'facade', '00000', '88888', 'deadbeef', 'cafebabe',
]

export const HEX_DICTIONARY_WORDS: readonly string[] = (() => {
  const unique = new Set<string>()
  for (const raw of [...CURATED_HEX_WORDS, ...wordlist]) {
    const w = raw.trim().toLowerCase()
    if (w.length >= 3 && w.length <= 8 && findInvalidHexChars(w).length === 0) unique.add(w)
  }
  return Array.from(unique).sort((a, b) => (a.length !== b.length ? a.length - b.length : a.localeCompare(b)))
})()

export interface Base58VerifiedMatch {
  id: string; chain: Base58VanityChain; address: string; secretHex: string; secretFormatted: string
  secretMode?: NonEvmSecretMode; derivationPath?: string
  matchedPattern: string; highlightRange: [number, number]; attempts: number; elapsedMs: number
}

export const matchBase58Address = (params: {
  address: string; chain: Base58VanityChain; mode: Base58PlacementMode; effectivePattern: string; caseSensitive: boolean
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

const bytesToHex = (bytes: Uint8Array): string => Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
export const deriveBase58CandidateFromBytes = (secret32: Uint8Array, chain: Base58VanityChain): { address: string; secretHex: string; secretFormatted: string } => {
  if (chain === 'bitcoin-p2wpkh' || chain === 'bitcoin-p2tr' || chain === 'bitcoin-p2pkh' || chain === 'bitcoin-p2sh') {
    const addrType = chain === 'bitcoin-p2wpkh' ? 'p2wpkh' : chain === 'bitcoin-p2tr' ? 'p2tr' : chain === 'bitcoin-p2pkh' ? 'p2pkh' : 'p2sh-p2wpkh'
    const res = addressFromPrivateKeyBytes(secret32, addrType)
    return { address: res.address, secretHex: bytesToHex(secret32), secretFormatted: res.wif }
  }
  if (chain === 'solana') { const res = solanaAccountFromSeedBytes(secret32); return { address: res.address, secretHex: res.seedHex, secretFormatted: res.secretKeyBase58 } }
  if (chain === 'sui') { const res = suiAccountFromPrivateKeyBytes(secret32); return { address: res.address, secretHex: res.secretHex, secretFormatted: res.privateKeyExport } }
  if (chain === 'aptos') { const res = aptosAccountFromPrivateKeyBytes(secret32); return { address: res.address, secretHex: res.secretHex, secretFormatted: res.privateKeyExport } }
  const res = tronAccountFromPrivateKeyBytes(secret32)
  return { address: res.address, secretHex: res.privateKeyHex, secretFormatted: res.privateKeyHex }
}

export const verifyBase58MatchByRederivation = (params: {
  secretHex: string; reportedAddress: string; chain: Base58VanityChain; mode: Base58PlacementMode; effectivePattern: string; caseSensitive: boolean
}): { address: string; secretFormatted: string; highlightRange: [number, number] } => {
  const rederived = deriveBase58CandidateFromBytes(hexToBytes(params.secretHex), params.chain)
  if (rederived.address !== params.reportedAddress) throw new Error('Non-EVM re-derivation address mismatch')
  const range = matchBase58Address({ address: rederived.address, chain: params.chain, mode: params.mode, effectivePattern: params.effectivePattern, caseSensitive: params.caseSensitive })
  if (!range) throw new Error('Re-derived non-EVM address does not satisfy pattern')
  return { address: rederived.address, secretFormatted: rederived.secretFormatted, highlightRange: range }
}
