# Vanity Target Groups & Multi-AND Verification Report

- **Timestamp (UTC)**: `2026-12-07T15-34-18Z`
- **Git status note**: `/app/applet` has no `.git` directory (`fatal: not a git repository (or any of the parent directories): .git`), so `git diff --stat` and `git commit` are unavailable in this environment. File `sha256sum` values and full patch/file summaries are recorded below (note: Batch 1/2A happened before container restart cleared `/tmp/orig_backup`).

---

## 1. Real Function Trace (Matcher, Group State, Workers, Result Recording)

1. **Compiler & Group State**:
   - `sanitizeTargetGroups` (`lib/vanity-target-groups.ts`) — validates `mode` (`'and-all' | 'any' | 'min-k'`), `minRules`, `enforcement`, and shared `targetMatches`.
   - `extractFixedSlotsFromCompiled` & `analyzeTargetGroup` (`lib/vanity-target-groups.ts`) — skips fixed-position slot conflict checks when `group.mode === 'any'` or `'min-k'`, sets `minRules = 1` for `'any'`, and computes combined difficulty without double-counting `multi-substring-and` fixed prefix/suffix slots.
   - `compileTargetGroups` (`lib/vanity-target-groups.ts`) & `compileVanityConfig` (`lib/vanity-compile.ts`) — propagates `targetGroupMode`, `targetGroupMinRules`, `targetGroupEnforcement`, and `targetGroupTargetMatches` onto every `CompiledVanityPattern`.
   - `updateTargetGroupConfig` (`lib/vanity-target-ui-actions.ts`) & `VanityTargetGroupsBar` (`components/vault/vanity-target-groups-bar.tsx`) — exposes per-group `[ ALL | ANY | Min-K ]` segmented control and shared `Goal` stepper in the group header.

2. **Matchers & Multi-AND Row Evaluator**:
   - `resolveMultiAndParts`, `validateMultiSubstrings`, `computeMultiSubstringAndProbability`, `checkMultiSubstringAndMatch` (`lib/vanity-multi-and.ts`) — requires optional `prefix` + optional `suffix` + all AND `substrings` together; enforces EVM hex (`[0-9a-fA-F]`) with optional `caseSensitive` (EIP-55), or Base58 (`BASE58_ALPHABET`, excluding `0, O, I, l`, literal `0x`, case-sensitive by default unless `caseSensitive === false`).
   - `hasAnyTargetGroup`, `evaluateTargetGroupsAndStandalone`, `shouldCheckDigestCandidateWithTargets` (`lib/vanity-target-matcher.ts`) — evaluates ALL (`req = members.length`), ANY (`req = 1`, checks all rows in group without early break so every matching row is recorded), and Min-K groups independently alongside standalone OR rows.
   - `checkSinglePattern`, `matchAddressAgainstRules`, `matchAddressAgainstRulesNaive` (`lib/vanity-matcher.ts`) & `matchIndexedAddressPatterns` (`lib/vanity-indexed-matcher.ts`) — preserves raw case for EIP-55 fallback & evaluates Base58 strings without lowercasing or `0x` stripping.
   - `compileNibblePatterns`, `checkDigestSinglePattern`, `verifyDigestRulesMatch`, `matchDigestAgainstCompiled` (`lib/vanity-byte-matcher.ts`) — checks Keccak digest prefix nibbles + suffix nibbles + AND substrings for EVM `multi-substring-and`, while rejecting Base58 on raw EVM digests.

3. **Workers, Shared Pool State & Result Recording**:
   - `verifyAndFormatMatch` & `createVanityStepper` (`lib/vanity.ts`), `runBatch` (`lib/vanity-worker.ts`, `lib/vanity-seed-worker.ts`) — fixed seed-worker EIP-55 callback (`getAddress(acct.address).slice(2)`), forwards `matchedPatternIds` and `matchedLabels` on every match.
   - `createTargetPoolTrackerState`, `getGoalForStandalonePattern`, `getGoalForTargetGroup`, `recordQualifiedPoolMatch`, `areAllPoolTargetsSatisfied`, `filterRemainingPoolPatterns` (`lib/vanity-target-pool.ts`) — tracks group hits once per address (`perGroupHits[gid] += 1`) so an `'any'` group shares one target across members and drops cleanly together in `createVanityWorkerPool` (`lib/vanity-pool.ts`) and `createVanitySeedWorkerPool` (`lib/vanity-seed-pool.ts`).
   - `startVanityPool` (`lib/vanity-runner.ts`), `VanityMatchEntry` (`lib/vanity-sync.ts`, `components/vault/vanity-results-list.tsx`), `toVanityMatchMetaPayload` (`lib/vanity-match-meta-client.ts`), `sanitizeVanityMatchMetaDoc` (`lib/vanity-matches-bulk.ts`), `sanitizeVanityMatch` (`lib/vanity-db.ts`), `VanityResultTableRow` (`components/vault/vanity-result-row.tsx`), `VanityResultCard` (`components/vault/vanity-result-card.tsx`) — records and renders `matchedPatternIds` and `matchedLabels` for every result without storing secrets in metadata paths.

---

## 2. File Inventory & Change Summary (with sha256sum)

- **Created**:
  - `lib/vanity-target-pool.ts` (129 lines) — shared target goal tracker for ALL, ANY, Min-K, and standalone rules
  - `scripts/test-vanity-group-and.ts` (91 lines) — fixed-address table-driven offline verification suite (12 cases)
- **Modified in Batch 2B & Batch 3 (completing Batch 1 & 2A)**:
  - `lib/vanity-rules.ts`, `lib/vanity-target-groups.ts`, `lib/vanity-target-matcher.ts`, `lib/vanity-target-ui-actions.ts`
  - `lib/vanity-multi-and.ts`, `lib/vanity-compile.ts`, `lib/vanity-pattern-row-validate.ts`, `lib/vanity-positions/feasibility.ts`, `lib/vanity-prefix-scorer.ts`, `lib/vanity-indexed-matcher.ts`, `lib/vanity-matcher.ts`
  - `lib/vanity-byte-matcher.ts`, `lib/vanity.ts`, `lib/vanity-worker.ts`, `lib/vanity-seed-worker.ts`, `lib/vanity-pool.ts`, `lib/vanity-seed-pool.ts`, `lib/vanity-runner.ts`
  - `lib/db/mongo.ts`, `lib/vanity-db.ts`, `lib/vanity-sync.ts`, `lib/vanity-match-meta-client.ts`, `lib/vanity-matches-bulk.ts`, `lib/vanity-presets.ts`, `lib/vanity-preset-db-helpers.ts`, `lib/vanity-pattern-storage.ts`, `lib/vanity-shared-plan.ts`, `lib/vanity-bulk-parser.ts`
  - `components/vault/vanity-target-groups-bar.tsx`, `components/vault/vanity-multi-and-row.tsx`, `components/vault/vanity-pattern-row.tsx`, `components/vault/vanity-results-list.tsx`, `components/vault/vanity-result-row.tsx`, `components/vault/vanity-result-card.tsx`

```text
90f0b6e5edc79dd9c10aadf05fa73ee8e3ce4bc1f3e8210bde3de76e31ae1f58  lib/vanity-rules.ts
869eee173976da46b4db0851a419b5847883a56bda60e12b21a0ecf8653707b5  lib/vanity-target-pool.ts
a663886ffa9b134fc2bc0b3df7dcf7279c5b8b2a5a8ba03cf49811443eb2492f  lib/vanity-target-groups.ts
206e7f061d4fca473b894c327bbd94c664b5eb71e3dcfdf9884b913282707fdf  lib/vanity-target-matcher.ts
a0510c528fccac8f5c236e809ffb081f48c9c1833228067878e6fe2909de992d  lib/vanity-target-ui-actions.ts
488c5235b2da2201da0a22f3d23d4b98faf2f18f268c27eec78866bea7998753  lib/vanity-multi-and.ts
c4076dfbabfe2bca48def7ac3488ec44cc402f4262495cf3b938d4591c3e2739  lib/vanity-compile.ts
098f456a6fe6dcc772e8c5b0ed70cf83b053799886da1c0ecff5c18b146bb12b  lib/vanity-byte-matcher.ts
dabcac0c8bde2e76a11536750c7c8969719ab831dcda8f5ec0c1ab68261888fb  lib/vanity-matcher.ts
e4f70e266bd20c9c2d0adb741f8ecf625483b1278901eaa9b70686570d298608  lib/vanity-indexed-matcher.ts
9ef737553a3792318be698a29162afae438f2740c0e9967f544b65b4f5cb591b  lib/vanity.ts
7197f8c23c3abcf872c6ff1e24ece24f2039077031ac79e06c53a24c11b2d498  lib/vanity-worker.ts
7604aab2da654f6fdcc0ee6c721c863bd87641962adfbd701c715786b6b098c  lib/vanity-seed-worker.ts
c0369bcc1dee945dd3ff8fc933b7c28e0639d562c796e037c5b43c56e8dc0da9  lib/vanity-pool.ts
1eb0c7abafba9e668ff39c223d44c86171a450f7201b2da6a29489ea21ad18dc  lib/vanity-seed-pool.ts
bc52c2eb7ea3d84a023971e09770a148e1f69b8e01da1dfb464e467e69539fb7  lib/vanity-runner.ts
c40fdc2476a350b79408eac51f5aa44b69f99bb0c9ea8c6dfb0728da8b55f672  lib/db/mongo.ts
801ad2189310bcafc76a712b6bcadbee97d61f2441fed6be9324f1d590abb136  lib/vanity-db.ts
a35c4cd76631c353116dfdcff542fc8ea791b4a52cff2962446823d2a443f67f  lib/vanity-sync.ts
908fbe66fc72a8f5dbfd095245fe6ee181fcc6bc31e5299bba6b10614f0d318e  lib/vanity-match-meta-client.ts
0febe533931ca83541013df9e89de8e954b052f06cb073df0fe96c04b2c6cfac  lib/vanity-matches-bulk.ts
b31cccb0b8ebb9d236d4197b5b13896876916180d26a9b5f7d5569f42ba85bef  components/vault/vanity-target-groups-bar.tsx
04a8535804c39eff7005c2a2c44559ed6acdd7654819da30a9c67639ab  components/vault/vanity-multi-and-row.tsx
cbe3266b466011112ee47c31b31d88fbdc26c2ac4b91141f9d1b7d982986f570  components/vault/vanity-pattern-row.tsx
35a272339d3fe903e932a502560b9a28d08aca7279de157e468373057a8baa50  components/vault/vanity-results-list.tsx
d98a9eca09e095aa2c781009b4f46cf6cc040cf2f1fcd4746c838af456140ca2  components/vault/vanity-result-row.tsx
601c96e83ac91e5509c6b972afb4471c73451df12173ff578d54eae87e2a81cd  components/vault/vanity-result-card.tsx
43e8b71b81115caef08989fd3ba6bcba6cb03ae44caa1bc68603ba5bedda23c7  scripts/test-vanity-group-and.ts
```

---

## 3. Command Outputs & Test Results

### `bun run scripts/test-vanity-group-and.ts; echo EXIT:$?`

```text
PASS ALL partial rejected
PASS ALL full accepted with all ids
PASS ANY compiles without positional conflict and accepts 1 hit
PASS ANY records all matching rows when multiple hit
PASS Ungrouped standalone row matches independently alongside ALL group
PASS Single-row ALL group works
PASS Single-row ANY group works
PASS Multi-AND row requires prefix + suffix + substrings together
PASS Multi-AND row missing suffix is rejected
PASS Multi-AND EVM caseSensitive enforces exact EIP-55 case
PASS ANY group shares one targetMatches count across members and drops together
PASS Multi-AND Base58 rejects 0/O/I/l, keeps 0x literal, and enforces case sensitivity
EXIT:0
```

### `bun run scripts/test-vanity-target-groups.ts; echo EXIT:$?`

```text
PASS: 1a. groupPatternsByLabelPrefix groups shared #0x8999…5a0b prefix into 1 Target Group
PASS: 1b. All 7 rows assigned to the created Target Group
PASS: 1c. Overlapping fixed rules compile without conflict
PASS: 1d. Overlapping fixed rules merge to 8 effective positions (got 8)
PASS: 2. Contradictory fixed slots rejected with conflict error
PASS: 3a. Multi-target + standalone config compiles
PASS: 3b. Partial hit on AND-all Target A is rejected by worker byte/nibble matcher
PASS: 3c. Full hit on Target A (2/2 rules) is accepted with targetGroupId="tgt-a" and targetQualified=true
PASS: 3d. 1/3 hit on Min-2-of-3 Target B is rejected
PASS: 3e. 2/3 hit on Min-2-of-3 Target B is accepted
PASS: 3f. Standalone OR pattern matches independently alongside Target Groups
PASS: 4a. Save Gate mode emits partial 1/2 hit for UI display with targetQualified=false
PASS: 4b. Auto-Save batcher blocks partial hit (targetQualified=false) from remote storage
PASS: 4c. Auto-Save batcher saves qualified hit (targetQualified=true)
PASS: 5a. buildPlan(groupByAddress: true) groups generated patterns into a Target Group
PASS: 5b. UI action helpers assign, update, and ungroup cleanly
PASS: 5c. Metadata sanitizer preserves Target Group fields and strips all secrets
PASS: 5d. Live secp256k1 stepper finds real addresses satisfying combined Target Group rules
EXIT:0
```

### `bun run scripts/test-vanity-modes.ts; echo EXIT:$?`

```text
--- Testing Fixed Positions Mode ---
  ✓ parseFixedPositionsSpec parses string format correctly
  ✓ validateFixedPositions identifies 6 fixed positions
  ✓ Exact probability equals (1/16)^6
  ✓ Exact oddsOneIn is 16^6 = 16777216
  ✓ Known fixed address matches fixed positions constraints
  ✓ Highlights exact 6 positions
  ✓ Non-matching address correctly rejected
  ✓ Rejects non-hex char in fixed positions

--- Testing Multi-Substring AND Mode ---
  ✓ parseMultiSubstrings parses + delimited tokens
  ✓ validateMultiSubstrings validates 2 substrings totaling 8 chars
  ✓ Probability is valid (1 in 3827957)
  ✓ Known address containing both "cafe" and "babe" matches
  ✓ Highlights both substring ranges
  ✓ Address containing only 1 of 2 required substrings is rejected
  ✓ Rejects substrings with non-hex characters

--- Testing Per-Pattern Target Matches in Compiler ---
  ✓ Config with per-pattern targets compiles successfully
  ✓ Pattern 1 preserves targetMatches: 5
  ✓ Pattern 2 preserves targetMatches: 5

Summary: 18 passed, 0 failed.
EXIT:0
```

### `npx tsc --noEmit; echo EXIT:$?`

```text
EXIT:0
```

### `npx eslint .; echo EXIT:$?`

```text
EXIT:0
```
