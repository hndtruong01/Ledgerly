// lib/btc.ts — Bitcoin key derivation, WIF encoding/decoding, and address validation using @scure/bip32 and @scure/btc-signer

import { HDKey } from '@scure/bip32'
import * as btc from '@scure/btc-signer'
import { secp256k1 } from '@noble/curves/secp256k1'
import { mnemonicToSeedSync } from '@scure/bip39'

export type BitcoinAddressType = 'p2wpkh' | 'p2tr' | 'p2sh-p2wpkh' | 'p2pkh'

export interface DerivedBitcoinAccount {
  address: string
  addressType: BitcoinAddressType
  derivationPath: string
  wif: string
  publicKeyHex: string
}

export const BITCOIN_ADDRESS_TYPE_LABELS: Record<BitcoinAddressType, string> = {
  p2wpkh: 'Native SegWit (bc1q)',
  p2tr: 'Taproot (bc1p)',
  'p2sh-p2wpkh': 'Nested SegWit (3...)',
  p2pkh: 'Legacy (1...)',
}

export const BITCOIN_DEFAULT_PATHS: Record<BitcoinAddressType, string> = {
  p2wpkh: "m/84'/0'/0'/0/{index}",
  p2tr: "m/86'/0'/0'/0/{index}",
  'p2sh-p2wpkh': "m/49'/0'/0'/0/{index}",
  p2pkh: "m/44'/0'/0'/0/{index}",
}

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

export const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.trim().replace(/^0x/i, '')
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('Invalid hex string')
  }
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export const encodeWif = (privateKeyBytes: Uint8Array): string => {
  if (privateKeyBytes.length !== 32) {
    throw new Error('Private key must be exactly 32 bytes')
  }
  return btc.WIF(btc.NETWORK).encode(privateKeyBytes)
}

export const decodeWif = (wif: string): Uint8Array => {
  const trimmed = wif.trim()
  const decoded = btc.WIF(btc.NETWORK).decode(trimmed)
  if (decoded.length !== 32) {
    throw new Error('Decoded WIF key is not 32 bytes')
  }
  return decoded
}

export const isValidWif = (wif: string): boolean => {
  try {
    decodeWif(wif)
    return true
  } catch {
    return false
  }
}

export const addressFromPublicKey = (
  compressedPubKey: Uint8Array,
  addressType: BitcoinAddressType = 'p2wpkh'
): string => {
  if (compressedPubKey.length !== 33) {
    throw new Error('Expected 33-byte compressed public key')
  }
  if (addressType === 'p2wpkh') {
    const out = btc.p2wpkh(compressedPubKey, btc.NETWORK)
    if (!out.address) throw new Error('Failed to derive p2wpkh address')
    return out.address
  }
  if (addressType === 'p2tr') {
    const xOnlyPubKey = compressedPubKey.slice(1, 33)
    const out = btc.p2tr(xOnlyPubKey, undefined, btc.NETWORK)
    if (!out.address) throw new Error('Failed to derive p2tr address')
    return out.address
  }
  if (addressType === 'p2sh-p2wpkh') {
    const inner = btc.p2wpkh(compressedPubKey, btc.NETWORK)
    const out = btc.p2sh(inner, btc.NETWORK)
    if (!out.address) throw new Error('Failed to derive p2sh-p2wpkh address')
    return out.address
  }
  const out = btc.p2pkh(compressedPubKey, btc.NETWORK)
  if (!out.address) throw new Error('Failed to derive p2pkh address')
  return out.address
}

export const addressFromPrivateKeyBytes = (
  privateKeyBytes: Uint8Array,
  addressType: BitcoinAddressType = 'p2wpkh'
): { address: string; wif: string; publicKeyHex: string } => {
  if (privateKeyBytes.length !== 32) {
    throw new Error('Private key must be 32 bytes')
  }
  const compressedPubKey = secp256k1.getPublicKey(privateKeyBytes, true)
  const address = addressFromPublicKey(compressedPubKey, addressType)
  const wif = encodeWif(privateKeyBytes)
  return {
    address,
    wif,
    publicKeyHex: bytesToHex(compressedPubKey),
  }
}

export const deriveBitcoinFromMnemonic = (
  mnemonic: string,
  options?: {
    addressType?: BitcoinAddressType
    pathTemplate?: string
    index?: number
    passphrase?: string
  }
): DerivedBitcoinAccount => {
  const addressType = options?.addressType ?? 'p2wpkh'
  const index = options?.index ?? 0
  const template = options?.pathTemplate ?? BITCOIN_DEFAULT_PATHS[addressType]
  const derivationPath = template.replace('{index}', String(index))
  const seed = mnemonicToSeedSync(mnemonic.trim(), options?.passphrase ?? '')
  const master = HDKey.fromMasterSeed(seed)
  const child = master.derive(derivationPath)
  if (!child.privateKey || !child.publicKey) {
    throw new Error('Failed to derive Bitcoin child key')
  }
  const address = addressFromPublicKey(child.publicKey, addressType)
  const wif = encodeWif(child.privateKey)
  return {
    address,
    addressType,
    derivationPath,
    wif,
    publicKeyHex: bytesToHex(child.publicKey),
  }
}

export const detectBitcoinAddressType = (
  address: string
): BitcoinAddressType | null => {
  const trimmed = address.trim()
  if (!trimmed) return null
  try {
    const decoded = btc.Address(btc.NETWORK).decode(trimmed)
    if (decoded.type === 'wpkh') return 'p2wpkh'
    if (decoded.type === 'tr') return 'p2tr'
    if (decoded.type === 'sh') return 'p2sh-p2wpkh'
    if (decoded.type === 'pkh') return 'p2pkh'
    return null
  } catch {
    return null
  }
}

export const isValidBitcoinAddress = (address: string): boolean => {
  const trimmed = address.trim()
  if (!trimmed) return false
  try {
    const decoded = btc.Address(btc.NETWORK).decode(trimmed)
    return (
      decoded.type === 'wpkh' ||
      decoded.type === 'wsh' ||
      decoded.type === 'tr' ||
      decoded.type === 'sh' ||
      decoded.type === 'pkh'
    )
  } catch {
    return false
  }
}
