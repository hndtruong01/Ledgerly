// lib/vanity-positions/pattern.ts — Fixed-positions pattern builder, masked preview, and own-wallet guard
import {
  serializeFixedPositionsSpec,
  type FixedPositionMap,
} from '@/lib/vanity-fixed-positions'
import type { VanityPatternInput } from '@/lib/vanity-rules'

export const normalizeAddressBody = (address: string): string => {
  const trimmed = address.trim()
  if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
    return trimmed.slice(2)
  }
  return trimmed
}

export const isValidAddressBody = (body: string): boolean => {
  return body.length === 40 && /^[0-9a-fA-F]{40}$/.test(body)
}

export const resolveOwnWalletAddress = (
  candidateAddress: string,
  ownWalletAddresses: readonly string[]
): string | null => {
  const validOwn = ownWalletAddresses.filter((addr) =>
    isValidAddressBody(normalizeAddressBody(addr))
  )
  const candidateBody = normalizeAddressBody(candidateAddress).toLowerCase()

  if (validOwn.length > 0) {
    const matchedOwn = validOwn.find(
      (addr) => normalizeAddressBody(addr).toLowerCase() === candidateBody
    )
    return matchedOwn ?? validOwn[0] ?? null
  }

  return isValidAddressBody(candidateBody) ? candidateAddress.trim() : null
}

export const buildMaskedPreview = (
  sourceAddress: string,
  positions: FixedPositionMap,
  maskChar: string = '·'
): string => {
  const body = normalizeAddressBody(sourceAddress)
  if (body.length < 40) return '0x' + maskChar.repeat(40)
  let out = '0x'
  for (let slot = 0; slot < 40; slot++) {
    const pinned = positions[slot]
    out += typeof pinned === 'string' && pinned.length > 0 ? pinned : maskChar
  }
  return out
}

export const toFixedPositionsPattern = (
  positions: FixedPositionMap,
  customLabel?: string
): VanityPatternInput => {
  const spec = serializeFixedPositionsSpec(positions)
  const slotCount = Object.keys(positions).length
  const fallbackLabel = `Fixed ${slotCount} slot${slotCount === 1 ? '' : 's'}`
  const chosenLabel = customLabel ?? fallbackLabel

  return {
    id: `pos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode: 'fixed-positions',
    prefix: spec,
    suffix: '',
    fixedPositions: positions,
    label: chosenLabel,
    labelAuto: customLabel === undefined,
  }
}
