// lib/vanity-positions/pattern.ts — Fixed-positions pattern builder and address helpers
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
