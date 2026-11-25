// lib/fast-bip39-seed.ts — Concurrent WebCrypto subtle.deriveBits (batches of 32), reusable HMAC keys, and fast hardened BIP-32 level derivation
import { secp256k1 } from '@noble/curves/secp256k1'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha2'
import { keccak_256 } from '@noble/hashes/sha3'
import { HDKey } from '@scure/bip32'
import { getAddress } from 'viem'
import { addressFromPrivateKeyBytes, BITCOIN_DEFAULT_PATHS, type BitcoinAddressType } from '@/lib/btc'
import { deriveSlip0010Ed25519Seed, SOLANA_DEFAULT_PATH, solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import { APTOS_DEFAULT_PATH, aptosAccountFromPrivateKeyBytes, deriveSlip0010Ed25519Key, SUI_DEFAULT_PATH, suiAccountFromPrivateKeyBytes } from '@/lib/chains/sui-aptos'
import { TRON_DEFAULT_PATH, tronAccountFromPrivateKeyBytes } from '@/lib/chains/tron'
import type { ChainFamily } from '@/types/wallet'

export const SEED_CONCURRENCY = 32
const MAX_FLAT_CACHE_SIZE = 64
const CURVE_N = secp256k1.CURVE.n
const HARDENED_OFFSET = 0x80000000
const ZERO = BigInt(0)
const EIGHT = BigInt(8)
const BYTE_MASK = BigInt(0xff)

const UTF8_ENCODER = new TextEncoder()
const MNEMONIC_SALT_BYTES = UTF8_ENCODER.encode('mnemonic')
const BITCOIN_SEED_KEY_BYTES = UTF8_ENCODER.encode('Bitcoin seed')
const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const REUSABLE_HARDENED_DATA = new Uint8Array(37)

const pbkdf2KeyCache = new Map<string, CryptoKey>()
const firstLevelsHdCache = new Map<string, HDKey>()
let cachedBitcoinSeedHmacKeyPromise: Promise<CryptoKey> | null = null

const setFlatCache = <K, V>(map: Map<K, V>, key: K, val: V): void => {
  if (map.size >= MAX_FLAT_CACHE_SIZE && !map.has(key)) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
  }
  map.set(key, val)
}

export const getBitcoinSeedHmacKey = (): Promise<CryptoKey> => {
  if (!cachedBitcoinSeedHmacKeyPromise) {
    cachedBitcoinSeedHmacKeyPromise = globalThis.crypto.subtle.importKey('raw', BITCOIN_SEED_KEY_BYTES, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign'])
  }
  return cachedBitcoinSeedHmacKeyPromise
}

const getOrImportPbkdf2Key = async (normalizedPhrase: string): Promise<CryptoKey> => {
  const existing = pbkdf2KeyCache.get(normalizedPhrase)
  if (existing) return existing
  const phraseBytes = UTF8_ENCODER.encode(normalizedPhrase)
  const key = await globalThis.crypto.subtle.importKey('raw', phraseBytes, 'PBKDF2', false, ['deriveBits'])
  setFlatCache(pbkdf2KeyCache, normalizedPhrase, key)
  return key
}

export const deriveBip39SeedWebCrypto = async (phrase: string): Promise<Uint8Array> => {
  const clean = phrase.trim().normalize('NFKD')
  const key = await getOrImportPbkdf2Key(clean)
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: MNEMONIC_SALT_BYTES, iterations: 2048, hash: 'SHA-512' },
    key,
    512
  )
  return new Uint8Array(bits)
}

export const deriveBip39SeedsBatch32 = async (phrases: readonly string[]): Promise<Uint8Array[]> => {
  await getBitcoinSeedHmacKey()
  const results: Uint8Array[] = new Array(phrases.length)
  for (let offset = 0; offset < phrases.length; offset += SEED_CONCURRENCY) {
    const slice = phrases.slice(offset, offset + SEED_CONCURRENCY)
    const batchSeeds = await Promise.all(slice.map((p) => deriveBip39SeedWebCrypto(p)))
    for (let i = 0; i < batchSeeds.length; i += 1) results[offset + i] = batchSeeds[i]
  }
  return results
}

const bytes32ToScalar = (b: Uint8Array, offset = 0): bigint => {
  let n = ZERO
  for (let i = offset; i < offset + 32; i += 1) n = (n << EIGHT) | BigInt(b[i])
  return n
}

const writeScalarToBytes32 = (scalar: bigint, out: Uint8Array, offset = 0): void => {
  let t = scalar
  for (let i = offset + 31; i >= offset; i -= 1) {
    out[i] = Number(t & BYTE_MASK)
    t >>= EIGHT
  }
}

const seedFingerHex = (seed64: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < 12; i += 1) s += HEX_TABLE[seed64[i]]
  return s
}

/**
 * Fast hardened BIP-32 step (skips compressed public-key EC multiplication on hardened levels m/purpose'/coin'/account')
 * and caches the 4th level (m/purpose'/coin'/account'/0) HDKey node in a flat-memory Map.
 */
export const getCachedParentHdKey = (seed64: Uint8Array, parentPath: string): HDKey => {
  const cacheKey = `${seedFingerHex(seed64)}:${parentPath}`
  const hit = firstLevelsHdCache.get(cacheKey)
  if (hit) return hit

  const m = /^m\/(\d+)'\/(\d+)'\/(\d+)'\/(\d+)$/.exec(parentPath.trim())
  if (!m) {
    const fallback = HDKey.fromMasterSeed(seed64).derive(parentPath)
    setFlatCache(firstLevelsHdCache, cacheKey, fallback)
    return fallback
  }

  const hardenedIndices = [
    (Number(m[1]) + HARDENED_OFFSET) >>> 0,
    (Number(m[2]) + HARDENED_OFFSET) >>> 0,
    (Number(m[3]) + HARDENED_OFFSET) >>> 0,
  ]
  const changeIdx = Number(m[4])

  let I = hmac(sha512, BITCOIN_SEED_KEY_BYTES, seed64)
  let privScalar = bytes32ToScalar(I, 0)
  let chainCode = I.subarray(32, 64)

  for (let k = 0; k < 3; k += 1) {
    const idx = hardenedIndices[k]
    REUSABLE_HARDENED_DATA[0] = 0x00
    writeScalarToBytes32(privScalar, REUSABLE_HARDENED_DATA, 1)
    REUSABLE_HARDENED_DATA[33] = (idx >>> 24) & 0xff
    REUSABLE_HARDENED_DATA[34] = (idx >>> 16) & 0xff
    REUSABLE_HARDENED_DATA[35] = (idx >>> 8) & 0xff
    REUSABLE_HARDENED_DATA[36] = idx & 0xff
    I = hmac(sha512, chainCode, REUSABLE_HARDENED_DATA)
    privScalar = (bytes32ToScalar(I, 0) + privScalar) % CURVE_N
    chainCode = I.subarray(32, 64)
  }

  const accountPriv = new Uint8Array(32)
  writeScalarToBytes32(privScalar, accountPriv, 0)
  const accountNode = new HDKey({ privateKey: accountPriv, chainCode: new Uint8Array(chainCode) })
  const parent = accountNode.deriveChild(changeIdx)
  setFlatCache(firstLevelsHdCache, cacheKey, parent)
  return parent
}

export const evmAddressFromPrivateKeyBytes = (privKey32: Uint8Array): string => {
  const pub64 = secp256k1.getPublicKey(privKey32, false).subarray(1)
  const digest = keccak_256(pub64)
  let body = ''
  for (let i = 12; i < 32; i += 1) body += HEX_TABLE[digest[i]]
  return getAddress(`0x${body}`)
}

export const deriveChainWalletFromSeed64 = (
  seed64: Uint8Array, chainFamily: ChainFamily = 'evm', addressType: BitcoinAddressType = 'p2wpkh', index = 0, chainSlug?: string
): { address: string; derivationPath: string } => {
  if (chainSlug === 'sui') {
    const sui = suiAccountFromPrivateKeyBytes(deriveSlip0010Ed25519Key(seed64, SUI_DEFAULT_PATH), SUI_DEFAULT_PATH)
    return { address: sui.address, derivationPath: SUI_DEFAULT_PATH }
  }
  if (chainSlug === 'aptos') {
    const apt = aptosAccountFromPrivateKeyBytes(deriveSlip0010Ed25519Key(seed64, APTOS_DEFAULT_PATH), APTOS_DEFAULT_PATH)
    return { address: apt.address, derivationPath: APTOS_DEFAULT_PATH }
  }
  if (chainFamily === 'solana') {
    const sol = solanaAccountFromSeedBytes(deriveSlip0010Ed25519Seed(seed64, SOLANA_DEFAULT_PATH), SOLANA_DEFAULT_PATH)
    return { address: sol.address, derivationPath: SOLANA_DEFAULT_PATH }
  }
  if (chainFamily === 'tron') {
    const child = getCachedParentHdKey(seed64, "m/44'/195'/0'/0").deriveChild(index)
    if (!child.privateKey) throw new Error('Missing Tron child private key')
    return { address: tronAccountFromPrivateKeyBytes(child.privateKey, TRON_DEFAULT_PATH).address, derivationPath: TRON_DEFAULT_PATH }
  }
  if (chainFamily === 'bitcoin') {
    const fullPath = BITCOIN_DEFAULT_PATHS[addressType].replace('{index}', String(index))
    const child = getCachedParentHdKey(seed64, fullPath.split('/').slice(0, 5).join('/')).deriveChild(index)
    if (!child.privateKey) throw new Error('Missing Bitcoin child private key')
    return { address: addressFromPrivateKeyBytes(child.privateKey, addressType).address, derivationPath: fullPath }
  }
  const child = getCachedParentHdKey(seed64, "m/44'/60'/0'/0").deriveChild(index)
  if (!child.privateKey) throw new Error('Missing EVM child private key')
  return { address: evmAddressFromPrivateKeyBytes(child.privateKey), derivationPath: `m/44'/60'/0'/0/${index}` }
}

export const deriveBatchWalletsWebCrypto32 = async (
  phrases: readonly string[], chainFamily: ChainFamily = 'evm', addressType: BitcoinAddressType = 'p2wpkh', chainSlug?: string
): Promise<Array<{ phrase: string; address: string; derivationPath: string }>> => {
  const seeds = await deriveBip39SeedsBatch32(phrases)
  return seeds.map((seed64, idx) => {
    const derived = deriveChainWalletFromSeed64(seed64, chainFamily, addressType, 0, chainSlug)
    return { phrase: phrases[idx], address: derived.address, derivationPath: derived.derivationPath }
  })
}
