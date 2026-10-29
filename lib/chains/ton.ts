// lib/chains/ton.ts — Dual-scheme TON mnemonic derivation (Native PBKDF2-SHA512 vs BIP-39 SLIP-0010 m/44'/607'/0') and Wallet v4r2 address encoding
import { ed25519 } from '@noble/curves/ed25519'
import { hmac } from '@noble/hashes/hmac'
import { pbkdf2 } from '@noble/hashes/pbkdf2'
import { sha256 } from '@noble/hashes/sha256'
import { sha512 } from '@noble/hashes/sha512'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js'

export type TonMnemonicScheme = 'ton-native' | 'ton-bip39'
export type TonMnemonicSchemeOption = 'auto' | TonMnemonicScheme

export interface TonDerivedAccount {
  address: string
  bounceableAddress: string
  nonBounceableAddress: string
  rawAddress: string
  publicKeyHex: string
  privateKeyHex: string
  privateKeyExport: string
  scheme: TonMnemonicScheme
  schemeLabel: string
  path: string
  seedVersionByte: number | null
  wordCount: number
}

const UTF8 = new TextEncoder()
const HARDENED_OFFSET = 0x80000000
const ED25519_SEED_TAG = UTF8.encode('ed25519 seed')
const TON_DEFAULT_SEED_SALT = UTF8.encode('TON default seed')
const TON_SEED_VERSION_SALT = UTF8.encode('TON seed version')
const TON_FAST_SEED_VERSION_SALT = UTF8.encode('TON fast seed version')
const TON_PBKDF2_ROUNDS = 100_000
const TON_BASIC_VERSION_ROUNDS = Math.max(1, Math.floor(TON_PBKDF2_ROUNDS / 256)) // 390
const WALLET_V4R2_ID = 698983191 // 0x29a9a317
const WALLET_V4R2_CODE_DEPTH = 7
const WALLET_V4R2_CODE_HASH = new Uint8Array([
  0xfe, 0xb5, 0xff, 0x68, 0x20, 0xe2, 0xff, 0x0d, 0x94, 0x83, 0xe7, 0xe0, 0xd6, 0x2c, 0x81, 0x7d,
  0x84, 0x67, 0x89, 0xfb, 0x4a, 0xe5, 0x80, 0xc8, 0x78, 0x86, 0x6d, 0x95, 0x9d, 0xab, 0xd5, 0xc0,
])
const ENGLISH_WORD_SET = new Set<string>(englishWordlist)

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.replace(/^0x/i, '').trim()
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

const toBase64Url = (bytes: Uint8Array): string => {
  const bin = Array.from(bytes).map((b) => String.fromCharCode(b)).join('')
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64')
  return b64.replace(/\+/g, '-').replace(/\//g, '_')
}

const fromBase64Any = (str: string): Uint8Array | null => {
  try {
    const std = str.trim().replace(/-/g, '+').replace(/_/g, '/')
    const pad = std.length % 4 === 0 ? std : std + '='.repeat(4 - (std.length % 4))
    if (typeof atob === 'function') {
      const bin = atob(pad)
      const out = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
      return out
    }
    return new Uint8Array(Buffer.from(pad, 'base64'))
  } catch {
    return null
  }
}

export function crc16XModem(data: Uint8Array): number {
  let crc = 0x0000
  for (let i = 0; i < data.length; i++) {
    let code = ((crc >>> 8) & 0xff) ^ (data[i] & 0xff)
    code ^= code >>> 4
    crc = ((crc << 8) & 0xffff) ^ code ^ ((code << 5) & 0xffff) ^ ((code << 7) & 0xffff)
  }
  return crc & 0xffff
}

export function normalizeTonMnemonic(mnemonic: string): string[] {
  return mnemonic.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

export function areValidTonWords(words: string[]): boolean {
  return (words.length === 12 || words.length === 24) && words.every((w) => ENGLISH_WORD_SET.has(w))
}

export function tonMnemonicToEntropy(words: string[], password = ''): Uint8Array {
  return hmac(sha512, UTF8.encode(words.join(' ')), UTF8.encode(password))
}

export function checkTonNativeSeedVersion(
  mnemonic: string,
  password = ''
): { isValid: boolean; versionByte: number; expectedByte: number; isPasswordProtected: boolean } {
  const words = normalizeTonMnemonic(mnemonic)
  if (!areValidTonWords(words)) return { isValid: false, versionByte: -1, expectedByte: 0, isPasswordProtected: false }
  if (password.length > 0) {
    const noPassEntropy = tonMnemonicToEntropy(words, '')
    const fastCheck = pbkdf2(sha512, noPassEntropy, TON_FAST_SEED_VERSION_SALT, { c: 1, dkLen: 64 })
    return { isValid: fastCheck[0] === 1, versionByte: fastCheck[0], expectedByte: 1, isPasswordProtected: true }
  }
  const entropy = tonMnemonicToEntropy(words, '')
  const basicCheck = pbkdf2(sha512, entropy, TON_SEED_VERSION_SALT, { c: TON_BASIC_VERSION_ROUNDS, dkLen: 64 })
  return { isValid: basicCheck[0] === 0, versionByte: basicCheck[0], expectedByte: 0, isPasswordProtected: false }
}

export function detectTonMnemonicScheme(mnemonic: string, password = ''): TonMnemonicScheme {
  const words = normalizeTonMnemonic(mnemonic)
  const joined = words.join(' ')
  const nativeCheck = checkTonNativeSeedVersion(joined, password)
  if (nativeCheck.isValid) return 'ton-native'
  if (validateMnemonic(joined, englishWordlist)) return 'ton-bip39'
  return 'ton-native'
}

function deriveSlip0010Key(masterSeed: Uint8Array, path: string): Uint8Array {
  const segments = path.replace(/^m\//, '').split('/').filter(Boolean)
  let I = hmac(sha512, ED25519_SEED_TAG, masterSeed)
  let key = I.slice(0, 32), chainCode = I.slice(32, 64)
  for (const seg of segments) {
    const num = parseInt(seg.endsWith("'") ? seg.slice(0, -1) : seg, 10)
    const idx = (num + HARDENED_OFFSET) >>> 0
    const data = new Uint8Array(37)
    data[0] = 0x00; data.set(key, 1)
    data[33] = (idx >>> 24) & 0xff; data[34] = (idx >>> 16) & 0xff; data[35] = (idx >>> 8) & 0xff; data[36] = idx & 0xff
    I = hmac(sha512, chainCode, data)
    key = I.slice(0, 32); chainCode = I.slice(32, 64)
  }
  return key
}

export function deriveTonWalletV4R2Hash(publicKey32: Uint8Array, walletId = WALLET_V4R2_ID): Uint8Array {
  const dataRepr = new Uint8Array(43)
  dataRepr[0] = 0x00; dataRepr[1] = 0x51 // 0 refs, 321 bits -> d2 = 40 + 41 = 81 (0x51)
  // seqno = 0 (bytes 2..5)
  dataRepr[6] = (walletId >>> 24) & 0xff
  dataRepr[7] = (walletId >>> 16) & 0xff
  dataRepr[8] = (walletId >>> 8) & 0xff
  dataRepr[9] = walletId & 0xff
  dataRepr.set(publicKey32.slice(0, 32), 10)
  dataRepr[42] = 0x40 // 1 bit (0 = empty plugins dict) + completion tag 1000000
  const dataHash = sha256(dataRepr)

  const stateRepr = new Uint8Array(71)
  stateRepr[0] = 0x02; stateRepr[1] = 0x01; stateRepr[2] = 0x34 // 2 refs, 5 bits (00110) + tag (100) = 0x34
  stateRepr[3] = (WALLET_V4R2_CODE_DEPTH >>> 8) & 0xff
  stateRepr[4] = WALLET_V4R2_CODE_DEPTH & 0xff
  stateRepr[5] = 0x00; stateRepr[6] = 0x00 // dataCell depth = 0
  stateRepr.set(WALLET_V4R2_CODE_HASH, 7)
  stateRepr.set(dataHash, 39)
  return sha256(stateRepr)
}

export function encodeTonUserFriendlyAddress(
  hash32: Uint8Array,
  options?: { workchain?: number; bounceable?: boolean; testOnly?: boolean }
): string {
  const workchain = options?.workchain ?? 0
  const bounceable = options?.bounceable ?? true
  let tag = bounceable ? 0x11 : 0x51
  if (options?.testOnly) tag |= 0x80
  const payload = new Uint8Array(36)
  payload[0] = tag
  payload[1] = workchain < 0 ? 0xff : workchain & 0xff
  payload.set(hash32.slice(0, 32), 2)
  const crc = crc16XModem(payload.slice(0, 34))
  payload[34] = (crc >>> 8) & 0xff
  payload[35] = crc & 0xff
  return toBase64Url(payload)
}

export function formatTonKeyPairToAccount(
  privKey32: Uint8Array,
  scheme: TonMnemonicScheme,
  path: string,
  wordCount: number,
  seedVersionByte: number | null = null
): TonDerivedAccount {
  const pubKey = ed25519.getPublicKey(privKey32)
  const stateHash = deriveTonWalletV4R2Hash(pubKey)
  const bounceableAddress = encodeTonUserFriendlyAddress(stateHash, { workchain: 0, bounceable: true })
  const nonBounceableAddress = encodeTonUserFriendlyAddress(stateHash, { workchain: 0, bounceable: false })
  const rawAddress = `0:${bytesToHex(stateHash)}`
  const privHex = bytesToHex(privKey32)
  const pubHex = bytesToHex(pubKey)
  return {
    address: bounceableAddress,
    bounceableAddress,
    nonBounceableAddress,
    rawAddress,
    publicKeyHex: pubHex,
    privateKeyHex: privHex,
    privateKeyExport: `ton-ed25519-priv-0x${privHex}`,
    scheme,
    schemeLabel: scheme === 'ton-native' ? 'TON Native (Tonkeeper · PBKDF2-SHA512)' : "BIP-39 / Telegram Wallet (SLIP-0010 m/44'/607'/0')",
    path,
    seedVersionByte,
    wordCount,
  }
}

export function deriveTonAccount(
  mnemonic: string,
  options?: { scheme?: TonMnemonicSchemeOption; password?: string; path?: string }
): TonDerivedAccount {
  const words = normalizeTonMnemonic(mnemonic)
  if (!areValidTonWords(words)) {
    throw new Error('TON mnemonic must contain 12 or 24 valid English wordlist words')
  }
  const password = options?.password ?? ''
  const joined = words.join(' ')
  const resolvedScheme: TonMnemonicScheme =
    options?.scheme && options.scheme !== 'auto' ? options.scheme : detectTonMnemonicScheme(joined, password)

  if (resolvedScheme === 'ton-native') {
    const ver = checkTonNativeSeedVersion(joined, password)
    if (!ver.isValid) {
      throw new Error(`Invalid TON native mnemonic seed version byte (got ${ver.versionByte}, expected ${ver.expectedByte})`)
    }
    const entropy = tonMnemonicToEntropy(words, password)
    const seed64 = pbkdf2(sha512, entropy, TON_DEFAULT_SEED_SALT, { c: TON_PBKDF2_ROUNDS, dkLen: 64 })
    const privKey32 = seed64.slice(0, 32)
    return formatTonKeyPairToAccount(privKey32, 'ton-native', 'ton-native/pbkdf2-sha512/v4r2', words.length, ver.versionByte)
  }

  if (!validateMnemonic(joined, englishWordlist)) {
    throw new Error('Invalid BIP-39 mnemonic checksum for TON BIP-39 / Telegram Wallet scheme')
  }
  const path = options?.path && options.path.startsWith("m/44'/607'") ? options.path : "m/44'/607'/0'"
  const bip39Seed = mnemonicToSeedSync(joined, password)
  const privKey32 = deriveSlip0010Key(bip39Seed, path)
  return formatTonKeyPairToAccount(privKey32, 'ton-bip39', path, words.length, null)
}

export function generateTonMnemonic(
  wordCount: 12 | 24 = 24,
  scheme: TonMnemonicScheme = 'ton-native',
  password = ''
): string {
  if (scheme === 'ton-bip39') {
    const strength = wordCount === 12 ? 128 : 256
    for (let attempt = 0; attempt < 64; attempt++) {
      const phrase = generateMnemonic(englishWordlist, strength)
      if (!checkTonNativeSeedVersion(phrase, password).isValid) return phrase
    }
    return generateMnemonic(englishWordlist, strength)
  }
  const rand = new Uint16Array(wordCount)
  for (let attempt = 0; attempt < 10_000; attempt++) {
    crypto.getRandomValues(rand)
    const words = Array.from(rand).map((n) => englishWordlist[n % 2048])
    const phrase = words.join(' ')
    if (checkTonNativeSeedVersion(phrase, password).isValid && !validateMnemonic(phrase, englishWordlist)) {
      return phrase
    }
  }
  throw new Error('Failed to generate valid TON native mnemonic within attempt limit')
}

export function isValidTonAddressFormat(address: string): boolean {
  const clean = address.trim()
  if (/^(0|-1):[0-9a-fA-F]{64}$/.test(clean)) return true
  if (!/^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/.test(clean) && !/^(EQ|UQ|kQ|0Q)[A-Za-z0-9+/]{46}$/.test(clean)) return false
  const decoded = fromBase64Any(clean)
  if (!decoded || decoded.length !== 36) return false
  const crc = crc16XModem(decoded.slice(0, 34))
  return decoded[34] === ((crc >>> 8) & 0xff) && decoded[35] === (crc & 0xff)
}
