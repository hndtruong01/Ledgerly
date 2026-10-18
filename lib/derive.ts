// lib/derive.ts — Deterministic EVM address and indexed batch derivation from BIP-39 mnemonic

import { mnemonicToAccount } from 'viem/accounts'
import { inspectPhraseDetailed, normalizeMnemonic, validate } from '@/lib/bip39'
import type {
  DerivedIndexedAddress,
  DerivedWalletPreview,
} from '@/types/wallet'

export const DEFAULT_DERIVATION_PATH = "m/44'/60'/0'/0/0"
export const DEFAULT_PATH_TEMPLATE = "m/44'/60'/0'/0/{index}"

export const isValidDerivationPath = (path: string): boolean => {
  const trimmed: string = path.trim()
  return /^m\/44'\/60'\/\d+'\/\d+\/\d+$/.test(trimmed)
}

export const resolvePathFromTemplate = (
  template: string,
  index: number
): string => {
  const trimmed: string = template.trim() || DEFAULT_PATH_TEMPLATE
  if (trimmed.includes('{index}')) {
    return trimmed.replace('{index}', String(index))
  }
  const parts: string[] = trimmed.split('/')
  if (parts.length >= 6 && /^\d+$/.test(parts[parts.length - 1])) {
    parts[parts.length - 1] = String(index)
    return parts.join('/')
  }
  return `${trimmed.replace(/\/+$/, '')}/${index}`
}

export const isValidPathTemplate = (template: string): boolean => {
  const samplePath: string = resolvePathFromTemplate(template, 0)
  return isValidDerivationPath(samplePath)
}

const isChecksumValidAnyLanguage = (normalizedMnemonic: string): boolean => {
  if (validate(normalizedMnemonic)) {
    return true
  }
  return inspectPhraseDetailed(normalizedMnemonic).checksumValid
}

export const derive = (
  mnemonic: string,
  path: string = DEFAULT_DERIVATION_PATH
): string => {
  const normalizedMnemonic: string = normalizeMnemonic(mnemonic)
  const normalizedPath: string = path.trim() || DEFAULT_DERIVATION_PATH

  if (!isChecksumValidAnyLanguage(normalizedMnemonic)) {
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

export const deriveAddressBatch = (params: {
  mnemonic: string
  pathTemplate?: string
  startIndex?: number
  count: number
}): DerivedIndexedAddress[] => {
  const normalizedMnemonic: string = normalizeMnemonic(params.mnemonic)
  if (!isChecksumValidAnyLanguage(normalizedMnemonic)) {
    throw new Error('Invalid BIP-39 mnemonic phrase')
  }

  const template: string =
    params.pathTemplate?.trim() || DEFAULT_PATH_TEMPLATE
  if (!isValidPathTemplate(template)) {
    throw new Error(
      "Invalid path template. Use m/44'/60'/0'/0/{index} or a standard BIP-44 EVM path."
    )
  }

  const start: number = Math.max(0, params.startIndex ?? 0)
  const results: DerivedIndexedAddress[] = []

  for (let i = 0; i < params.count; i += 1) {
    const currentIndex: number = start + i
    const resolvedPath: string = resolvePathFromTemplate(template, currentIndex)
    const account = mnemonicToAccount(normalizedMnemonic, {
      path: resolvedPath as `m/44'/60'/${string}`,
    })
    results.push({
      index: currentIndex,
      address: account.address,
      path: resolvedPath,
    })
  }

  return results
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
