// lib/guards/vanity-validator.ts — Pre-start Vanity pattern validator: hex checks, redundancy detection, EIP-55 digit case checks, and one-click merger
export interface VanityPatternInput {
  id: string
  pattern: string
  type: 'prefix' | 'suffix'
  isCaseSensitive?: boolean
}

export interface VanityPatternIssue {
  patternId: string
  pattern: string
  type: 'error' | 'warning' | 'info'
  code: 'NON_HEX' | 'TOO_LONG' | 'DUPLICATE' | 'REDUNDANT' | 'DIGITS_CASE_IRRELEVANT' | 'UNSATISFIABLE'
  message: string
  coveredByPattern?: string
}

export interface VanityValidationResult {
  valid: boolean
  issues: VanityPatternIssue[]
  hasErrors: boolean
  suggestedMergedPatterns?: VanityPatternInput[]
}

export const validateVanityPatterns = (patterns: VanityPatternInput[]): VanityValidationResult => {
  const issues: VanityPatternIssue[] = []
  const seenPatterns = new Map<string, string>() // key -> patternId
  const cleanPatterns = patterns.map((p) => ({
    ...p,
    clean: p.pattern.trim().replace(/^0x/i, ''),
  }))

  for (let i = 0; i < cleanPatterns.length; i++) {
    const p = cleanPatterns[i]
    if (!p.clean) continue

    // 1. Hex only check
    if (!/^[0-9a-fA-F]+$/.test(p.clean)) {
      issues.push({
        patternId: p.id,
        pattern: p.pattern,
        type: 'error',
        code: 'NON_HEX',
        message: `Pattern "${p.pattern}" contains non-hex characters [0-9a-fA-F]`,
      })
    }

    // 2. Length caps: prefix plus suffix at most 40 (standard EVM address length)
    if (p.clean.length > 40) {
      issues.push({
        patternId: p.id,
        pattern: p.pattern,
        type: 'error',
        code: 'TOO_LONG',
        message: `Pattern length (${p.clean.length}) exceeds maximum address length (40 hex chars)`,
      })
    }

    // 3. Duplicate check
    const dedupKey = `${p.type}:${p.isCaseSensitive ? p.clean : p.clean.toLowerCase()}`
    if (seenPatterns.has(dedupKey)) {
      issues.push({
        patternId: p.id,
        pattern: p.pattern,
        type: 'warning',
        code: 'DUPLICATE',
        message: `Duplicate pattern "${p.pattern}" is already listed`,
      })
    } else {
      seenPatterns.set(dedupKey, p.id)
    }

    // 4. EIP-55 digits check: if pattern is all digits (0-9), case-sensitivity is irrelevant
    if (p.isCaseSensitive && /^[0-9]+$/.test(p.clean)) {
      issues.push({
        patternId: p.id,
        pattern: p.pattern,
        type: 'info',
        code: 'DIGITS_CASE_IRRELEVANT',
        message: `Pattern "${p.pattern}" consists only of digits (0-9); case-sensitivity is redundant`,
      })
    }
  }

  // 5. Redundant patterns: one pattern covered by another of the same type
  // e.g. prefix "ab" covers "abc" (any address starting with "abc" already starts with "ab")
  for (let i = 0; i < cleanPatterns.length; i++) {
    for (let j = 0; j < cleanPatterns.length; j++) {
      if (i === j) continue
      const a = cleanPatterns[i]
      const b = cleanPatterns[j]
      if (a.type !== b.type || !a.clean || !b.clean) continue

      const aNorm = a.isCaseSensitive ? a.clean : a.clean.toLowerCase()
      const bNorm = b.isCaseSensitive ? b.clean : b.clean.toLowerCase()

      if (a.type === 'prefix') {
        if (bNorm.startsWith(aNorm) && bNorm.length > aNorm.length) {
          issues.push({
            patternId: b.id,
            pattern: b.pattern,
            type: 'warning',
            code: 'REDUNDANT',
            message: `Pattern "${b.pattern}" is redundant because it is already matched by shorter prefix "${a.pattern}"`,
            coveredByPattern: a.pattern,
          })
        }
      } else if (a.type === 'suffix') {
        if (bNorm.endsWith(aNorm) && bNorm.length > aNorm.length) {
          issues.push({
            patternId: b.id,
            pattern: b.pattern,
            type: 'warning',
            code: 'REDUNDANT',
            message: `Pattern "${b.pattern}" is redundant because it is already matched by shorter suffix "${a.pattern}"`,
            coveredByPattern: a.pattern,
          })
        }
      }
    }
  }

  // Generate suggested merged patterns (omitting duplicates & redundant children)
  const redundantOrDupIds = new Set(
    issues.filter((iss) => iss.code === 'DUPLICATE' || iss.code === 'REDUNDANT').map((iss) => iss.patternId)
  )
  const suggestedMergedPatterns = patterns.filter((p) => !redundantOrDupIds.has(p.id))

  const hasErrors = issues.some((iss) => iss.type === 'error')
  return {
    valid: !hasErrors,
    issues,
    hasErrors,
    suggestedMergedPatterns: redundantOrDupIds.size > 0 ? suggestedMergedPatterns : undefined,
  }
}
