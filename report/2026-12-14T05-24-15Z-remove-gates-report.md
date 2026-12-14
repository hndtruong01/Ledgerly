# Remove Typed Delete Gates and Estimate-Based Vanity Run Blocks

Generated: `2026-12-14T05-24-15Z`

---

## 1. Grep Output — Before & After

### Before Edits (`app/`, `components/`, `lib/`, `hooks/`)

#### (1) Typed-Confirmation Delete Gates
Previously migrated files (`bulk-delete-dialog.tsx`, `sheet-migration-dialog.tsx`, `batches-cleanup-bar.tsx`, `vault-list.tsx`, `storage-management-panel.tsx`, `address-book-panel.tsx`, `vanity-history-tab.tsx`) already used `lib/delete-confirmation.ts` + `components/vault/plain-bulk-delete-confirm.tsx` (single deletes run immediately with undo toast; `>= 10` items show one plain count-confirm button). One remaining typed-confirm gate was found:

```text
components/vault/exposure-ledger-modal.tsx:31:  const [confirmInput, setConfirmInput] = useState('')
components/vault/exposure-ledger-modal.tsx:39:      if (wipeSecret) setConfirmInput('')
components/vault/exposure-ledger-modal.tsx:114:          <input ... value={confirmInput} ... placeholder='Type "CONFIRM" to wipe stored secret' />
components/vault/exposure-ledger-modal.tsx:115:          disabled={migrating || (wipeSecret && confirmInput.trim().toUpperCase() !== 'CONFIRM')}
components/vault/exposure-ledger-modal.tsx:122:          setConfirmInput('')
```

#### (2) Estimate-Based Vanity Run Blocks
Remaining Base58 `confirmedOver24h`, feasibility `blocked` gates, and pattern-level `confirmedOver9` / `startBlocked` / `activeBlocked` / red-chip disables across:

- `components/vault/vanity-base58-panel.tsx`: `confirmedOver24h` state, `"Confirm to enable Start"` checkbox, `startDisabled` blocking on `b58Feasibility?.blocked`, `exceeds30d`, and `exceeds24h && !confirmedOver24h`
- `components/vault/vanity-panel.tsx`: `confirmedOver24h`, `confirmedOver24hRef`, `over9Pos`, `exceeds24h`, `exceeds30d`, `startBlocked`, `activeBlocked`, `bypassConfirm`
- `components/vault/vanity-safeguards-bar.tsx`: `confirmedOver24h` / `onChangeConfirmedOver24h` and confirmation checkbox
- `components/vault/vanity-sticky-dock.tsx`: `needsConfirmOver24h` and `"Confirm >24h"` jump button
- `components/vault/vanity-feasibility-bar.tsx`: `confirmed` / `onChangeConfirmed` / `disabled` checkbox and `'BLOCKED (>9)'`
- `components/vault/vanity-pattern-row.tsx`: `confirmedOver9` / `onChangeConfirmedOver9`, `'BLOCKED (>9)'` badge, `!rowFeasibility?.blocked` in `canStartSingle`
- `components/vault/vanity-pattern-list.tsx`, `vanity-manual-patterns-section.tsx`, `vanity-invalid-patterns-section.tsx`, `vanity-secondary-panels.tsx`: `confirmedOver9` / `confirmedOver24h` prop plumbing
- `components/vault/vanity-design-wizard.tsx`: `startBlocked`, `confirmedOver24h` / `exceeds30d || (exceeds24h && !confirmedOver24h)` gate
- `components/vault/vanity-address-plan-card.tsx`: `isRed` chip `disabled={disabled || isRed}` and `'Blocked (>9)'`
- `components/vault/vanity-address-plan-panel.tsx`: `' · 9-pos limit'` header suffix
- `components/vault/quick-use-pick-positions-card.tsx`: `disabled={result.feasibility.blocked}`
- `lib/vanity-positions/feasibility.ts`, `lib/vanity-fixed-positions.ts`, `lib/vanity-plan/build-plan.ts`, `lib/vanity-plan/row-filter.ts`, `lib/vanity-perf-mode.ts`

### After Edits (`app/`, `components/`, `lib/`, `hooks/`)

```text
$ echo "=== GREP TYPED CONFIRM AFTER ==="; grep -rnIE 'Type DELETE|confirmDeleteText|confirmText|type to confirm|Type "CONFIRM"|Type CONFIRM|confirmInput' app components lib hooks --exclude-dir=node_modules --exclude-dir=.next || echo "(0 matches)"; echo "=== GREP ESTIMATE BLOCKS AFTER ==="; grep -rnIE 'confirmedOver24h|confirmedOver9|startBlocked|activeBlocked|Confirm to enable Start|BLOCKED \(>9\)|exceeds24h.*confirm|blocked.*>9' app components lib hooks --exclude-dir=node_modules --exclude-dir=.next || echo "(0 matches)"
=== GREP TYPED CONFIRM AFTER ===
(0 matches)
=== GREP ESTIMATE BLOCKS AFTER ===
(0 matches)
```

---

## 2. Changed Files & Diff Summary

Note: This workspace contains no `.git` directory (`git diff --stat` unavailable). File inventory and SHA-256 digests are listed below:

| File | Change Summary | SHA-256 |
| --- | --- | --- |
| `components/vault/exposure-ledger-modal.tsx` | Removed `confirmInput` state, `'Type "CONFIRM" to wipe stored secret'` input, and button `disabled` gate | `4c0bcb3cb7ac2f6463b85c9a686e2fd0eb506225ec05ce805bc3e018cd697bd6` |
| `lib/vanity-estimate-allow.ts` | New 54-line pure helper `evaluateVanityRunAllowance`: blocks only invalid patterns (`!valid`), returns warning metadata for >24h / >30d / >9 pos | `0dc01d1877198ee1129c73e4ac2c0b74912982a9e4c4ae192570c8d7efe1560e` |
| `lib/vanity-positions/feasibility.ts` | Changed `count > 9` from `blocked: true` to `blocked: false` with non-blocking high-compute warning note | `1c93ab5ff6ee7b2b7fef0d2c54d2dff1af6dcb56ce2ecc6d98c805ed94b2666e` |
| `lib/vanity-fixed-positions.ts` | Updated `count > 9` copy from blocking message to high-compute warning note | `c7fe4a3e23136c2800fa5bc947c24d338c94247d976757c6716e49953dcc20ca` |
| `lib/vanity-plan/build-plan.ts` | Set `EMPTY_FEASIBILITY.blocked = false`; kept >9-position/red patterns eligible unless excluded manually | `460ab961ea6d803d07db1cc850fa44c8e4f25c63a6798280351d07f3c2a0e365` |
| `lib/vanity-plan/row-filter.ts` | Replaced `'Blocked (>9 pos)'` label with formatted ETA and `(>9 pos)` warning note | `500eaa5aaa0c679656950b1b2d4b8a734ea16b872a30bb5e034264c00e6811f9` |
| `lib/vanity-perf-mode.ts` | Renamed `confirmedOver9` parameter in `getMemoizedRowFeasibility` to `warningOnly` | `ed47cf7a3410ab2e9df9b218eb7afe63a343d3249ba16a9e16518ce5a51fa50b` |
| `components/vault/vanity-base58-panel.tsx` | Removed `confirmedOver24h` state/checkbox and estimate Start block via `evaluateVanityRunAllowance`; kept warning banner | `d6e24af2b91a5c1213a9c98e53b40970e2cf469a94e27bd71844f54ecb3087f5` |
| `components/vault/vanity-panel.tsx` | Removed `confirmedOver24h`, `startBlocked`, `activeBlocked`, `bypassConfirm`; `handleStart` & Start buttons gate only on `!validation.valid` | `bd4b5a72d8d95affdb92f5e4817853852c09c772aab613cfa2efdaff1c93a2a7` |
| `components/vault/vanity-safeguards-bar.tsx` | Removed >24h confirm checkbox; renders >24h / >30d notices as `role="status"` warnings; Stop Limits untouched | `89d24a25b0ca9cb46c8946d1a863c2157c186d0c42e766c355e6ce05fd0390b4` |
| `components/vault/vanity-sticky-dock.tsx` | Removed `needsConfirmOver24h` prop and `"Confirm >24h"` jump button | `6a3b519c320f2e2b06f307242d2f20c435af65a3a0c866be220198db989d8259` |
| `components/vault/vanity-feasibility-bar.tsx` | Removed confirm checkbox and `'BLOCKED (>9)'` text; displays `High compute (>9)` warning banner | `f0d4bb5d660f4147cc8e0999a8d2399b3c264d6dffafe62e2425661f88ec73f1` |
| `components/vault/vanity-pattern-row.tsx` | Removed `confirmedOver9` prop, `'BLOCKED (>9)'` badge, and `!rowFeasibility?.blocked` gate from `canStartSingle` | `4ed10fc0b10a3c6fa8291a021b8c7c1b36bc987ead89291d50e7b04bbc610db9` |
| `components/vault/vanity-pattern-list.tsx` | Removed unused `confirmedOver9` prop plumbing | `6789e3b960acb5653845c821a3d6b776a4fb316daf95478021f110658c456b60` |
| `components/vault/vanity-manual-patterns-section.tsx` | Removed unused `confirmedOver9` / `confirmedOver24h` prop plumbing | `de7119dac7ae123a47680adda4d402ba94f9fa254442e9d3454600eafbdd0d8c` |
| `components/vault/vanity-invalid-patterns-section.tsx` | Removed unused `confirmedOver9` / `confirmedOver24h` prop plumbing | `2d01792e5dd0de2afc879d8b2e89a979af8821bc613699831d37f026c49fefa2` |
| `components/vault/vanity-secondary-panels.tsx` | Removed unused `confirmedOver24h` / `confirmedOver9` props passed to subpanels | `74f32b677bdf17bfd2c92a9eea591221df89977aca6a317491b58480582bf1dc` |
| `components/vault/vanity-design-wizard.tsx` | Removed `confirmedOver24h` / `startBlocked` gating; Start gates solely on `!validation.valid`, estimates remain `role="status"` warnings | `6b04dabdf1aca0edbd5175c0f8a0e91ef440f070e09258f4725b3095ff6b1600` |
| `components/vault/vanity-address-plan-card.tsx` | Removed `isRed` chip `disabled` state and `'Blocked (>9)'` copy; shows ETA/warning styling only | `8000712937e7d1d0b42c108e8544264d83164b08f9a89ada27ecaf998bb3b6eb` |
| `components/vault/vanity-address-plan-panel.tsx` | Removed `' · 9-pos limit'` header suffix | `fc2ba585fc12f0bfdb2c072dd379abdcf3b73ed4f7283eef17536e108dee02d9` |
| `components/vault/quick-use-pick-positions-card.tsx` | Removed `disabled={result.feasibility.blocked}` from `"Open in Vanity"` and `"Open in New Tab"` | `18e6d2c646e5fe92e1af3f7c11a32dd13ab5ef9eeaa02cd9b73067218f4ef431` |
| `scripts/test-remove-gates.ts` | New offline test covering delete threshold (1, 9, 10, 500), non-blocking estimate helper, Base58 >24h, plan red band, and repo scan | `dea5c0db2557e29754e13eaee2d54eecff38fa8af443134994f62dc9bf6f9b14` |
| `scripts/test-vanity-matches-ui.tsx` | Removed obsolete `needsConfirmOver24h` prop from `<VanityStickyDock>` test render | `dc3a764b17c15ac802b3aa469679a904f20c0e47121e4dbe9688ab50d391e98a` |

---

## 3. Verification Outputs

### Offline Unit & Scan Tests

```text
$ bun run scripts/test-remove-gates.ts && bun run scripts/test-delete-confirmation.ts && bun run scripts/test-vanity-positions.ts && bun run scripts/test-vanity-plan.ts && bun run scripts/test-vanity-plan-sources.ts && bun run scripts/test-vanity-target-groups.ts && bun run scripts/test-vanity-perf-mode.ts; echo EXIT:$?
PASS: Delete confirmation threshold (1 immediate, 9 immediate, 10 confirm, 500 confirm)
PASS: Vanity estimate allowance never blocks valid patterns (Feasible, >24h, >30d, >9 pos) and blocks invalid input
PASS: Feasibility, Base58 >24h, and Address Plan red-band patterns remain non-blocking
PASS: Zero typed-confirm delete gates or estimate-based Start blocks in app/components/lib/hooks
PASS threshold constant equals 10
PASS 1 item runs immediately without dialog (needsDeleteConfirmation(1) === false)
PASS 9 items run immediately without dialog (needsDeleteConfirmation(9) === false)
PASS 10 items open plain dialog (needsDeleteConfirmation(10) === true)
PASS 500 items open plain dialog (needsDeleteConfirmation(500) === true)
PASS 0, negative, and NaN do not request confirmation
PASS all delete UI components contain zero typed-confirmation inputs or DELETE word prompts

Summary: 7 passed, 0 failed
[PASS] All vanity positions & feasibility tests passed with known answers.
PASS: All lib/vanity-plan unit tests passed (6 kinds, dedupe, 9-pos block, 500-cap easiest first, append >30, combined estimate, source tagging).
Matcher Speed Benchmark (1, 10, and 30 patterns):
  - 1 pattern(s): 3,763,337 checks/sec (66.43 ms for 250,000 checks, hits=0)
  - 10 pattern(s): 389,320 checks/sec (642.15 ms for 250,000 checks, hits=250000)
  - 30 pattern(s): 110,835 checks/sec (2255.61 ms for 250,000 checks, hits=250000)
PASS: Address Plan MongoDB-only sourcing, unlimited wallet selection (25+), custom pick types, & multi-address paste unit tests passed.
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
PASS: isPerformanceModeActive is false at 100 patterns
PASS: isPerformanceModeActive is true above 100 patterns (101)
PASS: isPerformanceModeActive is true at 500 patterns
PASS: shouldSkipHeavyRecalcWhileRunning skips heavy work when >100 patterns and running
PASS: shouldSkipHeavyRecalcWhileRunning allows recalculation when idle
PASS: shouldSkipHeavyRecalcWhileRunning stays off <=100 patterns
PASS: Standard live log interval is 250ms (4Hz)
PASS: Performance mode live log interval is 500ms (2Hz max)
PASS: 500 patterns compiled cleanly for benchmark
PASS: Pattern signature changes when effectiveSpeed changes
PASS: getMemoizedRowFeasibility returns identical cached object on signature hit
PASS: getMemoizedRowFeasibility recomputes on signature miss (speed change)
PASS: getMemoizedCombinedEstimate returns cached result
PASS: getMemoizedCombinedEstimate updates when speed changes
PASS: Phone 8-core caps at 6 (cores - 2) with Balanced=4 and visible note
PASS: Phone 4-core caps at 2 (cores - 2) and clamps Balanced default to 2
PASS: Desktop 1280px 8-core stays uncapped at 8 workers
PASS: Live log snapshots/sec reduced from 4Hz to 2Hz in Performance mode
PASS: 500-pattern row renders dropped from 125 (expanded 4Hz) to 0 (Performance mode auto-collapsed 2Hz)
{"patterns":500,"liveLogSnapshotsPerSecBefore":4,"liveLogSnapshotsPerSecAfter":2,"rowRenders1sRunBefore":125,"rowRenders1sRunAfter":0,"visiblePageSizeWhenExpanded":25,"feasibilityCacheHitRatioNote":"100% cache hit for identical (patternSignature, speed)"}
EXIT:0
```

```text
$ bun run scripts/test-vanity-matches-ui.tsx; echo EXIT:$?
PASS case 1: toSafeFoundMatchCardData strips all secret keys and highlights EVM both case-insensitively
PASS case 2: CompactAddressView renders <mark> highlights for both EVM and Base58 addresses
PASS case 3: Found section groups by target group with hit headers, New badges, and zero leaked secrets
PASS case 4: windowing mounts 12/250 cards in DOM
PASS case 5: VanityStickyDock renders Found (7) counter button wired to scroll to Found section
EXIT:0
```

### TypeScript (`tsc --noEmit`)

```text
$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint (`eslint .`)

```text
$ ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```
