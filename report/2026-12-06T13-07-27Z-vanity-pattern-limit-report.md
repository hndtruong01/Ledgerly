# Vanity Pattern Limit (500) & Length-Indexed Matcher Report

Timestamp (UTC): `2026-12-06T13-07-27Z`

## Summary of Changes

- Raised Vanity pattern caps from `100` to `500` across `lib/vanity-rules.ts` (`MAX_VANITY_PATTERNS`), `lib/vanity-plan/build-plan.ts` (`MAX_PLAN_PATTERNS = MAX_VANITY_PATTERNS`), `lib/url-state/schemas.ts` (`vanityUrlSchema`), `lib/url-state/parser.ts` (`parseVanityPatterns`, `serializeVanityPatterns`), `lib/vanity-target-groups.ts` (`MAX_TARGET_GROUPS = 500`), and `RULES.md` §7.
- Implemented length-keyed hash-set indexing in `lib/vanity-indexed-matcher.ts` (for `matchAddressAgainstRules` via `WeakMap` cache), `lib/vanity-digest-index.ts` (for Keccak digest scanning in `lib/vanity-byte-matcher.ts` and `lib/vanity.ts`), and `lib/vanity-digest-scorer.ts` (byte/nibble bucketed near-miss & prefix scorer re-exported from `lib/vanity-prefix-scorer.ts`).
- Kept all non-prefix/non-suffix modes (`both`, `contains`, `repeat-start`, `repeat-anywhere`, `mirror`, `same-ends`, `char-count`, `palindrome-anywhere`, `multi-substring-and`, `fixed-positions`), Target Groups, EVM case-insensitivity / EIP-55 `caseSensitive`, and Base58 case-sensitivity (`lib/vanity-base58.ts`) intact.
- Added offline equivalence suite (`scripts/test-vanity-indexed-matcher.ts`) and expanded benchmark (`scripts/bench-vanity-multi-pattern.ts`) to `1`, `30`, `100`, and `500` non-matching patterns.

## Literal `git diff --stat HEAD`

```text
 RULES.md                              |   2 +-
 lib/url-state/parser.ts               |   5 +-
 lib/url-state/schemas.ts              |   3 +-
 lib/vanity-byte-matcher.ts            |  36 ++++++++++--
 lib/vanity-matcher.ts                 |  46 +++++++++++----
 lib/vanity-plan/build-plan.ts         |   2 +-
 lib/vanity-prefix-scorer.ts           |  95 ++----------------------------
 lib/vanity-rules.ts                   |   2 +-
 lib/vanity-target-groups.ts           |   2 +-
 lib/vanity.ts                         |  21 ++++++-
 scripts/bench-vanity-multi-pattern.ts | 107 ++++++++++++++++++----------------
 scripts/test-vanity-plan.ts           |  25 +++++---
 scripts/test-vanity-shared-plan.ts    |   4 +-
 13 files changed, 173 insertions(+), 177 deletions(-)
```

Untracked new files included in Task 1 commit:
- `lib/vanity-indexed-matcher.ts`
- `lib/vanity-digest-index.ts`
- `lib/vanity-digest-scorer.ts`
- `scripts/test-vanity-indexed-matcher.ts`

## Equivalence & Unit Test Output

```text
$ bun scripts/test-vanity-indexed-matcher.ts; echo EXIT:$?
PASS: Case 1 — 500-pattern cap enforced across MAX_VANITY_PATTERNS, MAX_PLAN_PATTERNS, compiler, and URL schema/parser
PASS: Case 2 — Indexed matcher matches naive reference identically across 2,000 random EVM addresses (2000 hits verified)
PASS: Case 3 — Digest length index and indexed digest scorer match naive implementations across 500 random digests
PASS: Case 4 — EVM prefix/suffix matching remains case-insensitive by default and enforces EIP-55 when caseSensitive=true
PASS: Case 5 — Base58 prefix/suffix matching remains strictly case-sensitive when caseSensitive=true
EXIT:0
```

```text
$ bun scripts/test-vanity-plan.ts; echo EXIT:$?
PASS: All lib/vanity-plan unit tests passed (6 kinds, dedupe, 9-pos block, 500-cap easiest first, append >30, combined estimate, source tagging).
Matcher Speed Benchmark (1, 10, and 30 patterns):
  - 1 pattern(s): 1,132,900 checks/sec (220.67 ms for 250,000 checks, hits=0)
  - 10 pattern(s): 170,038 checks/sec (1470.26 ms for 250,000 checks, hits=250000)
  - 30 pattern(s): 60,393 checks/sec (4139.55 ms for 250,000 checks, hits=250000)
EXIT:0
```

```text
$ bun scripts/test-vanity-shared-plan.ts; echo EXIT:$?
PASS: vanity-shared-plan tests (35 patterns, 30d TTL, secret guard, <=5 inline rule, single-pass matcher)
EXIT:0
```

## Benchmark Output (1, 30, 100, and 500 Non-Matching Patterns)

```text
$ bun scripts/bench-vanity-multi-pattern.ts; echo EXIT:$?
=== Indexed Address Matcher Benchmark (500,000 non-matching checks) ===
  patterns=  1 :  3,664,961 checks/sec |  136.4 ms | 272.9 ns/check
  patterns= 30 :  1,811,612 checks/sec |  276.0 ms | 552.0 ns/check
  patterns=100 :  2,175,757 checks/sec |  229.8 ms | 459.6 ns/check
  patterns=500 :    896,265 checks/sec |  557.9 ms | 1115.7 ns/check

=== Single-Pass Vanity Stepper Benchmark (100,000 non-matching attempts, 1 thread) ===
  patterns=  1 :     73,462 attempts/sec | 1361.2 ms | 13.61 us/attempt (100.0% vs 1-pat)
  patterns= 30 :     70,979 attempts/sec | 1408.9 ms | 14.09 us/attempt (96.6% vs 1-pat)
  patterns=100 :     71,173 attempts/sec | 1405.0 ms | 14.05 us/attempt (96.9% vs 1-pat)
  patterns=500 :     71,904 attempts/sec | 1390.7 ms | 13.91 us/attempt (97.9% vs 1-pat)
EXIT:0
```

## Typecheck & Lint Outputs

```text
$ npx tsc --noEmit; echo EXIT:$?
EXIT:0
```

```text
$ npx eslint .; echo EXIT:$?
EXIT:0
```

## SHA256 Checksums

```text
59506fea03fb2d665cea72042b2305279dcef3b46801e1473e0a6a4eb195f6e5  RULES.md
145f538c7d5c4925962543fb175357660709893a62ead38d2a9c5d3fd0b5b6fe  lib/url-state/parser.ts
a128fcdeac12fcaf82fc9fb365799002b49fb7b0a62914eb4561dc97ae76004e  lib/url-state/schemas.ts
79c8b724d9d93c0e4b4d3b5a8b4223792f70d070d088411a7424cf8786a90f47  lib/vanity.ts
df903fc3cfad08566e1674d50821462558dc93ebebd8f3802ec72a67789feccd  lib/vanity-byte-matcher.ts
29e098164cdf15bf98bb8c7eee61d0b0879bdc014d8b23bdba972ed3abbaa2f4  lib/vanity-digest-index.ts
951c0c091e4d692f9dc7b3b091fd4b5dcf4cc92c2e021e449a51c6fac220d068  lib/vanity-digest-scorer.ts
e2774d5218f69d03dd8e42298f98d7b0728df51cd20310b2be936dc6ea5adb36  lib/vanity-indexed-matcher.ts
47683cea80b249ea0c752d1c3d8a4fe650e8e48576b6e60d294486af3ddd5488  lib/vanity-matcher.ts
3ad20e8b0a7add3cbd5ea4a2c9578d36498c5d2119b1af9a8e52042cca76d68d  lib/vanity-plan/build-plan.ts
d65a35d31b1fd1ee3a040cd93fc02975012c041dbe10ff345b2c2a5fb6bc5033  lib/vanity-prefix-scorer.ts
f712b9012ea4b37696d6f44a308eab46c12ccc82f8fd0247ce0b587c49a14d79  lib/vanity-rules.ts
0e9e60657f45b580badfb601156e1a91b0ddb7793fbd2021683fb82e37a19488  lib/vanity-target-groups.ts
```

## Full Diff (`git diff HEAD`)

```diff
diff --git a/RULES.md b/RULES.md
index 9ff9b09..53c348f 100644
--- a/RULES.md
+++ b/RULES.md
@@ -48,7 +48,7 @@ types -> lib -> store -> components -> app. Imports flow one way only.
 
 ## 7. Vanity
 - Quick Use position picker takes characters only from the user's own wallets, never a pasted third-party address.
-- The Address plan explicitly sources selectable wallets from MongoDB only (never fetching Google Sheet data) and also accepts user-pasted valid 0x EVM addresses; plans are capped at 100 patterns and each pattern obeys the 9-position feasibility block.
+- The Address plan explicitly sources selectable wallets from MongoDB only (never fetching Google Sheet data) and also accepts user-pasted valid 0x EVM addresses; plans are capped at 500 patterns and each pattern obeys the 9-position feasibility block.
 - Feasibility blocks Start above 9 fixed positions.
 - seeds and keys from Vanity seed mode never appear in logs, URLs or error messages, and every match is re-derived with an independent library before display.
 
diff --git a/lib/url-state/parser.ts b/lib/url-state/parser.ts
index 3f492e1..92d3723 100644
--- a/lib/url-state/parser.ts
+++ b/lib/url-state/parser.ts
@@ -1,5 +1,6 @@
 // lib/url-state/parser.ts — Parse, clamp, omit-defaults serialize, legacy alias resolution, and secret denylist validation
 import { DEFAULT_ACTIVITY_URL_STATE, DEFAULT_HOME_URL_STATE, DEFAULT_RECOVER_URL_STATE, DEFAULT_SETTINGS_URL_STATE, DEFAULT_VANITY_URL_STATE, DEFAULT_WALLETS_URL_STATE, DEFAULT_WORDLIST_URL_STATE, PAGE_URL_SCHEMAS, SECRET_KEY_DENYLIST, URL_STATE_VERSION, WALLETS_SORT_VALUES, type ActivityUrlState, type HomeUrlState, type RecoverUrlState, type SettingsUrlState, type UrlPageId, type VanityUrlState, type WalletsUrlState, type WordlistUrlState } from '@/lib/url-state/schemas'
+import { MAX_VANITY_PATTERNS } from '@/lib/vanity-rules'
 
 export type PageStateMap = { home: HomeUrlState; vanity: VanityUrlState; wordlist: WordlistUrlState; recover: RecoverUrlState; wallets: WalletsUrlState; activity: ActivityUrlState; settings: SettingsUrlState }
 export interface ParsedUrlStateResult<K extends UrlPageId> { state: PageStateMap[K]; loadedFromLink: boolean; appliedParts: string[]; ignoredParts: string[] }
@@ -30,7 +31,7 @@ const isVanityPatternMode = (v: string): v is VanityUrlState['patterns'][number]
 const isWalletsSortValue = (v: string): v is WalletsUrlState['sort'] => WALLETS_SORT_VALUES.some((s) => s === v)
 
 export const parseVanityPatterns = (raw: string): VanityUrlState['patterns'] => {
-  const chunks = raw.split(/[|,]/).map((s) => s.trim()).filter(Boolean).slice(0, 100), out: VanityUrlState['patterns'] = []
+  const chunks = raw.split(/[|,]/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_VANITY_PATTERNS), out: VanityUrlState['patterns'] = []
   for (let i = 0; i < chunks.length; i += 1) {
     const parts = chunks[i].split(':'); if (parts.length < 2) continue
     const rawMode = parts[0].trim().toLowerCase(); if (!isVanityPatternMode(rawMode)) continue
@@ -66,7 +67,7 @@ export const parseVanityPatterns = (raw: string): VanityUrlState['patterns'] =>
 }
 
 export const serializeVanityPatterns = (patterns: VanityUrlState['patterns']): string =>
-  patterns.slice(0, 100).map((p) => {
+  patterns.slice(0, MAX_VANITY_PATTERNS).map((p) => {
     const mode = p.mode || 'prefix', cs = p.caseSensitive ? ':cs' : '', pre = (p.prefix || '').replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12), suf = (p.suffix || '').replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12)
     const lbl = p.label?.trim() ? `:lbl=${encodeURIComponent(p.label.trim().slice(0, 30)).replace(/!/g, '%21').replace(/~/g, '%7E')}` : ''
     if (mode === 'palindrome-anywhere') return `palindrome-anywhere:${p.length ?? 7}${p.palindromeLengthMode === 'min' ? ':min' : ''}${cs}${lbl}`
diff --git a/lib/url-state/schemas.ts b/lib/url-state/schemas.ts
index bde1c6c..96e47dd 100644
--- a/lib/url-state/schemas.ts
+++ b/lib/url-state/schemas.ts
@@ -1,5 +1,6 @@
 // lib/url-state/schemas.ts — Typed Zod schemas and defaults for Vanity, Wordlist, Recover, Wallets, Activity, and Settings URL state
 import { z } from 'zod'
+import { MAX_VANITY_PATTERNS } from '@/lib/vanity-rules'
 
 export const URL_STATE_VERSION = 1
 
@@ -51,7 +52,7 @@ export const vanityPatternItemSchema = z.object({
 export const vanityUrlSchema = z.object({
   v: z.literal(1).default(1),
   plan: z.string().max(64).default(''),
-  patterns: z.array(vanityPatternItemSchema).min(1).max(100),
+  patterns: z.array(vanityPatternItemSchema).min(1).max(MAX_VANITY_PATTERNS),
   workers: z.number().int().min(1).max(16),
   stop: z.enum(['matches', 'duration', 'manual']),
   n: z.number().int().min(1).max(50),
diff --git a/lib/vanity-byte-matcher.ts b/lib/vanity-byte-matcher.ts
index 7f55b19..2836208 100644
--- a/lib/vanity-byte-matcher.ts
+++ b/lib/vanity-byte-matcher.ts
@@ -3,6 +3,11 @@ import { getAddress } from 'viem'
 import type { ActiveWorkerPattern, VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity'
 import { parseCharCountSpec } from '@/lib/vanity-char-count'
 import { parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
+import {
+  buildDigestLengthIndex,
+  checkDigestLengthIndex,
+  type DigestLengthIndex,
+} from '@/lib/vanity-digest-index'
 import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
 import { parseMultiSubstrings } from '@/lib/vanity-multi-and'
 import { clampPalindromeOddLength } from '@/lib/vanity-palindrome'
@@ -196,6 +201,29 @@ export const checkDigestSinglePattern = (digest: Uint8Array, pat: CompiledNibble
   return false
 }
 
+const DIGEST_INDEX_CACHE = new WeakMap<readonly CompiledNibblePattern[], DigestLengthIndex<CompiledNibblePattern>>()
+
+export const getCachedDigestLengthIndex = (compiled: readonly CompiledNibblePattern[]): DigestLengthIndex<CompiledNibblePattern> => {
+  const cached = DIGEST_INDEX_CACHE.get(compiled)
+  if (cached && cached.len === compiled.length) return cached
+  const built = buildDigestLengthIndex(compiled)
+  DIGEST_INDEX_CACHE.set(compiled, built)
+  return built
+}
+
+export const checkDigestIndexed = (digest: Uint8Array, index: DigestLengthIndex<CompiledNibblePattern>): boolean =>
+  checkDigestLengthIndex(digest, index, checkDigestSinglePattern)
+
+export const verifyDigestRulesMatch = (
+  digest: Uint8Array, rawPatterns: ActiveWorkerPattern[], counters: VanityPerPatternCounters
+): { hit: VanityPatternMatchResult; bodyLower: string } | null => {
+  const bodyLower = digestToAddressLowerBody(digest)
+  const hit = matchAddressAgainstRules(bodyLower, rawPatterns, () => getAddress(`0x${bodyLower}`).slice(2))
+  if (!hit) return null
+  for (const id of hit.matchedPatternIds) if (counters[id]) counters[id].hits += 1
+  return { hit, bodyLower }
+}
+
 export const matchDigestAgainstCompiled = (
   digest: Uint8Array, compiled: CompiledNibblePattern[], rawPatterns: ActiveWorkerPattern[], counters: VanityPerPatternCounters
 ): { hit: VanityPatternMatchResult; bodyLower: string } | null => {
@@ -208,13 +236,9 @@ export const matchDigestAgainstCompiled = (
       let entry = counters[cp.id]
       if (!entry) { entry = { tested: 0, hits: 0 }; counters[cp.id] = entry }
       entry.tested += 1
-      if (checkDigestSinglePattern(digest, cp)) anyMatchedLower = true
     }
+    anyMatchedLower = checkDigestIndexed(digest, getCachedDigestLengthIndex(compiled))
   }
   if (!anyMatchedLower) return null
-  const bodyLower = digestToAddressLowerBody(digest)
-  const hit = matchAddressAgainstRules(bodyLower, rawPatterns, () => getAddress(`0x${bodyLower}`).slice(2), {})
-  if (!hit) return null
-  for (const id of hit.matchedPatternIds) if (counters[id]) counters[id].hits += 1
-  return { hit, bodyLower }
+  return verifyDigestRulesMatch(digest, rawPatterns, counters)
 }
diff --git a/lib/vanity-matcher.ts b/lib/vanity-matcher.ts
index 5e0a93b..23ee59d 100644
--- a/lib/vanity-matcher.ts
+++ b/lib/vanity-matcher.ts
@@ -3,18 +3,16 @@ import { parseCharCountSpec, verifyAddressCharCounts } from '@/lib/vanity-char-c
 import { checkFixedPositionsMatch, parseFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
 import { checkMultiSubstringAndMatch, parseMultiSubstrings } from '@/lib/vanity-multi-and'
 import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'
-import type { CompiledVanityPattern, VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity-rules'
+import {
+  getCachedIndexedPatternLookup,
+  matchIndexedAddressPatterns,
+  type MatchablePattern,
+} from '@/lib/vanity-indexed-matcher'
+import type { VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity-rules'
 import { evaluateTargetGroupsAndStandalone, hasAnyTargetGroup } from '@/lib/vanity-target-matcher'
 
 export { scoreCandidatePrefix } from '@/lib/vanity-prefix-scorer'
-
-export type MatchablePattern = Pick<
-  CompiledVanityPattern,
-  | 'id' | 'mode' | 'label' | 'customLabel' | 'cleanPrefix' | 'cleanSuffix' | 'length'
-  | 'freeChars' | 'caseSensitive' | 'charCounts' | 'charCountComparator' | 'palindromeLengthMode'
-  | 'fixedPositions' | 'substrings' | 'sourceAddress' | 'patternKind' | 'batchTag'
-  | 'targetGroupId' | 'targetGroupLabel' | 'targetGroupMode' | 'targetGroupMinRules' | 'targetGroupEnforcement'
->
+export type { MatchablePattern }
 
 const isRun = (body: string, start: number, len: number, fixedCh: string): boolean => {
   const ch = body[start]
@@ -109,19 +107,20 @@ const checkSinglePattern = (
   return null
 }
 
-export const createPatternCounters = (patterns: Array<Pick<CompiledVanityPattern, 'id'>>): VanityPerPatternCounters => {
+export const createPatternCounters = (patterns: Array<Pick<MatchablePattern, 'id'>>): VanityPerPatternCounters => {
   const out: VanityPerPatternCounters = {}
   for (let i = 0; i < patterns.length; i += 1) out[patterns[i].id || `pat-${i}`] = { tested: 0, hits: 0 }
   return out
 }
 
-export const matchAddressAgainstRules = (
+export const matchAddressAgainstRulesNaive = (
   addrBodyOrFull: string,
   patterns: MatchablePattern[],
   getEip55Body?: () => string,
   counters?: VanityPerPatternCounters
 ): VanityPatternMatchResult | null => {
-  const addrBodyLower = addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? addrBodyOrFull.slice(2).toLowerCase() : addrBodyOrFull
+  const raw = addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? addrBodyOrFull.slice(2) : addrBodyOrFull
+  const addrBodyLower = raw.toLowerCase()
   let cachedEip55: string | null = null
   if (hasAnyTargetGroup(patterns)) {
     return evaluateTargetGroupsAndStandalone(patterns, (pat) => {
@@ -186,3 +185,26 @@ export const matchAddressAgainstRules = (
     ...(firstBatchTag ? { batchTag: firstBatchTag } : {}),
   }
 }
+
+export const matchAddressAgainstRules = (
+  addrBodyOrFull: string,
+  patterns: MatchablePattern[],
+  getEip55Body?: () => string,
+  counters?: VanityPerPatternCounters
+): VanityPatternMatchResult | null => {
+  if (patterns.length === 0) return null
+  const raw = addrBodyOrFull.startsWith('0x') || addrBodyOrFull.startsWith('0X') ? addrBodyOrFull.slice(2) : addrBodyOrFull
+  const addrBodyLower = raw.toLowerCase()
+  if (hasAnyTargetGroup(patterns)) {
+    let cachedEip55: string | null = null
+    return evaluateTargetGroupsAndStandalone(patterns, (pat) => {
+      const lowerHit = checkSinglePattern(addrBodyLower, pat, true)
+      if (!lowerHit) return null
+      if (!pat.caseSensitive) return lowerHit
+      if (cachedEip55 === null) cachedEip55 = getEip55Body ? getEip55Body() : addrBodyLower
+      return checkSinglePattern(cachedEip55, pat, false)
+    }, counters)
+  }
+  const lookup = getCachedIndexedPatternLookup(patterns)
+  return matchIndexedAddressPatterns(addrBodyLower, lookup, checkSinglePattern, getEip55Body, counters)
+}
diff --git a/lib/vanity-plan/build-plan.ts b/lib/vanity-plan/build-plan.ts
index f82ad41..12b10f9 100644
--- a/lib/vanity-plan/build-plan.ts
+++ b/lib/vanity-plan/build-plan.ts
@@ -1,4 +1,4 @@
-// lib/vanity-plan/build-plan.ts — Pure buildPlan(addresses, typesPerAddress) with deduplication, 100-pattern cap, 9-position block, and combined estimate
+// lib/vanity-plan/build-plan.ts — Pure buildPlan(addresses, typesPerAddress) with deduplication, 500-pattern cap, 9-position block, and combined estimate
 import { compileVanityConfig } from '@/lib/vanity-compile'
 import { serializeFixedPositionsSpec } from '@/lib/vanity-fixed-positions'
 import {
diff --git a/lib/vanity-prefix-scorer.ts b/lib/vanity-prefix-scorer.ts
index f391f89..843830d 100644
--- a/lib/vanity-prefix-scorer.ts
+++ b/lib/vanity-prefix-scorer.ts
@@ -5,95 +5,12 @@ import type { MatchablePattern } from '@/lib/vanity-matcher'
 import { parseMultiSubstrings } from '@/lib/vanity-multi-and'
 import { clampPalindromeOddLength, findPalindromeSubstring } from '@/lib/vanity-palindrome'
 
-export interface CandidateScoreResult {
-  matchedPrefixLen: number; targetLen: number; isNearMiss: boolean
-  highlightRange: [number, number]; highlightRanges: Array<[number, number]>
-  matchedPatternId?: string; matchedPatternLabel?: string; matchedPatternIndex?: number
-}
-
-export interface ScorableCompiledNibblePattern {
-  id: string; patternIndex?: number
-  raw: { id?: string; mode: string; label: string; customLabel?: string; freeChars?: boolean; caseSensitive?: boolean }
-  prefixNibbles: Uint8Array; suffixNibbles: Uint8Array; length: number; fixedNibble: number
-}
-
-const getNibble = (digest: Uint8Array, nibbleIdx: number): number => {
-  const byteVal = digest[12 + (nibbleIdx >> 1)]
-  return (nibbleIdx & 1) === 0 ? byteVal >> 4 : byteVal & 0x0f
-}
-
-const formatScorableLabel = (raw: { label: string; customLabel?: string }): string =>
-  raw.customLabel?.trim() ? `${raw.customLabel.trim()} (${raw.label})` : raw.label
-
-export const scoreDigestNibblePrefix = (digest: Uint8Array, compiled: ScorableCompiledNibblePattern[]): CandidateScoreResult => {
-  let bestLen = -1, bestTarget = 4, bestStart = 0, bestEnd = 0, bestAltStart = -1, bestAltEnd = -1
-  let bestCp: ScorableCompiledNibblePattern | null = null, bestIdx = -1
-
-  for (let i = 0; i < compiled.length; i += 1) {
-    const cp = compiled[i], mode = cp.raw.mode
-    let m = 0, tLen = 0, rStart = 0, rEnd = 0, altStart = -1, altEnd = -1
-
-    if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !cp.raw.freeChars)) {
-      const pNibs = cp.prefixNibbles, sNibs = cp.suffixNibbles
-      tLen = pNibs.length + sNibs.length
-      if (tLen === 0) continue
-      let mp = 0, ms = 0
-      while (mp < pNibs.length && getNibble(digest, mp) === pNibs[mp]) mp += 1
-      while (ms < sNibs.length && getNibble(digest, 39 - ms) === sNibs[sNibs.length - 1 - ms]) ms += 1
-      m = mp + ms
-      if (mp >= ms) { rStart = 0; rEnd = mp; if (ms > 0) { altStart = 40 - ms; altEnd = 40 } }
-      else { rStart = 40 - ms; rEnd = 40; if (mp > 0) { altStart = 0; altEnd = mp } }
-    } else if (mode === 'suffix') {
-      const sNibs = cp.suffixNibbles; tLen = sNibs.length
-      if (tLen === 0) continue
-      while (m < tLen && getNibble(digest, 39 - m) === sNibs[tLen - 1 - m]) m += 1
-      rStart = 40 - m; rEnd = 40
-    } else if (mode === 'contains') {
-      const pNibs = cp.prefixNibbles; tLen = pNibs.length
-      if (tLen === 0) continue
-      for (let st = 0; st <= 40 - tLen; st += 1) {
-        let cur = 0
-        while (cur < tLen && getNibble(digest, st + cur) === pNibs[cur]) cur += 1
-        if (cur > m) { m = cur; rStart = st; rEnd = st + cur }
-      }
-    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
-      tLen = cp.length || 4
-      const first = getNibble(digest, 0)
-      if (cp.fixedNibble < 0 || first === cp.fixedNibble) {
-        m = 1; while (m < tLen && getNibble(digest, m) === first) m += 1
-      }
-      rStart = 0; rEnd = m
-    } else if ((mode === 'mirror' || mode === 'same-ends') && cp.raw.freeChars) {
-      tLen = cp.length || 4
-      while (m < tLen && getNibble(digest, m) === getNibble(digest, mode === 'mirror' ? 39 - m : 40 - tLen + m)) m += 1
-      rStart = 0; rEnd = m
-      if (m > 0) { altStart = mode === 'mirror' ? 40 - m : 40 - tLen; altEnd = mode === 'mirror' ? 40 : 40 - tLen + m }
-    } else {
-      const nibs = cp.prefixNibbles.length > 0 ? cp.prefixNibbles : cp.suffixNibbles; tLen = nibs.length
-      if (tLen === 0) continue
-      while (m < tLen && getNibble(digest, m) === nibs[m]) m += 1
-      rStart = 0; rEnd = m
-    }
-
-    if (m > bestLen || (m === bestLen && tLen < bestTarget) || bestCp === null) {
-      bestLen = m; bestTarget = tLen; bestStart = rStart; bestEnd = rEnd
-      bestAltStart = altStart; bestAltEnd = altEnd; bestCp = cp; bestIdx = cp.patternIndex ?? i
-    }
-  }
-
-  const finalLen = bestLen < 0 ? 0 : bestLen
-  const bestRange: [number, number] = [bestStart, bestEnd]
-  const bestRanges: Array<[number, number]> = []
-  if (finalLen > 0) {
-    if (bestEnd > bestStart) bestRanges.push(bestRange)
-    if (bestAltEnd > bestAltStart) bestRanges.push([bestAltStart, bestAltEnd])
-  }
-  return {
-    matchedPrefixLen: finalLen, targetLen: bestTarget, isNearMiss: bestTarget >= 2 && finalLen >= bestTarget - 1,
-    highlightRange: bestRange, highlightRanges: bestRanges,
-    ...(bestCp ? { matchedPatternId: bestCp.id, matchedPatternLabel: formatScorableLabel(bestCp.raw), matchedPatternIndex: bestIdx } : {}),
-  }
-}
+import type { CandidateScoreResult } from '@/lib/vanity-digest-scorer'
+export {
+  scoreDigestNibblePrefix,
+  type CandidateScoreResult,
+  type ScorableCompiledNibblePattern,
+} from '@/lib/vanity-digest-scorer'
 
 export const scoreCandidatePrefix = (
   addrBodyLower: string,
diff --git a/lib/vanity-rules.ts b/lib/vanity-rules.ts
index 4b95209..cae0ffd 100644
--- a/lib/vanity-rules.ts
+++ b/lib/vanity-rules.ts
@@ -24,7 +24,7 @@ export const WARN_EXPECTED_SECONDS = 36_000
 export const CONFIRM_EXPECTED_SECONDS = 86_400
 export const MAX_ALLOWED_EXPECTED_SECONDS = 2_592_000
 export const MAX_VANITY_HEX_LENGTH = 12
-export const MAX_VANITY_PATTERNS = 100
+export const MAX_VANITY_PATTERNS = 500
 export const MAX_VANITY_PATTERN_LABEL_LENGTH = 30
 
 export type VanityPatternMode =
diff --git a/lib/vanity-target-groups.ts b/lib/vanity-target-groups.ts
index 09e259a..5f53ed7 100644
--- a/lib/vanity-target-groups.ts
+++ b/lib/vanity-target-groups.ts
@@ -5,7 +5,7 @@ import {
   type VanityPatternInput, type VanityTargetGroup, type VanityTargetGroupEnforcement, type VanityTargetGroupMode,
 } from '@/lib/vanity-rules'
 
-export const MAX_TARGET_GROUPS = 100
+export const MAX_TARGET_GROUPS = 500
 
 const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
 
diff --git a/lib/vanity.ts b/lib/vanity.ts
index 55705c9..00d8c34 100644
--- a/lib/vanity.ts
+++ b/lib/vanity.ts
@@ -8,9 +8,11 @@ import {
   generateBaseScalar256, scalarToBytes32, stepAffineBatch256, VANITY_RESEED_INTERVAL, writeFieldElementBytes32,
 } from '@/lib/vanity-batch-affine'
 import {
-  type CompiledNibblePattern, compileNibblePatterns, digestToAddressLowerBody,
-  matchDigestAgainstCompiled, scoreDigestNibblePrefix,
+  checkDigestIndexed, type CompiledNibblePattern, compileNibblePatterns, digestToAddressLowerBody,
+  getCachedDigestLengthIndex, matchDigestAgainstCompiled, scoreDigestNibblePrefix, verifyDigestRulesMatch,
 } from '@/lib/vanity-byte-matcher'
+import type { DigestLengthIndex } from '@/lib/vanity-digest-index'
+import { hasAnyTargetGroup } from '@/lib/vanity-target-matcher'
 import {
   computeMultinomialCharCountProbability, parseCharCountSpec, serializeCharCountSpec,
   validateCharCountTargets, verifyAddressCharCounts,
@@ -147,6 +149,7 @@ export const createVanityStepper = (onCandidatePublicAddress?: (address: string)
   const patternCounters: VanityPerPatternCounters = {}
   let cachedPatternsRef: ActiveWorkerPattern[] | null = null
   let cachedCompiled: CompiledNibblePattern[] = []
+  let cachedDigestIndex: DigestLengthIndex<CompiledNibblePattern> | null = null
 
   const denoms = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
   const batchX = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
@@ -175,6 +178,7 @@ export const createVanityStepper = (onCandidatePublicAddress?: (address: string)
       if (cachedPatternsRef !== patterns) {
         cachedPatternsRef = patterns
         cachedCompiled = compileNibblePatterns(patterns)
+        cachedDigestIndex = hasAnyTargetGroup(patterns) ? null : getCachedDigestLengthIndex(cachedCompiled)
       }
       const matches: Array<{
         address: string; privateKey: `0x${string}`; matchedPattern: string; matchedLabel?: string
@@ -211,7 +215,9 @@ export const createVanityStepper = (onCandidatePublicAddress?: (address: string)
           batchSample = { address: `0x${bodyHex}`, ...score, ...(score.matchedPrefixLen > 0 ? { highlightRange: [2, 2 + score.matchedPrefixLen] } : {}) }
         }
 
-        const matched = matchDigestAgainstCompiled(digest, cachedCompiled, patterns, patternCounters)
+        const matched = cachedDigestIndex !== null
+          ? (checkDigestIndexed(digest, cachedDigestIndex) ? verifyDigestRulesMatch(digest, patterns, patternCounters) : null)
+          : matchDigestAgainstCompiled(digest, cachedCompiled, patterns, patternCounters)
         if (matched) {
           const matchedScalar = (baseScalar + BigInt(offset)) % CURVE_N
           const privateKey = `0x${matchedScalar.toString(16).padStart(64, '0')}` as `0x${string}`
@@ -230,6 +236,15 @@ export const createVanityStepper = (onCandidatePublicAddress?: (address: string)
         }
       }
 
+      if (cachedDigestIndex !== null && stepsTaken > 0) {
+        for (let k = 0; k < cachedCompiled.length; k += 1) {
+          const id = cachedCompiled[k].id
+          const entry = patternCounters[id]
+          if (entry) entry.tested += stepsTaken
+          else patternCounters[id] = { tested: stepsTaken, hits: 0 }
+        }
+      }
+
       return { matches, bestSample: batchSample, bestMatchOverall: cumulativeBestMatch, nearMissCount: cumulativeNearMisses, attemptsDone: stepsTaken, patternStats: cloneCounters() }
     },
   }
diff --git a/scripts/bench-vanity-multi-pattern.ts b/scripts/bench-vanity-multi-pattern.ts
index 778c7c1..262d953 100644
--- a/scripts/bench-vanity-multi-pattern.ts
+++ b/scripts/bench-vanity-multi-pattern.ts
@@ -1,18 +1,17 @@
-// scripts/bench-vanity-multi-pattern.ts — Benchmarks single-pass Vanity matcher throughput with 1 pattern vs 30 patterns
+// scripts/bench-vanity-multi-pattern.ts — Benchmarks non-matching Vanity matcher throughput at 1, 30, 100, and 500 patterns
 import assert from 'node:assert/strict'
 import { performance } from 'node:perf_hooks'
-import { compileVanityConfig, createVanityStepper, type ActiveWorkerPattern, type VanityPatternInput } from '../lib/vanity'
+import { compileVanityConfig, createVanityStepper, matchAddressAgainstRules, type ActiveWorkerPattern, type VanityPatternInput } from '../lib/vanity'
 
-const buildPatterns = (count: number): ActiveWorkerPattern[] => {
+const buildNonMatchingPatterns = (count: number): ActiveWorkerPattern[] => {
   const inputs: VanityPatternInput[] = Array.from({ length: count }, (_, idx) => {
-    const mode = idx % 3 === 0 ? 'prefix' : idx % 3 === 1 ? 'suffix' : 'both'
-    const hexA = (0xdead00 + idx).toString(16).slice(0, 6)
-    const hexB = (0xbeef00 + idx).toString(16).slice(0, 6)
+    const mode = idx % 2 === 0 ? 'prefix' : 'suffix'
+    const hex = (0xf0000000 + idx * 7919).toString(16).padStart(8, '0').slice(0, 8)
     return {
       id: `bench-pat-${idx}`,
       mode,
-      prefix: mode === 'suffix' ? '' : hexA,
-      suffix: mode === 'suffix' || mode === 'both' ? hexB : '',
+      prefix: mode === 'prefix' ? hex : '',
+      suffix: mode === 'suffix' ? hex : '',
       label: `Bench #${idx + 1}`,
     }
   })
@@ -21,72 +20,82 @@ const buildPatterns = (count: number): ActiveWorkerPattern[] => {
   return compiled.compiledPatterns
 }
 
-interface BenchResult {
-  patternCount: number
-  attempts: number
-  elapsedMs: number
-  attemptsPerSec: number
-  usPerAttempt: number
-  allPatternsCheckedInSinglePass: boolean
+const runStringBench = (patternCount: number, iterations: number) => {
+  const active = buildNonMatchingPatterns(patternCount)
+  const candidates = Array.from({ length: 16 }, (_, i) => `0123456789abcdef0123456789abcdef0123456${i.toString(16)}`)
+  for (let i = 0; i < 10_000; i += 1) matchAddressAgainstRules(candidates[i & 15], active)
+
+  const t0 = performance.now()
+  let hits = 0
+  for (let i = 0; i < iterations; i += 1) {
+    if (matchAddressAgainstRules(candidates[i & 15], active) !== null) hits += 1
+  }
+  const elapsedMs = performance.now() - t0
+  assert.equal(hits, 0, `Expected 0 hits in non-matching string benchmark (${patternCount})`)
+  return {
+    patternCount,
+    elapsedMs,
+    opsPerSec: Math.round((iterations / Math.max(0.01, elapsedMs)) * 1000),
+    nsPerCheck: (elapsedMs * 1_000_000) / iterations,
+  }
 }
 
-const runCase = (patternCount: number, targetAttempts: number): BenchResult => {
-  const activePatterns = buildPatterns(patternCount)
-  // Fixed deterministic base scalar (not a real key, benchmark seed only)
-  const warmupStepper = createVanityStepper(undefined, BigInt(0x123456789abc))
-  warmupStepper.stepBatch(activePatterns, 10_000)
+const runStepperBench = (patternCount: number, targetAttempts: number) => {
+  const active = buildNonMatchingPatterns(patternCount)
+  const warmup = createVanityStepper(undefined, BigInt(0x123456789abc))
+  warmup.stepBatch(active, 5_000)
 
   const stepper = createVanityStepper(undefined, BigInt(0x23456789abcd))
-  const batchSize = 5_000
   let totalAttempts = 0
+  let totalMatches = 0
   let lastCounters: Record<string, { tested: number; hits: number }> = {}
 
   const t0 = performance.now()
   while (totalAttempts < targetAttempts) {
-    const step = Math.min(batchSize, targetAttempts - totalAttempts)
-    const res = stepper.stepBatch(activePatterns, step)
+    const step = Math.min(2_048, targetAttempts - totalAttempts)
+    const res = stepper.stepBatch(active, step)
     totalAttempts += res.attemptsDone
+    totalMatches += res.matches.length
     lastCounters = res.patternStats
   }
   const elapsedMs = performance.now() - t0
-  const attemptsPerSec = Math.round((totalAttempts / elapsedMs) * 1000)
-  const usPerAttempt = (elapsedMs * 1000) / totalAttempts
-
-  const counterIds = activePatterns.map((p) => p.id)
-  const allPatternsCheckedInSinglePass = counterIds.every((id) => lastCounters[id]?.tested === totalAttempts)
+  assert.equal(totalMatches, 0, `Expected 0 hits in non-matching stepper benchmark (${patternCount})`)
   assert.equal(
-    allPatternsCheckedInSinglePass,
+    active.every((p) => lastCounters[p.id]?.tested === totalAttempts),
     true,
-    `Expected all ${patternCount} patterns to have tested === ${totalAttempts} in one pass`
+    `Expected all ${patternCount} patterns tested === ${totalAttempts}`
   )
-
   return {
     patternCount,
     attempts: totalAttempts,
     elapsedMs,
-    attemptsPerSec,
-    usPerAttempt,
-    allPatternsCheckedInSinglePass,
+    attemptsPerSec: Math.round((totalAttempts / Math.max(0.01, elapsedMs)) * 1000),
+    usPerAttempt: (elapsedMs * 1000) / totalAttempts,
   }
 }
 
 const main = (): void => {
-  const attemptsPerCase = 100_000
-  console.log(`=== Vanity Single-Pass Matcher Benchmark (${attemptsPerCase.toLocaleString()} attempts, 1 thread) ===`)
-  const one = runCase(1, attemptsPerCase)
-  const thirty = runCase(30, attemptsPerCase)
-  const pctRetained = (thirty.attemptsPerSec / Math.max(1, one.attemptsPerSec)) * 100
-  const overheadPct = ((one.attemptsPerSec - thirty.attemptsPerSec) / Math.max(1, one.attemptsPerSec)) * 100
+  const counts = [1, 30, 100, 500] as const
+  const stringIterations = 500_000
+  const stepperAttempts = 100_000
 
-  console.log(
-    `1 pattern  : ${one.attempts.toLocaleString()} attempts in ${one.elapsedMs.toFixed(1)} ms -> ${one.attemptsPerSec.toLocaleString()} attempts/sec (${one.usPerAttempt.toFixed(2)} us/attempt) | singlePass=${one.allPatternsCheckedInSinglePass}`
-  )
-  console.log(
-    `30 patterns: ${thirty.attempts.toLocaleString()} attempts in ${thirty.elapsedMs.toFixed(1)} ms -> ${thirty.attemptsPerSec.toLocaleString()} attempts/sec (${thirty.usPerAttempt.toFixed(2)} us/attempt) | singlePass=${thirty.allPatternsCheckedInSinglePass}`
-  )
-  console.log(
-    `Comparison : 30-pattern throughput retains ${pctRetained.toFixed(1)}% of 1-pattern speed (delta: ${overheadPct >= 0 ? '-' : '+'}${Math.abs(overheadPct).toFixed(1)}%)`
-  )
+  console.log(`=== Indexed Address Matcher Benchmark (${stringIterations.toLocaleString()} non-matching checks) ===`)
+  for (const c of counts) {
+    const r = runStringBench(c, stringIterations)
+    console.log(
+      `  patterns=${String(r.patternCount).padStart(3)} : ${r.opsPerSec.toLocaleString().padStart(10)} checks/sec | ${r.elapsedMs.toFixed(1).padStart(6)} ms | ${r.nsPerCheck.toFixed(1)} ns/check`
+    )
+  }
+
+  console.log(`\n=== Single-Pass Vanity Stepper Benchmark (${stepperAttempts.toLocaleString()} non-matching attempts, 1 thread) ===`)
+  const results = counts.map((c) => runStepperBench(c, stepperAttempts))
+  const baseline = results[0]
+  for (const r of results) {
+    const pct = (r.attemptsPerSec / Math.max(1, baseline.attemptsPerSec)) * 100
+    console.log(
+      `  patterns=${String(r.patternCount).padStart(3)} : ${r.attemptsPerSec.toLocaleString().padStart(10)} attempts/sec | ${r.elapsedMs.toFixed(1).padStart(6)} ms | ${r.usPerAttempt.toFixed(2)} us/attempt (${pct.toFixed(1)}% vs 1-pat)`
+    )
+  }
 }
 
 main()
diff --git a/scripts/test-vanity-plan.ts b/scripts/test-vanity-plan.ts
index cc8bc53..d088d19 100644
--- a/scripts/test-vanity-plan.ts
+++ b/scripts/test-vanity-plan.ts
@@ -84,10 +84,17 @@ const runUnitTests = (): void => {
   assert(Boolean(chipFeas?.prefix.blocked && chipFeas.prefix.band === 'red'), '10-char prefix chip must be red and blocked')
   assert(over9Plan.patterns.length === 1 && over9Plan.patterns[0]?.patternKind === 'suffix', 'Over-9 prefix must be excluded from active plan')
 
-  // 4. 100-pattern cap keeping easiest first + combined estimate (~1 / sum of probabilities)
+  // 4. 500-pattern cap keeping easiest first + combined estimate (~1 / sum of probabilities)
   const manyWallets: string[] = [
     ...SAMPLE_WALLETS,
-    ...Array.from({ length: 18 }, (_, i) => `0x${(0x2000 + i * 17).toString(16).padStart(4, '0')}${'abcdef1234567890abcdef1234567890'.slice(0, 32)}${(0x5000 + i * 29).toString(16).padStart(4, '0')}`),
+    ...Array.from({ length: 140 }, (_, i) => {
+      const a = (0x2000 + i * 37).toString(16).padStart(4, '0')
+      const b = (0x3000 + i * 53).toString(16).padStart(4, '0')
+      const c = (0x4000 + i * 71).toString(16).padStart(4, '0')
+      const d = (0x5000 + i * 97).toString(16).padStart(4, '0')
+      const e = (0x6000 + i * 113).toString(16).padStart(4, '0')
+      return `0x${a}${b}${c}abcdef12345678901234${e}${d}`
+    }),
   ]
   const manyMap: TypesPerAddressMap = {}
   for (let i = 0; i < manyWallets.length; i += 1) {
@@ -95,14 +102,14 @@ const runUnitTests = (): void => {
     if (!w) continue
     manyMap[w] = {
       enabledKinds: [...ALL_VANITY_PLAN_KINDS],
-      prefixLen: (i % 4) + 2,
-      suffixLen: ((i + 1) % 4) + 2,
-      bothPrefixLen: 2,
+      prefixLen: 4,
+      suffixLen: 4,
+      bothPrefixLen: 2 + (i % 2),
       bothSuffixLen: 2,
-      fixedCount: 3 + (i % 3),
+      fixedCount: 4,
       fixedStrategy: i % 2 === 0 ? 'ends' : 'smart',
-      containsLen: 3,
-      containsOffset: 4 + (i % 20),
+      containsLen: 4,
+      containsOffset: 4 + (i % 16),
     }
   }
   const cappedPlan = buildPlan(manyWallets, manyMap, { speed: 100_000 })
@@ -122,7 +129,7 @@ const runUnitTests = (): void => {
     `Combined estimate mismatch: got ${cappedPlan.combined.combinedExpectedAttempts}, expected ${expectedCombined}`
   )
 
-  // 5. Appending plan patterns beyond 30 up to 100 with deduplication
+  // 5. Appending plan patterns beyond 30 up to 500 with deduplication
   const firstThirty = cappedPlan.patterns.slice(0, 30)
   const nextTwenty = cappedPlan.patterns.slice(25, 45)
   const merged = mergePlanPatternsIntoRows({
diff --git a/scripts/test-vanity-shared-plan.ts b/scripts/test-vanity-shared-plan.ts
index abc0813..084cf16 100644
--- a/scripts/test-vanity-shared-plan.ts
+++ b/scripts/test-vanity-shared-plan.ts
@@ -22,8 +22,8 @@ const makePatterns = (count: number): VanityPatternInput[] =>
   }))
 
 const runTests = (): void => {
-  assert.ok(MAX_VANITY_PATTERNS >= 35, `MAX_VANITY_PATTERNS must support 30+ patterns, got ${MAX_VANITY_PATTERNS}`)
-  assert.equal(MAX_PLAN_PATTERNS, MAX_VANITY_PATTERNS, 'Address plan cap (MAX_PLAN_PATTERNS) must match MAX_VANITY_PATTERNS (100)')
+  assert.equal(MAX_VANITY_PATTERNS, 500, `MAX_VANITY_PATTERNS must be 500, got ${MAX_VANITY_PATTERNS}`)
+  assert.equal(MAX_PLAN_PATTERNS, MAX_VANITY_PATTERNS, 'Address plan cap (MAX_PLAN_PATTERNS) must match MAX_VANITY_PATTERNS (500)')
   assert.equal(INLINE_QUERY_MAX_PATTERNS, 5, 'Inline query must be capped at 5 patterns')
   assert.equal(VANITY_SHARED_PLAN_TTL_DAYS, 30, 'Shared plans must expire in 30 days')
 

```
