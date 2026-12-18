# Template File Dump & Ignore Audit Report — 2026-12-18T11-47-19Z

## 1. Read-Only Audit Status & `git diff --stat`

No source, UI, or configuration files were modified (read-only audit; only this report file was created).

```
git diff --stat
(no output relative to commit 7747284)
```

## 2. Full Literal Content of `lib/partial-key-recovery/template.ts`

```ts
// lib/partial-key-recovery/template.ts — 64-hex-char template parser with nibble/byte granularity and combination counting
import type { BlankSlot, KeyGranularity, ParsedKeyTemplate } from './types'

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
```

## 3. Ignore Files at Repo Root

### `.gitignore` (Full Literal Content)
```gitignore
# Dependencies
node_modules/
.pnp
.pnp.*
.yarn/*

# Build output & caches
.next/
.next-verify/
out/
build/
dist/
coverage/
*.tsbuildinfo
.vercel/
.netlify/

# Environment files (keep example)
.env*
!.env.example

# Logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
logs/

# OS & local tooling files
.DS_Store
Thumbs.db
Desktop.ini
*.pem
.aistudio/
```

### `.vercelignore`
`.vercelignore` does **not** exist at the repository root:
```
$ ls -la .vercelignore 2>&1
ls: cannot access '.vercelignore': No such file or directory
```

### Ignore Pattern Check Against `lib/partial-key-recovery/`
```
$ git check-ignore -v lib/partial-key-recovery/* ; echo EXIT:$?
EXIT:1
```
Result: Zero patterns in `.gitignore` match or exclude any file under `lib/partial-key-recovery/`, and `.vercelignore` does not exist.
