// lib/partial-key-recovery/key-template.ts — 64-hex-char template parser with nibble/byte granularity and combination counting
import type { BlankSlot, KeyGranularity, ParsedKeyTemplate } from './recovery-types'

const HEX_CHARS = new Set('0123456789abcdefABCDEF')
const BLANK_CHARS = new Set('_?')
const EXACT_KEY_LENGTH = 64
const ZERO_BIGINT = BigInt(0)
const ONE_BIGINT = BigInt(1)
const SIXTEEN_BIGINT = BigInt(16)
const TWO_FIFTY_SIX_BIGINT = BigInt(256)

export const sanitizeKeyTemplateInput = (input: string): string => {
  const trimmed = input.trim()
  if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
    return trimmed.slice(2).trim()
  }
  return trimmed
}

export const parseKeyTemplate = (
  rawInput: string,
  granularity: KeyGranularity = 'nibble',
): ParsedKeyTemplate => {
  const cleaned = sanitizeKeyTemplateInput(rawInput)

  if (cleaned.length !== EXACT_KEY_LENGTH) {
    return {
      rawTemplate: rawInput,
      normalizedTemplate: cleaned,
      granularity,
      slots: [],
      blankCount: 0,
      knownCount: 0,
      totalCombinations: ZERO_BIGINT,
      isValid: false,
      error: `Template must be exactly 64 hex characters (got ${cleaned.length})`,
    }
  }

  const normalizedChars: string[] = []
  let knownCount = 0

  for (let i = 0; i < EXACT_KEY_LENGTH; i += 1) {
    const ch = cleaned[i] ?? ''
    if (BLANK_CHARS.has(ch)) {
      normalizedChars.push('_')
    } else if (HEX_CHARS.has(ch)) {
      normalizedChars.push(ch.toLowerCase())
      knownCount += 1
    } else {
      return {
        rawTemplate: rawInput,
        normalizedTemplate: cleaned,
        granularity,
        slots: [],
        blankCount: 0,
        knownCount,
        totalCombinations: ZERO_BIGINT,
        isValid: false,
        error: `Invalid character '${ch}' at index ${i}; expected hex (0-9, a-f) or blank (_ or ?)`,
      }
    }
  }

  const normalizedTemplate = normalizedChars.join('')
  const slots: BlankSlot[] = []

  if (granularity === 'nibble') {
    for (let i = 0; i < EXACT_KEY_LENGTH; i += 1) {
      if (normalizedChars[i] === '_') {
        slots.push({
          slotIndex: slots.length,
          charOffset: i,
          charLength: 1,
          radix: 16,
        })
      }
    }
  } else {
    for (let byteIdx = 0; byteIdx < 32; byteIdx += 1) {
      const offset = byteIdx * 2
      const first = normalizedChars[offset]
      const second = normalizedChars[offset + 1]
      const firstIsBlank = first === '_'
      const secondIsBlank = second === '_'

      if (firstIsBlank && secondIsBlank) {
        slots.push({
          slotIndex: slots.length,
          charOffset: offset,
          charLength: 2,
          radix: 256,
        })
      } else if (firstIsBlank || secondIsBlank) {
        return {
          rawTemplate: rawInput,
          normalizedTemplate,
          granularity,
          slots: [],
          blankCount: 0,
          knownCount,
          totalCombinations: ZERO_BIGINT,
          isValid: false,
          error: `Byte granularity requires both nibbles of byte ${byteIdx} to be blank ('__' or '??')`,
        }
      }
    }
  }

  const blankCount = slots.length
  let totalCombinations = ONE_BIGINT
  if (blankCount > 0) {
    const base = granularity === 'nibble' ? SIXTEEN_BIGINT : TWO_FIFTY_SIX_BIGINT
    for (let i = 0; i < blankCount; i += 1) {
      totalCombinations *= base
    }
  }

  return {
    rawTemplate: rawInput,
    normalizedTemplate,
    granularity,
    slots,
    blankCount,
    knownCount,
    totalCombinations,
    isValid: true,
    error: null,
  }
}
