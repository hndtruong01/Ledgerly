// lib/watch-address-utils.ts — Checksum-aware EVM address validation, per-chain duplicate detection, and bulk/CSV parser (max 200 lines)
import { getAddress } from 'viem'

export const MAX_BULK_WATCH_LINES = 200

export type WatchAddressValidationStatus = 'valid' | 'duplicate' | 'invalid'

export interface WatchAddressValidationResult {
  status: WatchAddressValidationStatus
  normalizedAddress: string | null
  checksumDetail: 'verified-eip55' | 'normalized-eip55' | 'invalid'
  reason: string
}

export interface BulkWatchPreviewRow {
  lineNumber: number
  rawAddress: string
  normalizedAddress: string | null
  label: string
  tag: string
  chain: string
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

export const validateWatchEvmAddress = (
  rawAddress: string,
  chain: string,
  existingKeysLower: ReadonlySet<string>
): WatchAddressValidationResult => {
  const trimmed = rawAddress.trim()
  if (!trimmed) {
    return { status: 'invalid', normalizedAddress: null, checksumDetail: 'invalid', reason: 'Empty address' }
  }
  if (!HEX_40_REGEX.test(trimmed)) {
    return {
      status: 'invalid',
      normalizedAddress: null,
      checksumDetail: 'invalid',
      reason: 'Must be 0x followed by 40 hex characters',
    }
  }

  const body = trimmed.slice(2)
  const hasLower = /[a-f]/.test(body)
  const hasUpper = /[A-F]/.test(body)
  const isMixedCase = hasLower && hasUpper

  let canonicalEip55: string
  try {
    canonicalEip55 = getAddress(trimmed.toLowerCase())
  } catch {
    return { status: 'invalid', normalizedAddress: null, checksumDetail: 'invalid', reason: 'Failed EVM address parsing' }
  }

  if (isMixedCase && trimmed !== canonicalEip55) {
    return {
      status: 'invalid',
      normalizedAddress: null,
      checksumDetail: 'invalid',
      reason: 'EIP-55 mixed-case checksum mismatch',
    }
  }

  const lookupKey = `${chain.trim().toLowerCase()}:${canonicalEip55.toLowerCase()}`
  if (existingKeysLower.has(lookupKey)) {
    return {
      status: 'duplicate',
      normalizedAddress: canonicalEip55,
      checksumDetail: isMixedCase ? 'verified-eip55' : 'normalized-eip55',
      reason: `Duplicate address on ${chain}`,
    }
  }

  return {
    status: 'valid',
    normalizedAddress: canonicalEip55,
    checksumDetail: isMixedCase ? 'verified-eip55' : 'normalized-eip55',
    reason: isMixedCase ? 'Valid EIP-55 checksum' : 'Valid (normalized to EIP-55)',
  }
}

const isHeaderLine = (cols: string[]): boolean => {
  const first = (cols[0] ?? '').trim().toLowerCase()
  const second = (cols[1] ?? '').trim().toLowerCase()
  return (
    (first === 'address' || first === 'label' || first === 'wallet') &&
    !first.startsWith('0x') &&
    !second.startsWith('0x')
  )
}

export const parseBulkWatchAddresses = (params: {
  rawText: string
  defaultChain: string
  defaultLabelPrefix: string
  defaultTag: string
  existingKeysLower: ReadonlySet<string>
}): BulkWatchParseSummary => {
  const { rawText, defaultChain, defaultLabelPrefix, defaultTag, existingKeysLower } = params
  const nonEmptyLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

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
  let validCount = 0
  let duplicateCount = 0
  let invalidCount = 0

  cappedLines.forEach((line, idx) => {
    const cols = line.split(/[,\t;]/).map((c) => c.trim().replace(/^["']|["']$/g, ''))
    const addrColIndex = cols.findIndex((c) => c.startsWith('0x') || c.startsWith('0X'))
    const rawAddress = addrColIndex >= 0 ? cols[addrColIndex] : cols[0] ?? ''

    const otherCols = cols.filter((_, i) => i !== (addrColIndex >= 0 ? addrColIndex : 0))
    const rowLabel = otherCols[0]?.trim() || `${cleanPrefix}${idx + 1}`
    const rowTag = otherCols[1]?.trim() || cleanDefaultTag
    const rowChain = (otherCols[2]?.trim() || cleanDefaultChain).toLowerCase()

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
      status: check.status,
      reason: check.reason,
    })
  })

  return { rows, validCount, duplicateCount, invalidCount, truncatedCount }
}
