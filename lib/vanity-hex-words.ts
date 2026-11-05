// lib/vanity-hex-words.ts — Immediate strict hex input validator for Vanity pattern fields

export interface StrictHexValidationResult {
  valid: boolean
  empty: boolean
  cleanHex: string
  invalidChars: string[]
  error: string | null
}

export const validateStrictHexInput = (
  rawInput: string,
  options?: {
    allow0xPrefix?: boolean
    requireExactLength?: number
    minLength?: number
    maxLength?: number
    fieldName?: string
  }
): StrictHexValidationResult => {
  const allow0x = options?.allow0xPrefix ?? false
  const fieldName = options?.fieldName ?? 'Pattern'
  const trimmed = rawInput.trim()
  if (trimmed.length === 0) {
    return { valid: true, empty: true, cleanHex: '', invalidChars: [], error: null }
  }

  const has0x = allow0x && (trimmed.startsWith('0x') || trimmed.startsWith('0X'))
  const body = has0x ? trimmed.slice(2) : trimmed

  const invalidSet = new Set<string>()
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (!/^[0-9a-fA-F]$/.test(ch)) {
      invalidSet.add(ch)
    }
  }

  const invalidChars = Array.from(invalidSet)
  if (invalidChars.length > 0) {
    return {
      valid: false,
      empty: false,
      cleanHex: body.replace(/[^0-9a-fA-F]/g, ''),
      invalidChars,
      error: `${fieldName} contains non-hex character(s): ${invalidChars.map((c) => `"${c}"`).join(', ')}. Only 0–9 and a–f are allowed.`,
    }
  }

  if (options?.requireExactLength !== undefined && body.length !== options.requireExactLength) {
    return {
      valid: false,
      empty: false,
      cleanHex: body,
      invalidChars: [],
      error: `${fieldName} must be exactly ${options.requireExactLength} hex characters (currently ${body.length}).`,
    }
  }

  if (options?.minLength !== undefined && body.length < options.minLength) {
    return {
      valid: false,
      empty: false,
      cleanHex: body,
      invalidChars: [],
      error: `${fieldName} requires at least ${options.minLength} hex characters (currently ${body.length}).`,
    }
  }

  if (options?.maxLength !== undefined && body.length > options.maxLength) {
    return {
      valid: false,
      empty: false,
      cleanHex: body,
      invalidChars: [],
      error: `${fieldName} exceeds maximum of ${options.maxLength} hex characters (currently ${body.length}).`,
    }
  }

  return {
    valid: true,
    empty: false,
    cleanHex: body,
    invalidChars: [],
    error: null,
  }
}
