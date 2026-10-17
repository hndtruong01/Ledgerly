// lib/derive.ts — EVM address derivation from BIP-39 mnemonic and HD path via viem

import { mnemonicToAccount } from 'viem/accounts'
import { normalizeMnemonic, validate } from '@/lib/bip39'
import type { DerivedWalletPreview } from '@/types/wallet'

export const DEFAULT_DERIVATION_PATH = "m/44'/60'/0'/0/0"

export const isValidDerivationPath = (path: string): boolean => {
  const trimmed: string = path.trim()
  return /^m\/44'\/60'\/\d+'\/\d+\/\d+$/.test(trimmed)
}

export const derive = (
  mnemonic: string,
  path: string = DEFAULT_DERIVATION_PATH
): string => {
  const normalizedMnemonic: string = normalizeMnemonic(mnemonic)
  const normalizedPath: string = path.trim() || DEFAULT_DERIVATION_PATH

  if (!validate(normalizedMnemonic)) {
    throw new Error('Invalid BIP-39 mnemonic phrase')
  }

  if (!isValidDerivationPath(normalizedPath)) {
    throw new Error(
      "Invalid EVM derivation path. Expected format m/44'/60'/account'/change/index"
    )
  }

  const account = mnemonicToAccount(normalizedMnemonic, {
    path: normalizedPath as `m/44'/60'/${string}`,
  })

  return account.address
}

export const previewDerivation = (
  mnemonic: string,
  path: string = DEFAULT_DERIVATION_PATH
): DerivedWalletPreview => {
  const normalizedPath: string = path.trim() || DEFAULT_DERIVATION_PATH
  try {
    const address: string = derive(mnemonic, normalizedPath)
    return {
      address,
      derivationPath: normalizedPath,
      isValid: true,
      error: null,
    }
  } catch (err: unknown) {
    const message: string =
      err instanceof Error ? err.message : 'Unable to derive EVM address'
    return {
      address: '',
      derivationPath: normalizedPath,
      isValid: false,
      error: message,
    }
  }
}
