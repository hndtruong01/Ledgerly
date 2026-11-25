// lib/chains/sui-aptos.ts — Lightweight Ed25519 key/address derivation and SIP-15 Bech32 (suiprivkey1...) codec for Sui & Aptos
import { ed25519 } from '@noble/curves/ed25519'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha512'
import { sha3_256 } from '@noble/hashes/sha3'
import { blake2b } from '@noble/hashes/blake2b'
import { bech32 } from '@scure/base'

export const SUI_DEFAULT_PATH = "m/44'/784'/0'/0'/0'"
export const APTOS_DEFAULT_PATH = "m/44'/637'/0'/0'/0'"
export const SUI_PRIVKEY_HRP = 'suiprivkey'

const HARDENED_OFFSET = 0x80000000
const ED25519_SEED_TAG = new TextEncoder().encode('ed25519 seed')
const HEX_TABLE: readonly string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

const bytesToHex = (bytes: Uint8Array): string => {
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) out += HEX_TABLE[bytes[i]]
  return out
}

const hexToBytes32 = (raw: string): Uint8Array => {
  const clean = raw.trim().replace(/^0x/i, '')
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) throw new Error('Expected 32-byte (64-hex) Ed25519 private key')
  const out = new Uint8Array(32)
  for (let i = 0; i < 32; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

export const deriveSlip0010Ed25519Key = (masterSeed: Uint8Array, path: string): Uint8Array => {
  const segments = path.replace(/^m\//, '').split('/').filter(Boolean)
  let digest = hmac(sha512, ED25519_SEED_TAG, masterSeed)
  let key = digest.slice(0, 32)
  let chainCode = digest.slice(32, 64)
  for (const seg of segments) {
    const num = parseInt(seg.endsWith("'") ? seg.slice(0, -1) : seg, 10)
    const index = (num + HARDENED_OFFSET) >>> 0
    const data = new Uint8Array(37)
    data[0] = 0x00
    data.set(key, 1)
    data[33] = (index >>> 24) & 0xff
    data[34] = (index >>> 16) & 0xff
    data[35] = (index >>> 8) & 0xff
    data[36] = index & 0xff
    digest = hmac(sha512, chainCode, data)
    key = digest.slice(0, 32)
    chainCode = digest.slice(32, 64)
  }
  return key
}

export const encodeSuiPrivateKeyBech32 = (privKey32: Uint8Array): string => {
  if (privKey32.length !== 32) throw new Error('Sui Ed25519 private key must be 32 bytes')
  const payload = new Uint8Array(33)
  payload[0] = 0x00 // Ed25519 signature scheme flag (SIP-15)
  payload.set(privKey32, 1)
  return bech32.encode(SUI_PRIVKEY_HRP, bech32.toWords(payload))
}

const isBech32Payload = (v: string): v is `${string}1${string}` => v.includes('1')

export const decodeSuiPrivateKey = (raw: string): Uint8Array => {
  const clean = raw.trim()
  const lower = clean.toLowerCase()
  if (lower.startsWith(`${SUI_PRIVKEY_HRP}1`) && isBech32Payload(lower)) {
    const decoded = bech32.decode(lower)
    if (decoded.prefix !== SUI_PRIVKEY_HRP) throw new Error('Invalid Sui private key prefix')
    const bytes = bech32.fromWords(decoded.words)
    if (bytes.length !== 33 || bytes[0] !== 0x00) throw new Error('Unsupported or invalid Sui Ed25519 Bech32 key')
    return new Uint8Array(bytes.slice(1))
  }
  return hexToBytes32(clean)
}

export const deriveSuiAddressFromPublicKey = (pubKey32: Uint8Array): string => {
  const authData = new Uint8Array(33)
  authData[0] = 0x00
  authData.set(pubKey32.subarray(0, 32), 1)
  return `0x${bytesToHex(blake2b(authData, { dkLen: 32 }))}`
}

export const deriveAptosAddressFromPubKey = (pubKey32: Uint8Array): string => {
  const authData = new Uint8Array(33)
  authData.set(pubKey32.subarray(0, 32), 0)
  authData[32] = 0x00
  return `0x${bytesToHex(sha3_256(authData))}`
}

export const suiAccountFromPrivateKeyBytes = (
  privKey32: Uint8Array,
  path: string = 'key/sui-ed25519'
): { address: string; secretHex: string; privateKeyExport: string; path: string; publicKeyHex: string } => {
  if (privKey32.length !== 32) throw new Error('Sui private key must be 32 bytes')
  const pubKey = ed25519.getPublicKey(privKey32)
  return {
    address: deriveSuiAddressFromPublicKey(pubKey),
    secretHex: bytesToHex(privKey32),
    privateKeyExport: encodeSuiPrivateKeyBech32(privKey32),
    path,
    publicKeyHex: bytesToHex(pubKey),
  }
}

export const aptosAccountFromPrivateKeyBytes = (
  privKey32: Uint8Array,
  path: string = 'key/aptos-ed25519'
): { address: string; secretHex: string; privateKeyExport: string; path: string; publicKeyHex: string } => {
  if (privKey32.length !== 32) throw new Error('Aptos private key must be 32 bytes')
  const pubKey = ed25519.getPublicKey(privKey32)
  const secretHex = bytesToHex(privKey32)
  return {
    address: deriveAptosAddressFromPubKey(pubKey),
    secretHex,
    privateKeyExport: `ed25519-priv-0x${secretHex}`,
    path,
    publicKeyHex: bytesToHex(pubKey),
  }
}
