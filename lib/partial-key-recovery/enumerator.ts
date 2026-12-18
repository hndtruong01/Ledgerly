// lib/partial-key-recovery/enumerator.ts — Deterministic combinadic bijection mapping global index to unique fill-in and private key
import type { BlankSlot, ParsedKeyTemplate } from './recovery-types'

const ZERO_BIGINT = BigInt(0)
const ONE_BIGINT = BigInt(1)

const computeSlotWeights = (slots: readonly BlankSlot[]): bigint[] => {
  const weights: bigint[] = new Array<bigint>(slots.length)
  let currentWeight = ONE_BIGINT
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    weights[i] = currentWeight
    const slot = slots[i]
    if (slot) {
      currentWeight *= BigInt(slot.radix)
    }
  }
  return weights
}

export const indexToFillIn = (
  index: bigint,
  slots: readonly BlankSlot[],
): string => {
  if (slots.length === 0) return ''
  if (index < ZERO_BIGINT) {
    throw new RangeError(`Index cannot be negative: ${index}`)
  }

  const weights = computeSlotWeights(slots)
  const maxCombinations = weights[0] ? weights[0] * BigInt(slots[0]?.radix ?? 1) : ONE_BIGINT
  if (index >= maxCombinations) {
    throw new RangeError(
      `Index ${index} exceeds maximum combinations ${maxCombinations}`,
    )
  }

  let result = ''
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]
    const weight = weights[i]
    if (!slot || weight === undefined) continue

    const digitValue = Number((index / weight) % BigInt(slot.radix))
    const hex = digitValue.toString(16)
    result += slot.charLength === 2 ? hex.padStart(2, '0') : hex
  }

  return result
}

export const fillInToIndex = (
  fillIn: string,
  slots: readonly BlankSlot[],
): bigint => {
  if (slots.length === 0) return ZERO_BIGINT

  const expectedLength = slots.reduce((acc, s) => acc + s.charLength, 0)
  if (fillIn.length !== expectedLength) {
    throw new Error(
      `Fill-in length ${fillIn.length} does not match expected slot length ${expectedLength}`,
    )
  }

  const weights = computeSlotWeights(slots)
  let index = ZERO_BIGINT
  let charCursor = 0

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]
    const weight = weights[i]
    if (!slot || weight === undefined) continue

    const chunk = fillIn.slice(charCursor, charCursor + slot.charLength)
    charCursor += slot.charLength
    const val = Number.parseInt(chunk, 16)
    if (Number.isNaN(val) || val < 0 || val >= slot.radix) {
      throw new Error(`Invalid hex chunk '${chunk}' for slot ${i}`)
    }
    index += BigInt(val) * weight
  }

  return index
}

export const materializePrivateKey = (
  normalizedTemplate: string,
  slots: readonly BlankSlot[],
  fillIn: string,
): string => {
  const chars = normalizedTemplate.split('')
  let fillCursor = 0

  for (const slot of slots) {
    for (let c = 0; c < slot.charLength; c += 1) {
      const fillChar = fillIn[fillCursor]
      fillCursor += 1
      chars[slot.charOffset + c] = fillChar ?? '0'
    }
  }

  return chars.join('')
}

export const indexToPrivateKey = (
  index: bigint,
  parsed: ParsedKeyTemplate,
): string => {
  if (!parsed.isValid) {
    throw new Error(`Cannot enumerate invalid template: ${parsed.error}`)
  }
  const fillIn = indexToFillIn(index, parsed.slots)
  return materializePrivateKey(parsed.normalizedTemplate, parsed.slots, fillIn)
}

export const privateKeyToIndex = (
  key: string,
  parsed: ParsedKeyTemplate,
): bigint => {
  if (!parsed.isValid) {
    throw new Error(`Cannot decode with invalid template: ${parsed.error}`)
  }
  const cleaned = key.trim().startsWith('0x') ? key.trim().slice(2) : key.trim()
  if (cleaned.length !== 64) {
    throw new Error(`Key must be exactly 64 hex characters (got ${cleaned.length})`)
  }

  let extractedFillIn = ''
  for (const slot of parsed.slots) {
    extractedFillIn += cleaned.slice(slot.charOffset, slot.charOffset + slot.charLength)
  }

  return fillInToIndex(extractedFillIn, parsed.slots)
}
