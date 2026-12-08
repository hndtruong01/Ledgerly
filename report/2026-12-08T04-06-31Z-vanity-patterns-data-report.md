# Vanity Patterns Data Layer Report

Generated: 2026-12-08T04-06-31Z
Note: Workspace has no `.git` repository; unified diffs are computed against pre-edit baseline copies in `/tmp/orig_p1_backup/` (plus inline edit diff for `lib/vanity.ts`).

## Summary of Changes
- Tagged every `VanityPatternInput` and `CompiledVanityPattern` with `source: 'plan' | 'manual'` (`resolvePatternSource`) and target group metadata (`tagVanityPatterns`, `partitionPatternSections`).
- Added pure per-group stats (`computeTargetGroupStats`, `sortGroupStatsResultsFirst`) computing `status` (`'searching' | 'done' | 'idle'`), `hits` vs `target`, normalized `progress`, `lastHitAtMs`, and deduplicated `matchedPatternLabels`.
- Added pure auto view mode resolver (`resolvePatternsViewMode`, `PATTERNS_AUTO_FULL_MAX = 10` — `'full'` up to 10 patterns, `'summary'` above 10, with `'full' | 'summary'` manual override) and Address Plan entry summarizer (`buildPlanEntrySummaries`).
- Added pure match-highlight range helper (`computePatternHighlightRanges`, `computeMatchHighlightRanges`, `normalizeHighlightRanges`) supporting `prefix`, `suffix`, `both`, and `fixed-positions` (EVM case-insensitive on 40-char hex body; Base58 case-sensitive on full address).

## File Checksums (SHA-256)
```
86392223b571b35c8799b0b3eb148e0e475a35e2c5a59b248f7cdc367099944e  lib/vanity-rules.ts
d6427720cf41f44a1527ed77f48e5c355c85d45b0d960612e44210a88e094255  lib/vanity-compile.ts
785cab0582151ee9c6d0cf51a2ab11c59f6bc65138f60e8f5dc9f84f389b19a9  lib/vanity.ts
e10fa37b899db4e809ffe4a58cd1c670204d041ee6a63af6045f1ecc11ac3007  lib/vanity-draft-types.ts
02005b19c859f8b7906e594368521132d95a90732673569e005f79afb6a5cdff  lib/vanity-draft-codec.ts
9242c7e55f6568d8418a73cb1dcac062fc4f542e890c3efe5e82fe796ebac9d3  lib/vanity-plan/build-plan.ts
53827294101a5f6b36ff72abaf075e0f03e842d73f3a57532b12dbd42fa42f00  lib/vanity-match-highlight.ts
23fbb3d0c1aa2f674dd5777a6f2287c416c01366663b031bb84ddd5807c11977  lib/vanity-patterns-stats.ts
6b5b6b3cfa4a0db16db52cc2f297342ed982b200e52463c52f0df120d079c538  lib/vanity-plan-summaries.ts
4d3c2b9e5fe986535495d2d51fcc38e9360d079eddaf0623b0503c08a396347c  lib/vanity-patterns-data.ts
fd8adb12e055d7ffda905fd3150f2ea5dd95cb49195798f236447a31a72dd11b  scripts/test-vanity-patterns-data.ts
```

## Diff (`diff -u`)
### Modified Files
```diff
--- /tmp/orig_p1_backup/lib/vanity-rules.ts	2026-12-08 04:02:05.833020508 +0000
+++ lib/vanity-rules.ts	2026-12-08 04:02:14.181773787 +0000
@@ -53,6 +53,7 @@
 export type VanityTargetGroupMode = 'and-all' | 'any' | 'min-k'
 export type VanityTargetGroupEnforcement = 'worker' | 'save-gate'
 export type VanityMultiAndEncoding = 'evm' | 'base58'
+export type VanityPatternSource = 'plan' | 'manual'
 
 export interface VanityTargetGroup {
   id: string
@@ -72,6 +73,7 @@
 export interface VanityPatternInput {
   id: string
   mode?: VanityPatternMode
+  source?: VanityPatternSource
   encoding?: VanityMultiAndEncoding
   prefix: string
   suffix: string
@@ -94,8 +96,14 @@
   targetGroupLabel?: string
 }
 
+export const resolvePatternSource = (pat: Pick<VanityPatternInput, 'id' | 'source' | 'sourceAddress' | 'batchTag'>): VanityPatternSource => {
+  if (pat.source === 'plan' || pat.source === 'manual') return pat.source
+  if (pat.sourceAddress?.trim() || pat.id.startsWith('plan-') || pat.batchTag?.startsWith('plan-')) return 'plan'
+  return 'manual'
+}
+
 export interface CompiledVanityPattern {
-  id: string; mode: VanityPatternMode; encoding?: VanityMultiAndEncoding; label: string; customLabel?: string
+  id: string; mode: VanityPatternMode; source?: VanityPatternSource; encoding?: VanityMultiAndEncoding; label: string; customLabel?: string
   cleanPrefix: string; cleanSuffix: string; length: number; freeChars: boolean; caseSensitive: boolean
   alphaCount: number; effectiveHexChars: number; probability: number; oddsOneIn: number
   matchingSpaceCount?: VanityAddressSpaceInfo; targetMatches?: number
--- /tmp/orig_p1_backup/lib/vanity-compile.ts	2026-12-08 04:02:05.833098167 +0000
+++ lib/vanity-compile.ts	2026-12-08 04:02:16.351384227 +0000
@@ -22,7 +22,7 @@
   type VanityPalindromeLengthMode,
 } from '@/lib/vanity-palindrome'
 import {
-  MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, WARN_VANITY_HEX_LENGTH,
+  MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, resolvePatternSource, WARN_VANITY_HEX_LENGTH,
   type CompiledVanityPattern, type VanityPatternInput, type VanityPatternMode,
   type VanitySearchConfigValidation, type VanityTargetGroup,
 } from '@/lib/vanity-rules'
@@ -58,6 +58,7 @@
     const targetMatches = typeof pat.targetMatches === 'number' && pat.targetMatches > 0 ? pat.targetMatches : undefined
     const customLabel = typeof pat.label === 'string' && pat.label.trim() ? pat.label.trim().slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined
     const srcMeta = {
+      source: pat.source ?? resolvePatternSource(pat),
       ...(pat.sourceAddress ? { sourceAddress: pat.sourceAddress } : {}),
       ...(pat.patternKind ? { patternKind: pat.patternKind } : {}),
       ...(pat.batchTag ? { batchTag: pat.batchTag } : {}),
--- /tmp/orig_p1_backup/lib/vanity-draft-codec.ts	2026-12-08 04:02:05.833171878 +0000
+++ lib/vanity-draft-codec.ts	2026-12-08 04:02:18.293268557 +0000
@@ -39,6 +39,7 @@
 const compactPattern = (p: VanityPatternInput, idx: number): CompactVanityPattern => ({
   i: (p.id || `pat-${idx}`).slice(0, 64),
   m: p.mode ?? 'prefix',
+  ...(p.source ? { src: p.source === 'plan' ? 'p' : 'm' } : {}),
   ...(p.prefix ? { p: p.prefix.slice(0, 64) } : {}),
   ...(p.suffix ? { s: p.suffix.slice(0, 24) } : {}),
   ...(p.encoding ? { e: p.encoding } : {}),
@@ -172,8 +173,10 @@
   const bt = typeof raw.bt === 'string' ? raw.bt.slice(0, 48) : (typeof raw.batchTag === 'string' ? raw.batchTag.slice(0, 48) : undefined)
   const gi = typeof raw.gi === 'string' ? raw.gi.slice(0, 48) : (typeof raw.targetGroupId === 'string' ? raw.targetGroupId.slice(0, 48) : undefined)
   const gl = typeof raw.gl === 'string' ? raw.gl.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : (typeof raw.targetGroupLabel === 'string' ? raw.targetGroupLabel.slice(0, MAX_VANITY_PATTERN_LABEL_LENGTH) : undefined)
+  const srcRaw = raw.src ?? raw.source
+  const source = srcRaw === 'p' || srcRaw === 'plan' ? 'plan' : srcRaw === 'm' || srcRaw === 'manual' ? 'manual' : undefined
   return {
-    id, mode, ...(encoding ? { encoding } : {}), prefix, suffix,
+    id, mode, ...(source ? { source } : {}), ...(encoding ? { encoding } : {}), prefix, suffix,
     ...(length !== undefined ? { length } : {}), ...(freeChars ? { freeChars: true } : {}),
     ...(caseSensitive ? { caseSensitive: true } : {}), ...(disabled ? { disabled: true } : {}),
     ...(label ? { label } : {}), ...(labelAuto ? { labelAuto: true } : {}),
--- /tmp/orig_p1_backup/lib/vanity-draft-types.ts	2026-12-08 04:02:05.833236376 +0000
+++ lib/vanity-draft-types.ts	2026-12-08 04:02:17.679413172 +0000
@@ -53,6 +53,7 @@
 export interface CompactVanityPattern {
   i: string
   m: VanityPatternMode
+  src?: 'p' | 'm'
   p?: string
   s?: string
   e?: 'evm' | 'base58'
--- /tmp/orig_p1_backup/lib/vanity-plan/build-plan.ts	2026-12-08 04:02:05.835766587 +0000
+++ lib/vanity-plan/build-plan.ts	2026-12-08 04:02:15.812354109 +0000
@@ -75,6 +75,7 @@
 
   const makeEntry = (pat: VanityPatternInput, detail?: string): PlannedVanityPattern => ({
     ...pat,
+    source: 'plan',
     label: formatPlanPatternLabel(sourceAddress, kind, detail),
     labelAuto: false, targetMatches, caseSensitive, sourceAddress, sourceShort,
     ...(cfg.addressLabel ? { sourceLabel: cfg.addressLabel } : {}),
--- a/lib/vanity.ts
+++ b/lib/vanity.ts
@@ -28,9 +28,9 @@
 import {
   addPatternToVanityList, compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatDurationEta, formatProbabilityReadout,
   MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS,
-  WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
+  resolvePatternSource, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
   type CompiledTargetGroupSummary, type CompiledVanityPattern, type VanityMatchMode, type VanityPatternCounter,
-  type VanityPatternInput, type VanityPatternMatchResult, type VanityPatternMode,
+  type VanityPatternInput, type VanityPatternMatchResult, type VanityPatternMode, type VanityPatternSource,
   type VanityPerPatternCounters, type VanitySearchConfigValidation,
   type VanityStopMode, type VanityStopReason, type VanityTargetGroup,
   type VanityTargetGroupEnforcement, type VanityTargetGroupMode,
@@ -40,11 +40,11 @@
   computePalindromeAnywhereProbability, CONFIRM_EXPECTED_SECONDS, createPatternCounters, findPalindromeSubstring,
   formatDurationEta, formatProbabilityReadout, matchAddressAgainstRules, MAX_ALLOWED_EXPECTED_SECONDS,
   MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, parseCharCountSpec,
-  scoreCandidatePrefix, serializeCharCountSpec, validateCharCountTargets, validatePalindromeOddLength,
+  resolvePatternSource, scoreCandidatePrefix, serializeCharCountSpec, validateCharCountTargets, validatePalindromeOddLength,
   VANITY_RESEED_INTERVAL, verifyAddressCharCounts, verifyAddressPalindrome, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
   type CompiledTargetGroupSummary, type CompiledVanityPattern, type FixedPositionMap, type VanityCharCountComparator, type VanityCharCountTarget,
   type VanityMatchMode, type VanityPalindromeLengthMode, type VanityPatternCounter, type VanityPatternInput,
-  type VanityPatternMatchResult, type VanityPatternMode, type VanityPerPatternCounters,
+  type VanityPatternMatchResult, type VanityPatternMode, type VanityPatternSource, type VanityPerPatternCounters,
   type VanitySearchConfigValidation, type VanityStopMode, type VanityStopReason, type VanityTargetGroup,
   type VanityTargetGroupEnforcement, type VanityTargetGroupMode,
 }
```

### New Files (`wc -l`)
- `lib/vanity-match-highlight.ts` (160 lines)
- `lib/vanity-patterns-stats.ts` (167 lines)
- `lib/vanity-plan-summaries.ts` (86 lines)
- `lib/vanity-patterns-data.ts` (126 lines)
- `scripts/test-vanity-patterns-data.ts` (148 lines)

## Command Outputs

```sh
$ bun run scripts/test-vanity-patterns-data.ts; echo EXIT:$?
PASS case 1: patterns tagged with source (plan/manual) & targetGroup and partitioned into sections
PASS case 2: per-group stats report searching/done/idle, hits/target, progress, lastHitAtMs, matched labels & result-float order
PASS case 3: auto view mode uses full rows up to 10 patterns, summary above 10, and respects manual overrides
PASS case 4: match-highlight helper covers prefix/suffix/both/fixed-positions for EVM (case-insensitive) & Base58 (case-sensitive)
PASS case 5: 500 patterns tagged, summarized (125 plan cards), grouped (125 groups), view=summary in 17.7ms
EXIT:0
```

```sh
$ npx tsc --noEmit; echo EXIT:$?
EXIT:0
```

```sh
$ npx eslint .; echo EXIT:$?
EXIT:0
```
