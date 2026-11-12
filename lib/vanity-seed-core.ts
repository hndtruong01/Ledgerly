// lib/vanity-seed-core.ts — BIP-39 12-word seed generation, BIP-44 account derivation, and viem re-derivation verification
import { secp256k1 } from '@noble/curves/secp256k1'
import { hmac } from '@noble/hashes/hmac'
import { sha256, sha512 } from '@noble/hashes/sha2'
import { entropyToMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { mnemonicToAccount } from 'viem/accounts'
import { writeFieldElementBytes32 } from '@/lib/vanity-batch-affine'
import { createReusableKeccak256Pub64Hasher, type ReusableKeccak256Pub64Hasher } from '@/lib/vanity-keccak'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import type { ActiveWorkerPattern } from '@/lib/vanity'

const BITCOIN_SEED_KEY = new Uint8Array([66, 105, 116, 99, 111, 105, 110, 32, 115, 101, 101, 100])
const CURVE_N = secp256k1.CURVE.n
const HARDENED_INDICES: readonly number[] = [0x8000002c, 0x8000003c, 0x80000000]
const G = secp256k1.ProjectivePoint.BASE
const ZERO = BigInt(0)
const EIGHT = BigInt(8)

export const HARDHAT_TEST_MNEMONIC = 'test test test test test test test test test test test junk'

export type Bip44DerivationPath = `m/44'/60'/0'/0/${number}`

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

export const verifySeedMatchWithViem = (
  mnemonic: string,
  path: Bip44DerivationPath,
  expectedAddressLower: string
): string => {
  const account = mnemonicToAccount(mnemonic, { path })
  if (account.address.toLowerCase() !== expectedAddressLower.toLowerCase()) {
    throw new Error(`Seed address mismatch: expected ${expectedAddressLower}, got ${account.address}`)
  }
  return account.address
}

const bytes32ToScalar = (b: Uint8Array, offset = 0): bigint => {
  let n = ZERO
  for (let i = offset; i < offset + 32; i += 1) {
    n = (n << EIGHT) | BigInt(b[i])
  }
  return n
}

export interface SeedDeriverState {
  hasher: ReusableKeccak256Pub64Hasher
  entropyBuf: Uint8Array
  data37: Uint8Array
}

export const createSeedDeriverState = (): SeedDeriverState => ({
  hasher: createReusableKeccak256Pub64Hasher(),
  entropyBuf: new Uint8Array(16),
  data37: new Uint8Array(37),
})

export const deriveAddressForPrivateKey = (
  privScalar: bigint,
  state: SeedDeriverState
): string => {
  const pt = G.multiply(privScalar).toAffine()
  writeFieldElementBytes32(state.hasher.inputBuffer64, 0, pt.x)
  writeFieldElementBytes32(state.hasher.inputBuffer64, 32, pt.y)
  const digest = state.hasher.hashInputBufferView()
  let hex = '0x'
  for (let i = 12; i < 32; i += 1) {
    hex += digest[i].toString(16).padStart(2, '0')
  }
  return hex
}

export const deriveSeedAccounts = (
  seed64: Uint8Array,
  maxIndex: number,
  state: SeedDeriverState
): DerivedSeedAccount[] => {
  let master = hmac(sha512, BITCOIN_SEED_KEY, seed64)
  let priv = bytes32ToScalar(master, 0)
  let chainCode = master.subarray(32, 64)

  for (let h = 0; h < 3; h += 1) {
    state.data37[0] = 0
    writeFieldElementBytes32(state.data37, 1, priv)
    const idx = HARDENED_INDICES[h]
    state.data37[33] = (idx >>> 24) & 0xff
    state.data37[34] = (idx >>> 16) & 0xff
    state.data37[35] = (idx >>> 8) & 0xff
    state.data37[36] = idx & 0xff
    master = hmac(sha512, chainCode, state.data37)
    priv = (bytes32ToScalar(master, 0) + priv) % CURVE_N
    chainCode = master.subarray(32, 64)
  }

  const acctPt = G.multiply(priv).toAffine()
  state.data37[0] = (acctPt.y & BigInt(1)) === ZERO ? 0x02 : 0x03
  writeFieldElementBytes32(state.data37, 1, acctPt.x)
  state.data37[33] = 0
  state.data37[34] = 0
  state.data37[35] = 0
  state.data37[36] = 0
  master = hmac(sha512, chainCode, state.data37)
  const parentPriv = (bytes32ToScalar(master, 0) + priv) % CURVE_N
  const parentCc = master.subarray(32, 64)
  const parentPt = G.multiply(parentPriv).toAffine()
  state.data37[0] = (parentPt.y & BigInt(1)) === ZERO ? 0x02 : 0x03
  writeFieldElementBytes32(state.data37, 1, parentPt.x)
  state.data37[33] = 0
  state.data37[34] = 0
  state.data37[35] = 0

  const results: DerivedSeedAccount[] = []
  for (let idx = 0; idx <= maxIndex; idx += 1) {
    state.data37[36] = idx
    const childI = hmac(sha512, parentCc, state.data37)
    const childPriv = (bytes32ToScalar(childI, 0) + parentPriv) % CURVE_N
    const address = deriveAddressForPrivateKey(childPriv, state)
    results.push({
      address,
      index: idx,
      path: `m/44'/60'/0'/0/${idx}`,
    })
  }
  return results
}

export const scanMnemonicForPatterns = (
  mnemonic: string,
  seed64: Uint8Array,
  maxIndex: number,
  patterns: ActiveWorkerPattern[],
  state: SeedDeriverState
): SeedCandidateHit | null => {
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

export const generateRandom12WordMnemonic = (state: SeedDeriverState): string => {
  globalThis.crypto.getRandomValues(state.entropyBuf)
  return entropyToMnemonic(state.entropyBuf, wordlist)
}
