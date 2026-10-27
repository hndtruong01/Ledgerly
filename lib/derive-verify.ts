// lib/derive-verify.ts — Server-side address re-derivation and verification without leaking or printing secrets
import { privateKeyToAccount } from 'viem/accounts'
import { addressFromPrivateKeyBytes, decodeWif, deriveBitcoinFromMnemonic, hexToBytes, isValidWif, type BitcoinAddressType } from '@/lib/btc'
import { deriveSolanaFromMnemonic, isValidSolanaSecret, solanaAccountFromSecret } from '@/lib/chains/solana'
import { deriveTronFromMnemonic, tronAccountFromPrivateKeyHex } from '@/lib/chains/tron'
import { DEFAULT_DERIVATION_PATH, derive } from '@/lib/derive'
import type { ChainFamily } from '@/types/wallet'

export interface DeriveVerifyInput {
  secret: string
  type: 'seed' | 'key' | 'wif'
  expectedAddress: string
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  derivationPath?: string
}

export interface DeriveVerifyResult {
  matches: boolean
  mismatchReason?: string
}

export const rederiveAddressFromServerSecret = (
  secret: string,
  type: 'seed' | 'key' | 'wif',
  chainFamily: ChainFamily = 'evm',
  addressType: BitcoinAddressType = 'p2wpkh',
  derivationPath?: string
): string | null => {
  const cleanSecret = secret.trim()
  try {
    if (chainFamily === 'bitcoin') {
      if (type === 'seed') {
        const path = derivationPath || (addressType === 'p2tr' ? "m/86'/0'/0'/0/0" : addressType === 'p2pkh' ? "m/44'/0'/0'/0/0" : addressType === 'p2sh-p2wpkh' ? "m/49'/0'/0'/0/0" : "m/84'/0'/0'/0/0")
        return deriveBitcoinFromMnemonic(cleanSecret, { addressType, pathTemplate: path }).address
      }
      if (isValidWif(cleanSecret)) {
        const privBytes = decodeWif(cleanSecret)
        return addressFromPrivateKeyBytes(privBytes, addressType).address
      }
      const cleanHex = cleanSecret.toLowerCase().replace(/^0x/, '')
      if (/^[0-9a-f]{64}$/.test(cleanHex)) {
        return addressFromPrivateKeyBytes(hexToBytes(cleanHex), addressType).address
      }
      return null
    }

    if (chainFamily === 'solana') {
      if (type === 'seed') {
        return deriveSolanaFromMnemonic(cleanSecret, { path: derivationPath }).address
      }
      if (isValidSolanaSecret(cleanSecret)) {
        return solanaAccountFromSecret(cleanSecret).address
      }
      return null
    }

    if (chainFamily === 'tron') {
      if (type === 'seed') {
        return deriveTronFromMnemonic(cleanSecret, { path: derivationPath }).address
      }
      const cleanHex = cleanSecret.toLowerCase().replace(/^0x/, '')
      if (/^[0-9a-f]{64}$/.test(cleanHex)) {
        return tronAccountFromPrivateKeyHex(cleanHex).address
      }
      return null
    }

    // Default: EVM
    if (type === 'seed') {
      const path = derivationPath && /^m\/44'\/60'\/\d+'\/\d+(?:\/\d+)?$/.test(derivationPath) ? derivationPath : DEFAULT_DERIVATION_PATH
      return derive(cleanSecret, path)
    }

    const cleanHex = cleanSecret.toLowerCase().replace(/^0x/, '')
    if (/^[0-9a-f]{64}$/.test(cleanHex)) {
      const acc = privateKeyToAccount(`0x${cleanHex}` as `0x${string}`)
      return acc.address
    }
    return null
  } catch {
    return null
  }
}

export const verifySecretMatchesAddress = (input: DeriveVerifyInput): DeriveVerifyResult => {
  const derived = rederiveAddressFromServerSecret(
    input.secret,
    input.type,
    input.chainFamily ?? 'evm',
    input.addressType ?? 'p2wpkh',
    input.derivationPath
  )

  if (!derived) {
    return { matches: false, mismatchReason: 'Failed to derive address from provided secret format' }
  }

  const expected = input.expectedAddress.trim()
  const isEvm = (input.chainFamily ?? 'evm') === 'evm'
  const isMatch = isEvm ? derived.toLowerCase() === expected.toLowerCase() : derived === expected

  if (!isMatch) {
    return { matches: false, mismatchReason: 'Derived address does not match target wallet address' }
  }

  return { matches: true }
}
