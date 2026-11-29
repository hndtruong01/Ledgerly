// lib/vanity-seed-core.ts — BIP-39 12/24-word pipelined WebCrypto PBKDF2, BIP-44 parent-once + HMAC/point-addition child derivation, and viem verification
import { secp256k1 } from '@noble/curves/secp256k1'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha2'
import { entropyToMnemonic, mnemonicToSeedSync } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { mnemonicToAccount } from 'viem/accounts'
import { writeFieldElementBytes32 } from '@/lib/vanity-batch-affine'
import { createReusableKeccak256Pub64Hasher, type ReusableKeccak256Pub64Hasher } from '@/lib/vanity-keccak'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import { VANITY_DEFAULT_SEED_WORD_COUNT, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import type { ActiveWorkerPattern } from '@/lib/vanity'

const BITCOIN_SEED_KEY = new Uint8Array([66, 105, 116, 99, 111, 105, 110, 32, 115, 101, 101, 100])
const MNEMONIC_SALT_BYTES = new Uint8Array([109, 110, 101, 109, 111, 110, 105, 99])
const CURVE_N = secp256k1.CURVE.n
const HARDENED_INDICES: readonly number[] = [0x8000002c, 0x8000003c, 0x80000000]
const G = secp256k1.ProjectivePoint.BASE
const ZERO = BigInt(0)
const ONE = BigInt(1)
const EIGHT = BigInt(8)
const TEXT_ENCODER = new TextEncoder()

export const HARDHAT_TEST_MNEMONIC = 'test test test test test test test test test test test junk'
export type VanitySeedScanMode = 'main' | 'fast' | 'wide'
export type Bip44DerivationPath = `m/44'/60'/0'/0/${number}`

export const getMaxIndexForScanMode = (scanMode: VanitySeedScanMode): number =>
  scanMode === 'wide' ? 99 : scanMode === 'fast' ? 19 : 0

export const getAddressesPerSeedForScanMode = (scanMode: VanitySeedScanMode): number =>
  getMaxIndexForScanMode(scanMode) + 1

export interface SeedCandidateHit {
  address: string
  mnemonic: string
  derivationPath: Bip44DerivationPath
  accountIndex: number
  matchedPattern: string
  matchedLabel?: string
  matchedPatternIds: string[]
  highlightRanges: Array<[number, number]>
}

export interface DerivedSeedAccount {
  address: string
  index: number
  path: Bip44DerivationPath
}

export const verifySeedMatchWithViem = (mnemonic: string, path: Bip44DerivationPath, expectedAddressLower: string): string => {
  const account = mnemonicToAccount(mnemonic, { path })
  if (account.address.toLowerCase() !== expectedAddressLower.toLowerCase()) {
    throw new Error(`Seed address mismatch: expected ${expectedAddressLower}, got ${account.address}`)
  }
  return account.address
}

const bytes32ToScalar = (b: Uint8Array, offset = 0): bigint => {
  let n = ZERO
  for (let i = offset; i < offset + 32; i += 1) n = (n << EIGHT) | BigInt(b[i])
  return n
}

export interface SeedDeriverState {
  hasher: ReusableKeccak256Pub64Hasher
  entropyBuf: Uint8Array
  entropyBuf32: Uint8Array
  data37: Uint8Array
}

export const createSeedDeriverState = (): SeedDeriverState => ({
  hasher: createReusableKeccak256Pub64Hasher(),
  entropyBuf: new Uint8Array(16),
  entropyBuf32: new Uint8Array(32),
  data37: new Uint8Array(37),
})

export const generateRandomMnemonic = (
  state: SeedDeriverState,
  wordCount: VanitySeedWordCount = VANITY_DEFAULT_SEED_WORD_COUNT,
): string => {
  const buf = wordCount === 24 ? state.entropyBuf32 : state.entropyBuf
  globalThis.crypto.getRandomValues(buf)
  return entropyToMnemonic(buf, wordlist)
}

export const generateRandom12WordMnemonic = (state: SeedDeriverState): string =>
  generateRandomMnemonic(state, 12)

export const deriveSeedFromMnemonic = async (mnemonic: string): Promise<Uint8Array> => {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return mnemonicToSeedSync(mnemonic, '')
  try {
    const pwBytes = TEXT_ENCODER.encode(mnemonic.normalize('NFKD'))
    const key = await subtle.importKey('raw', pwBytes, 'PBKDF2', false, ['deriveBits'])
    const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: MNEMONIC_SALT_BYTES, iterations: 2048, hash: 'SHA-512' }, key, 512)
    return new Uint8Array(bits)
  } catch {
    return mnemonicToSeedSync(mnemonic, '')
  }
}

export const deriveSeedBatchPipelined = async (
  batchSize: number,
  state: SeedDeriverState,
  wordCount: VanitySeedWordCount = VANITY_DEFAULT_SEED_WORD_COUNT,
): Promise<Array<{ mnemonic: string; seed64: Uint8Array }>> => {
  const mnemonics: string[] = new Array(batchSize)
  for (let i = 0; i < batchSize; i += 1) mnemonics[i] = generateRandomMnemonic(state, wordCount)
  const seeds = await Promise.all(mnemonics.map((m) => deriveSeedFromMnemonic(m)))
  return mnemonics.map((mnemonic, i) => ({ mnemonic, seed64: seeds[i] }))
}

const hashAffinePointToAddress = (pt: { x: bigint; y: bigint }, hasher: ReusableKeccak256Pub64Hasher): string => {
  writeFieldElementBytes32(hasher.inputBuffer64, 0, pt.x)
  writeFieldElementBytes32(hasher.inputBuffer64, 32, pt.y)
  const digest = hasher.hashInputBufferView()
  let hex = '0x'
  for (let i = 12; i < 32; i += 1) hex += digest[i].toString(16).padStart(2, '0')
  return hex
}

export const deriveSeedAccounts = (seed64: Uint8Array, maxIndex: number, state: SeedDeriverState): DerivedSeedAccount[] => {
  let node = hmac(sha512, BITCOIN_SEED_KEY, seed64)
  let priv = bytes32ToScalar(node, 0)
  let chainCode = node.subarray(32, 64)

  for (let h = 0; h < 3; h += 1) {
    state.data37[0] = 0
    writeFieldElementBytes32(state.data37, 1, priv)
    const idx = HARDENED_INDICES[h]
    state.data37[33] = (idx >>> 24) & 0xff
    state.data37[34] = (idx >>> 16) & 0xff
    state.data37[35] = (idx >>> 8) & 0xff
    state.data37[36] = idx & 0xff
    node = hmac(sha512, chainCode, state.data37)
    priv = (bytes32ToScalar(node, 0) + priv) % CURVE_N
    chainCode = node.subarray(32, 64)
  }

  // Derive m/44'/60'/0'/0 once per seed
  const acctPt = G.multiply(priv).toAffine()
  state.data37[0] = (acctPt.y & ONE) === ZERO ? 0x02 : 0x03
  writeFieldElementBytes32(state.data37, 1, acctPt.x)
  state.data37.fill(0, 33, 37)
  node = hmac(sha512, chainCode, state.data37)
  const parentPriv = (bytes32ToScalar(node, 0) + priv) % CURVE_N
  const parentCc = node.subarray(32, 64)
  const parentProj = G.multiply(parentPriv)
  const parentPt = parentProj.toAffine()

  state.data37[0] = (parentPt.y & ONE) === ZERO ? 0x02 : 0x03
  writeFieldElementBytes32(state.data37, 1, parentPt.x)
  state.data37[33] = 0
  state.data37[34] = 0

  // Derive children 0..maxIndex by HMAC plus point addition: P_i = P_parent + I_L * G
  const count = maxIndex + 1
  const childProjPoints = new Array<ReturnType<typeof G.multiply>>(count)
  for (let idx = 0; idx <= maxIndex; idx += 1) {
    state.data37[35] = (idx >>> 8) & 0xff
    state.data37[36] = idx & 0xff
    const childI = hmac(sha512, parentCc, state.data37)
    childProjPoints[idx] = parentProj.add(G.multiply(bytes32ToScalar(childI, 0)))
  }

  const affinePoints = secp256k1.ProjectivePoint.normalizeZ(childProjPoints)
  const results: DerivedSeedAccount[] = new Array(count)
  for (let idx = 0; idx <= maxIndex; idx += 1) {
    results[idx] = { address: hashAffinePointToAddress(affinePoints[idx].toAffine(), state.hasher), index: idx, path: `m/44'/60'/0'/0/${idx}` }
  }
  return results
}

export const scanMnemonicForPatterns = (mnemonic: string, seed64: Uint8Array, maxIndex: number, patterns: ActiveWorkerPattern[], state: SeedDeriverState): SeedCandidateHit | null => {
  const accounts = deriveSeedAccounts(seed64, maxIndex, state)
  for (const acct of accounts) {
    const body = acct.address.slice(2)
    const match = matchAddressAgainstRules(body, patterns, () => body)
    if (match) {
      const verified = verifySeedMatchWithViem(mnemonic, acct.path, acct.address)
      return {
        address: verified,
        mnemonic,
        derivationPath: acct.path,
        accountIndex: acct.index,
        matchedPattern: match.label,
        matchedPatternIds: match.matchedPatternIds,
        highlightRanges: match.highlightRanges,
        ...(match.customLabel ? { matchedLabel: match.customLabel } : {}),
      }
    }
  }
  return null
}
