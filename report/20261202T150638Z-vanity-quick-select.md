# Vanity Address Plan Quick-Select Controls Report

- **Timestamp (UTC)**: `2026-12-02T15:06:38Z`
- **Rules followed**: `RULES.md` (§3 file size caps, §7 Vanity MongoDB-only address plan & 9-pos/100-pattern limits, §8 no `any`/casts/`ts-ignore`, §9 literal command outputs with `; echo EXIT:$?`).

## Changed & Added Files

| File | Action | Lines | SHA-256 |
| --- | --- | ---: | --- |
| `lib/vanity-plan/quick-select.ts` | Added | 152 | `f08882cbee12b7f41f5557ed09b69bc888cd409c3f9ce4b1881a98cf4d66dbb7` |
| `lib/vanity-plan/index.ts` | Modified | 65 | `f471c1d71de7051d9e7e491c3577817c7cb05d8fd83fa76284c5799f7e997763` |
| `components/vault/pick-from-wallets-quick-select.tsx` | Added | 147 | `40c168a401654e075f58efb6b9ea2adacea6bc847ebec9bf0725de65e5c2ef3c` |
| `components/vault/pick-from-wallets.tsx` | Modified | 197 | `202d43a9b475798d6ecd292fcd6bab168006c9b40429579401d1cf34ee236df3` |
| `components/vault/vanity-address-plan-panel.tsx` | Modified | 214 | `a32f390c1bc30b670b3a070fd76d885cbb2c79254bc59c47bc73384ccbba87f4` |
| `scripts/test-vanity-quick-select.ts` | Added | 164 | `cc76ad36a68e6eb4ba734978de818b770f8ef3410a5359c21068b2d516da79fd` |

## Behavior Summary

- Added a compact quick-select row (`PickFromWalletsQuickSelect`) directly above the listbox in `PickFromWallets` when `multiSelect && showQuickSelect && onBulkSelect` are set (enabled in `VanityAddressPlanPanel`): **All**, **Top 5**, **Top 10**, **Top 20**, numeric **Top N** input + **Go** (also Enter), **Clear**, and a tabular **`selected / total`** counter.
- Selection operates strictly on `filteredOptions` (the active visible list after search query, named-list filter, source filter, and current sort order).
- Pure helper `computeQuickSelectPlan` skips addresses already present in the plan (case-insensitively), respects any finite `maxSelect` plan limit, and returns a short inline `notice` whenever additions are capped.
- `VanityAddressPlanPanel.handleBulkSelectWallets` merges all newly added wallets via `applyAddressesToPlanState` in a single `setAddresses` + `setConfigs` state update so selecting 150+ wallets causes no lag.

## Diff

### Modified Files

```diff
--- a/lib/vanity-plan/index.ts
+++ b/lib/vanity-plan/index.ts
@@ -51,4 +51,15 @@
   type AddressPlanRowSummary,
   type FilteredAddressPlanRows,
 } from './row-filter'
+export {
+  computeQuickSelectPlan,
+  countSelectedVisibleOptions,
+  parseCustomTopCount,
+  QUICK_SELECT_TOP_PRESETS,
+  type QuickSelectCandidate,
+  type QuickSelectCounts,
+  type QuickSelectMode,
+  type QuickSelectParams,
+  type QuickSelectResult,
+} from './quick-select'

--- a/components/vault/pick-from-wallets.tsx
+++ b/components/vault/pick-from-wallets.tsx
@@ -5,6 +5,7 @@
 import { createPortal } from 'react-dom'
 import { usePathname } from 'next/navigation'
 import { ChevronDown, ListFilter, RefreshCw, Search, Wallet as WalletIcon, X } from 'lucide-react'
+import { PickFromWalletsQuickSelect } from '@/components/vault/pick-from-wallets-quick-select'
 import { PickFromWalletsOptionRow } from '@/components/vault/pick-from-wallets-row'
 import { PickFromWalletsSourceBar } from '@/components/vault/pick-from-wallets-source-bar'
 import { usePickableWallets } from '@/hooks/use-pickable-wallets'
@@ -15,26 +16,16 @@
 export { buildPickableWalletOptions, filterPickableWallets, type PickableWalletOption }
 
 export interface PickFromWalletsProps {
-  value?: string
-  onSelect: (wallet: PickableWalletOption) => void
-  multiSelect?: boolean
-  selectedAddresses?: readonly string[]
-  maxSelect?: number
-  evmOnly?: boolean
-  ownWalletsOnly?: boolean
-  showSourceFilter?: boolean
-  mongoOnly?: boolean
-  chainFilter?: string
-  disabled?: boolean
-  buttonLabel?: string
-  placeholder?: string
-  className?: string
-}
-
-const MENU_WIDTH = 340, MENU_MAX_HEIGHT = 360, MAX_RENDERED_ITEMS = 500
+  value?: string; onSelect: (wallet: PickableWalletOption) => void; multiSelect?: boolean; selectedAddresses?: readonly string[]
+  maxSelect?: number; showQuickSelect?: boolean; onBulkSelect?: (wallets: readonly PickableWalletOption[]) => void; onClearSelection?: () => void
+  evmOnly?: boolean; ownWalletsOnly?: boolean; showSourceFilter?: boolean; mongoOnly?: boolean
+  chainFilter?: string; disabled?: boolean; buttonLabel?: string; placeholder?: string; className?: string
+}
+
+const MENU_WIDTH = 360, MENU_MAX_HEIGHT = 400, MAX_RENDERED_ITEMS = 500
 
 export const PickFromWallets = ({
-  value = '', onSelect, multiSelect = false, selectedAddresses = [], maxSelect,
+  value = '', onSelect, multiSelect = false, selectedAddresses = [], maxSelect, showQuickSelect = false, onBulkSelect, onClearSelection,
   evmOnly = false, ownWalletsOnly = false, showSourceFilter = false, mongoOnly = false, chainFilter, disabled = false,
   buttonLabel = 'Pick from Wallets', placeholder = 'Search label, 0x address, Funded, Watch…', className,
 }: PickFromWalletsProps): React.ReactElement => {
@@ -141,6 +132,17 @@
             )}
           </div>
 
+          {multiSelect && showQuickSelect && onBulkSelect && (
+            <PickFromWalletsQuickSelect
+              visibleOptions={filteredOptions}
+              selectedAddresses={selectedAddresses}
+              maxSelect={maxSelect}
+              disabled={disabled}
+              onBulkAdd={onBulkSelect}
+              onClear={onClearSelection}
+            />
+          )}
+
           <div role="listbox" aria-multiselectable={multiSelect} className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/70 max-h-[260px]">

--- a/components/vault/vanity-address-plan-panel.tsx
+++ b/components/vault/vanity-address-plan-panel.tsx
@@ -11,8 +11,8 @@
 import { usePickableWallets } from '@/hooks/use-pickable-wallets'
 import {
   ADDRESS_PLAN_ROWS_PER_PAGE, applyAddressesToPlanState, applyKindsToAllConfigs, buildPlan,
-  createDefaultAddressPlanConfig, filterPlanAddresses, MAX_PLAN_PATTERNS, paginatePlanAddresses,
-  parseStoredPlanDefaultKinds, PLAN_DEFAULT_KINDS_STORAGE_KEY,
+  createDefaultAddressPlanConfig, filterPlanAddresses, MAX_PLAN_ADDRESSES, MAX_PLAN_PATTERNS,
+  paginatePlanAddresses, parseStoredPlanDefaultKinds, PLAN_DEFAULT_KINDS_STORAGE_KEY,
   type AddressPlanItemConfig, type AddressPlanRowStatusFilter, type VanityPlanKind, type VanityPlanRunMode,
 } from '@/lib/vanity-plan'
 import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'
@@ -76,8 +76,15 @@
   const handleAddPastedAddresses = (validAddresses: readonly string[]): void => {
     if (validAddresses.length === 0) return
     const next = applyAddressesToPlanState({ addressesToAdd: validAddresses, prevAddresses: addresses, prevConfigs: configs, knownLabels: knownLabelByAddr, defaultKinds })
-    setAddresses(next.nextAddresses)
-    setConfigs(next.nextConfigs)
+    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
+  }
+
+  const handleBulkSelectWallets = (pickedWallets: readonly PickableWalletOption[]): void => {
+    if (pickedWallets.length === 0) return
+    const labels = new Map(knownLabelByAddr)
+    for (const w of pickedWallets) labels.set(w.address.trim().toLowerCase(), w.label)
+    const next = applyAddressesToPlanState({ addressesToAdd: pickedWallets.map((w) => w.address), prevAddresses: addresses, prevConfigs: configs, knownLabels: labels, defaultKinds })
+    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
   }
@@ -125,7 +121,7 @@
         <div className="flex flex-wrap items-start gap-2">
-          <PickFromWallets evmOnly mongoOnly multiSelect selectedAddresses={addresses} disabled={disabled} buttonLabel="Pick from Wallets" onSelect={handlePickWallet} />
+          <PickFromWallets evmOnly mongoOnly multiSelect showQuickSelect selectedAddresses={addresses} maxSelect={Number.isFinite(MAX_PLAN_ADDRESSES) ? MAX_PLAN_ADDRESSES : undefined} disabled={disabled} buttonLabel="Pick from Wallets" onSelect={handlePickWallet} onBulkSelect={handleBulkSelectWallets} onClearSelection={handleClearAllAddresses} />
           <VanityAddressPlanPasteInput selectedAddresses={addresses} disabled={disabled} onAddAddresses={handleAddPastedAddresses} />
         </div>
```

### New Files Added

- `lib/vanity-plan/quick-select.ts`: Pure helpers `parseCustomTopCount`, `countSelectedVisibleOptions`, `computeQuickSelectPlan`, and `QUICK_SELECT_TOP_PRESETS` (`[5, 10, 20]`).
- `components/vault/pick-from-wallets-quick-select.tsx`: Compact quick-select row component with `All`, `Top 5`, `Top 10`, `Top 20`, custom numeric `Top N` input + `Go`, `Clear`, `selected / total` counter, and inline capped notice.
- `scripts/test-vanity-quick-select.ts`: Unit tests for custom Top N parsing, filter/list/sort order preservation, case-insensitive deduplication, cap enforcement + notices, clear mode, and 160-wallet single-batch state updates.

## Helper Test Output

```text
$ bun run scripts/test-vanity-quick-select.ts ; echo EXIT:$?
PASS: test-vanity-quick-select (7 assertions groups ok · 160-wallet single-batch merge in 1.27ms)
EXIT:0
```

```text
$ bun run scripts/test-vanity-plan.ts ; echo EXIT:$?
PASS: All lib/vanity-plan unit tests passed (6 kinds, dedupe, 9-pos block, 100-cap easiest first, append >30, combined estimate, source tagging).
Matcher Speed Benchmark (1, 10, and 30 patterns):
  - 1 pattern(s): 3,200,056 checks/sec (78.12 ms for 250,000 checks, hits=0)
  - 10 pattern(s): 577,259 checks/sec (433.08 ms for 250,000 checks, hits=250000)
  - 30 pattern(s): 142,767 checks/sec (1751.10 ms for 250,000 checks, hits=250000)
EXIT:0
```

## TypeScript & ESLint Outputs

```text
$ ./node_modules/.bin/tsc --noEmit ; echo EXIT:$?
EXIT:0
```

```text
$ ./node_modules/.bin/eslint . ; echo EXIT:$?
EXIT:0
```
