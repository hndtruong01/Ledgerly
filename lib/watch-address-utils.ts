// lib/watch-address-utils.ts — Checksum-aware EVM & Bitcoin (p2wpkh, p2tr, p2sh-p2wpkh, p2pkh) watch address validation and bulk/CSV parser
import { getAddress } from 'viem'
import { BITCOIN_ADDRESS_TYPE_LABELS, type BitcoinAddressType, detectBitcoinAddressType } from '@/lib/btc'
import { getChainRegistryEntry, normalizeChainId } from '@/lib/chains/registry'
import type { ChainFamily } from '@/types/wallet'

export const MAX_BULK_WATCH_LINES = 200

export type WatchAddressValidationStatus = 'valid' | 'duplicate' | 'invalid'

export interface WatchAddressValidationResult {
  status: WatchAddressValidationStatus
  normalizedAddress: string | null
  chainFamily: ChainFamily
  addressType?: BitcoinAddressType
  checksumDetail: 'verified-eip55' | 'normalized-eip55' | 'verified-bitcoin' | 'invalid'
  reason: string
}

export interface BulkWatchPreviewRow {
  lineNumber: number
  rawAddress: string
  normalizedAddress: string | null
  label: string
  tag: string
  chain: string
  chainFamily: ChainFamily
  addressType?: BitcoinAddressType
  status: WatchAddressValidationStatus
  reason: string
}

export interface BulkWatchParseSummary {
  rows: BulkWatchPreviewRow[]
  validCount: number
  duplicateCount: number
  invalidCount: number
  truncatedCount: number
}

const HEX_40_REGEX = /^0x[a-fA-F0-9]{40}$/

export const validateWatchBitcoinAddress = (
  rawAddress: string,
  existingKeysLower: ReadonlySet<string>
): WatchAddressValidationResult => {
  const trimmed = rawAddress.trim()
  if (!trimmed) {
    return { status: 'invalid', normalizedAddress: null, chainFamily: 'bitcoin', checksumDetail: 'invalid', reason: 'Empty Bitcoin address' }
  }
  const btcType = detectBitcoinAddressType(trimmed)
  if (!btcType) {
    return {
      status: 'invalid',
      normalizedAddress: null,
      chainFamily: 'bitcoin',
      checksumDetail: 'invalid',
      reason: 'Invalid Bitcoin address or checksum (expected bc1q, bc1p, 3..., or 1...)',
    }
  }
  const normalized = trimmed.toLowerCase().startsWith('bc1') ? trimmed.toLowerCase() : trimmed
  const lookupKey = `bitcoin:${normalized.toLowerCase()}`
  if (existingKeysLower.has(lookupKey)) {
    return {
      status: 'duplicate',
      normalizedAddress: normalized,
      chainFamily: 'bitcoin',
      addressType: btcType,
      checksumDetail: 'verified-bitcoin',
      reason: `Duplicate Bitcoin address (${btcType})`,
    }
  }
  return {
    status: 'valid',
    normalizedAddress: normalized,
    chainFamily: 'bitcoin',
    addressType: btcType,
    checksumDetail: 'verified-bitcoin',
    reason: `Valid ${BITCOIN_ADDRESS_TYPE_LABELS[btcType]} (${btcType})`,
  }
}

export const validateWatchEvmAddress = (
  rawAddress: string,
  chain: string,
  existingKeysLower: ReadonlySet<string>
): WatchAddressValidationResult => {
  const trimmed = rawAddress.trim()
  const normChain = normalizeChainId(chain)
  const regEntry = getChainRegistryEntry(normChain)
  if (!trimmed) {
    return { status: 'invalid', normalizedAddress: null, chainFamily: regEntry.family, checksumDetail: 'invalid', reason: 'Empty address' }
  }
  if (regEntry.family === 'bitcoin') {
    return validateWatchBitcoinAddress(trimmed, existingKeysLower)
  }
  if (regEntry.family === 'solana' || regEntry.family === 'tron') {
    if (!regEntry.validateAddress(trimmed)) {
      return { status: 'invalid', normalizedAddress: null, chainFamily: regEntry.family, checksumDetail: 'invalid', reason: `Invalid ${regEntry.name} address` }
    }
    const lookupKey = `${regEntry.id}:${trimmed.toLowerCase()}`
    if (existingKeysLower.has(lookupKey)) {
      return { status: 'duplicate', normalizedAddress: trimmed, chainFamily: regEntry.family, checksumDetail: 'verified-eip55', reason: `Duplicate ${regEntry.name} address` }
    }
    return { status: 'valid', normalizedAddress: trimmed, chainFamily: regEntry.family, checksumDetail: 'verified-eip55', reason: `Valid ${regEntry.name} Base58 address` }
  }
  if (!HEX_40_REGEX.test(trimmed)) {
    return {
      status: 'invalid',
      normalizedAddress: null,
      chainFamily: 'evm',
      checksumDetail: 'invalid',
      reason: 'Must be 0x followed by 40 hex characters',
    }
  }

  const body = trimmed.slice(2)
  const isMixedCase = /[a-f]/.test(body) && /[A-F]/.test(body)

  let canonicalEip55: string
  try {
    canonicalEip55 = getAddress(trimmed.toLowerCase())
  } catch {
    return { status: 'invalid', normalizedAddress: null, chainFamily: 'evm', checksumDetail: 'invalid', reason: 'Failed EVM address parsing' }
  }

  if (isMixedCase && trimmed !== canonicalEip55) {
    return {
      status: 'invalid',
      normalizedAddress: null,
      chainFamily: 'evm',
      checksumDetail: 'invalid',
      reason: 'EIP-55 mixed-case checksum mismatch',
    }
  }

  const lookupKey = `${chain.trim().toLowerCase()}:${canonicalEip55.toLowerCase()}`
  if (existingKeysLower.has(lookupKey)) {
    return {
      status: 'duplicate',
      normalizedAddress: canonicalEip55,
      chainFamily: 'evm',
      checksumDetail: isMixedCase ? 'verified-eip55' : 'normalized-eip55',
      reason: `Duplicate address on ${chain}`,
    }
  }

  return {
    status: 'valid',
    normalizedAddress: canonicalEip55,
    chainFamily: 'evm',
    checksumDetail: isMixedCase ? 'verified-eip55' : 'normalized-eip55',
    reason: isMixedCase ? 'Valid EIP-55 checksum' : 'Valid (normalized to EIP-55)',
  }
}

const isHeaderLine = (cols: string[]): boolean => {
  const first = (cols[0] ?? '').trim().toLowerCase()
  const second = (cols[1] ?? '').trim().toLowerCase()
  return (first === 'address' || first === 'label' || first === 'wallet') && !first.startsWith('0x') && !second.startsWith('0x')
}

export const parseBulkWatchAddresses = (params: {
  rawText: string
  defaultChain: string
  defaultLabelPrefix: string
  defaultTag: string
  existingKeysLower: ReadonlySet<string>
}): BulkWatchParseSummary => {
  const { rawText, defaultChain, defaultLabelPrefix, defaultTag, existingKeysLower } = params
  const nonEmptyLines = rawText.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0)
  if (nonEmptyLines.length === 0) {
    return { rows: [], validCount: 0, duplicateCount: 0, invalidCount: 0, truncatedCount: 0 }
  }

  const firstCols = nonEmptyLines[0].split(/[,\t;]/).map((c) => c.trim().replace(/^["']|["']$/g, ''))
  const dataLines = isHeaderLine(firstCols) ? nonEmptyLines.slice(1) : nonEmptyLines
  const truncatedCount = Math.max(0, dataLines.length - MAX_BULK_WATCH_LINES)
  const cappedLines = dataLines.slice(0, MAX_BULK_WATCH_LINES)

  const seenKeys = new Set<string>(existingKeysLower)
  const cleanPrefix = defaultLabelPrefix.trim() || 'Watch-'
  const cleanDefaultTag = defaultTag.trim() || 'Watch'
  const cleanDefaultChain = defaultChain.trim().toLowerCase() || 'ethereum'

  const rows: BulkWatchPreviewRow[] = []
  let validCount = 0, duplicateCount = 0, invalidCount = 0

  cappedLines.forEach((line, idx) => {
    const cols = line.split(/[,\t;]/).map((c) => c.trim().replace(/^["']|["']$/g, ''))
    const addrColIndex = cols.findIndex((c) => c.startsWith('0x') || c.startsWith('0X') || detectBitcoinAddressType(c) !== null)
    const rawAddress = addrColIndex >= 0 ? cols[addrColIndex] : cols[0] ?? ''
    const otherCols = cols.filter((_, i) => i !== (addrColIndex >= 0 ? addrColIndex : 0))
    const rowLabel = otherCols[0]?.trim() || `${cleanPrefix}${idx + 1}`
    const rowTag = otherCols[1]?.trim() || cleanDefaultTag
    const isAutoBtc = detectBitcoinAddressType(rawAddress) !== null
    const rowChain = isAutoBtc ? 'bitcoin' : (otherCols[2]?.trim() || cleanDefaultChain).toLowerCase()

    const check = validateWatchEvmAddress(rawAddress, rowChain, seenKeys)
    if (check.status === 'valid' && check.normalizedAddress) {
      seenKeys.add(`${rowChain}:${check.normalizedAddress.toLowerCase()}`)
      validCount += 1
    } else if (check.status === 'duplicate') {
      duplicateCount += 1
    } else {
      invalidCount += 1
    }

    rows.push({
      lineNumber: idx + 1,
      rawAddress,
      normalizedAddress: check.normalizedAddress,
      label: rowLabel,
      tag: rowTag,
      chain: rowChain,
      chainFamily: check.chainFamily,
      ...(check.addressType ? { addressType: check.addressType } : {}),
      status: check.status,
      reason: check.reason,
    })
  })

  return { rows, validCount, duplicateCount, invalidCount, truncatedCount }
}
