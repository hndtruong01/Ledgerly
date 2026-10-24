// lib/secp256k1-key.ts — CSPRNG 32-byte secp256k1 private key sampling, scalar order validation, and viem address derivation
import { privateKeyToAccount } from 'viem/accounts'

export type BatchSecretType = 'seed' | 'private-key'

export const SECP256K1_ORDER = BigInt(
  '0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141'
)

export const RAW_PRIVATE_KEY_ENTROPY_BITS = 256

const bytesToHex = (bytes: Uint8Array): string => {
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

const ZERO = BigInt(0)

export const isValidSecp256k1Scalar = (rawHex: string): boolean => {
  const clean = rawHex.trim().toLowerCase().replace(/^0x/, '')
  if (!/^[0-9a-f]{64}$/.test(clean)) return false
  const scalar = BigInt(`0x${clean}`)
  return scalar > ZERO && scalar < SECP256K1_ORDER
}

export const deriveAddressFromPrivateKey = (privateKeyHex: string): string => {
  const clean = privateKeyHex.trim().toLowerCase().replace(/^0x/, '')
  if (!isValidSecp256k1Scalar(clean)) {
    throw new Error('Private key scalar must be 32 bytes in range [1, secp256k1_n - 1]')
  }
  const formattedKey = `0x${clean}` as `0x${string}`
  const account = privateKeyToAccount(formattedKey)
  return account.address
}

export const drawRandomSecp256k1PrivateKey = (): {
  privateKey: `0x${string}`
  address: string
  attempts: number
} => {
  const buf = new Uint8Array(32)
  let attempts = 0
  while (true) {
    attempts += 1
    crypto.getRandomValues(buf)
    const hex = bytesToHex(buf)
    const scalar = BigInt(`0x${hex}`)
    if (scalar === ZERO || scalar >= SECP256K1_ORDER) {
      continue
    }
    const privateKey = `0x${hex}` as `0x${string}`
    const account = privateKeyToAccount(privateKey)
    return { privateKey, address: account.address, attempts }
  }
}
