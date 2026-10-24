// lib/derive.ts — Deterministic EVM address, preset path templates, and next-index derivation from BIP-39 mnemonic
import { mnemonicToSeedSync } from '@scure/bip39'
import { HDKey, hdKeyToAccount, mnemonicToAccount } from 'viem/accounts'
import { inspectPhraseDetailed, normalizeMnemonic, validate } from '@/lib/bip39'
import type { DerivedWalletPreview } from '@/types/wallet'

export const DEFAULT_DERIVATION_PATH = "m/44'/60'/0'/0/0"
export const DEFAULT_PATH_TEMPLATE = "m/44'/60'/0'/0/{i}"

export type DerivationPresetId = 'metamask' | 'ledger-live' | 'legacy'

export interface DerivationPathPreset {
  id: DerivationPresetId
  label: string
  template: string
  description: string
}

export const DERIVATION_PATH_PRESETS: readonly DerivationPathPreset[] = [
  {
    id: 'metamask',
    label: "MetaMask (m/44'/60'/0'/0/{i})",
    template: "m/44'/60'/0'/0/{i}",
    description: 'BIP-44 standard external address index',
  },
  {
    id: 'ledger-live',
    label: "Ledger Live (m/44'/60'/{i}'/0/0)",
    template: "m/44'/60'/{i}'/0/0",
    description: 'Hardened account index per address',
  },
  {
    id: 'legacy',
    label: "Legacy / MEW (m/44'/60'/0'/{i})",
    template: "m/44'/60'/0'/{i}",
    description: '4-level legacy Ethereum derivation',
  },
]

export const isValidDerivationPath = (path: string): boolean => {
  const trimmed: string = path.trim()
  return /^m\/44'\/60'\/\d+'\/\d+(?:\/\d+)?$/.test(trimmed)
}

export const resolvePathFromTemplate = (
  template: string,
  index: number
): string => {
  const trimmed: string = template.trim() || DEFAULT_PATH_TEMPLATE
  if (trimmed.includes('{i}')) {
    return trimmed.replace(/\{i\}/g, String(index))
  }
  if (trimmed.includes('{index}')) {
    return trimmed.replace(/\{index\}/g, String(index))
  }
  const parts: string[] = trimmed.split('/')
  if (parts.length >= 5 && /^\d+$/.test(parts[parts.length - 1])) {
    parts[parts.length - 1] = String(index)
    return parts.join('/')
  }
  return `${trimmed.replace(/\/+$/, '')}/${index}`
}

export const extractTemplateAndIndex = (
  savedPath: string
): { template: string; currentIndex: number } => {
  const trimmed = savedPath.trim() || DEFAULT_DERIVATION_PATH
  if (trimmed.includes('{i}') || trimmed.includes('{index}')) {
    return { template: trimmed, currentIndex: 0 }
  }
  const parts = trimmed.split('/')
  if (
    parts.length === 6 &&
    parts[4] === '0' &&
    parts[5] === '0' &&
    /^[1-9]\d*'$/.test(parts[3] ?? '')
  ) {
    const idx = parseInt((parts[3] ?? '0').replace(/'$/, ''), 10) || 0
    return { template: "m/44'/60'/{i}'/0/0", currentIndex: idx }
  }
  if (parts.length >= 5 && /^\d+$/.test(parts[parts.length - 1] ?? '')) {
    const idx = parseInt(parts[parts.length - 1] ?? '0', 10) || 0
    parts[parts.length - 1] = '{i}'
    return { template: parts.join('/'), currentIndex: idx }
  }
  return { template: DEFAULT_PATH_TEMPLATE, currentIndex: 0 }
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
  path: string = DEFAULT_DERIVATION_PATH,
  passphrase?: string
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
    passphrase: passphrase || undefined,
  })

  return account.address
}

export const deriveNextIndexedWallet = (params: {
  mnemonic: string
  currentPath: string
  existingPaths?: string[]
  passphrase?: string
}): { index: number; path: string; address: string } => {
  const { template, currentIndex } = extractTemplateAndIndex(params.currentPath)
  const existingSet = new Set(
    (params.existingPaths ?? []).map((p) => p.trim())
  )
  let nextIndex = currentIndex + 1
  while (
    existingSet.has(resolvePathFromTemplate(template, nextIndex)) &&
    nextIndex < 10_000
  ) {
    nextIndex += 1
  }
  const path = resolvePathFromTemplate(template, nextIndex)
  const address = derive(params.mnemonic, path, params.passphrase)
  return { index: nextIndex, path, address }
}

export const matchTargetAcrossIndexRange = (params: {
  mnemonic: string
  targetAddressLower: string
  pathTemplate: string
  indexFrom: number
  indexTo: number
  passphrase?: string
}): { address: string; path: string; index: number } | null => {
  const seed = mnemonicToSeedSync(params.mnemonic, params.passphrase || '')
  const hdKey = HDKey.fromMasterSeed(seed)
  const start = Math.max(0, Math.min(20, params.indexFrom))
  const end = Math.max(start, Math.min(20, params.indexTo))

  for (let idx = start; idx <= end; idx += 1) {
    const resolvedPath = resolvePathFromTemplate(params.pathTemplate, idx)
    const account = hdKeyToAccount(hdKey, {
      path: resolvedPath as `m/44'/60'/${string}`,
    })
    if (account.address.toLowerCase() === params.targetAddressLower) {
      return {
        address: account.address,
        path: resolvedPath,
        index: idx,
      }
    }
  }
  return null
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
