# WalletPickerSection Verification & Real Selection Path Evidence

Generated: `2026-12-14T05-31-54Z`

---

## 1. Full Source of `components/vault/wallet-picker-section.tsx`

```tsx
// components/vault/wallet-picker-section.tsx — Inline collapsible wallet picker for Address plan (no popovers/portals)
'use client'

import React, { useDeferredValue, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronUp, ListFilter, RefreshCw, Search, Wallet as WalletIcon, X } from 'lucide-react'
import { PickFromWalletsQuickSelect } from '@/components/vault/pick-from-wallets-quick-select'
import { PickFromWalletsOptionRow } from '@/components/vault/pick-from-wallets-row'
import { usePickableWallets } from '@/hooks/use-pickable-wallets'
import { ALL_WALLETS_LIST_ID } from '@/lib/named-lists-definitions'
import { filterPickableWallets, type PickableWalletOption } from '@/lib/pickable-wallets'
import {
  filterOptionsByPickerTab,
  readWalletPickerSessionOpen,
  writeWalletPickerSessionOpen,
  type WalletPickerTab,
} from '@/lib/wallet-picker-section'

export interface WalletPickerSectionProps {
  selectedAddresses: readonly string[]
  maxSelect?: number
  disabled?: boolean
  onToggleAddress: (wallet: PickableWalletOption) => void
  onBulkSelect: (wallets: readonly PickableWalletOption[]) => void
  onRemoveAddresses?: (addresses: readonly string[]) => void
  onClearSelection: () => void
}

export const WalletPickerSection = ({
  selectedAddresses,
  maxSelect,
  disabled = false,
  onToggleAddress,
  onBulkSelect,
  onRemoveAddresses,
  onClearSelection,
}: WalletPickerSectionProps): React.ReactElement => {
  const [open, setOpen] = useState<boolean>(() => readWalletPickerSessionOpen())
  const [query, setQuery] = useState<string>('')
  const [listFilter, setListFilter] = useState<string>(ALL_WALLETS_LIST_ID)
  const [activeTab, setActiveTab] = useState<WalletPickerTab>('available')

  const { allOptions, totalBeforeListCount, namedLists, listCounts, addressBookSet, isLoading, refresh } =
    usePickableWallets({
      evmOnly: true,
      ownWalletsOnly: false,
      includeSheet: false,
      sourceFilter: 'mongodb',
      open: true,
    })

  const selectedSet = useMemo(
    () => new Set(selectedAddresses.map((a) => a.trim().toLowerCase()).filter(Boolean)),
    [selectedAddresses]
  )

  const deferredQuery = useDeferredValue(query)

  const filteredOptions = useMemo(
    () => filterPickableWallets(allOptions, deferredQuery, listFilter, addressBookSet),
    [allOptions, deferredQuery, listFilter, addressBookSet]
  )

  const availableTabOptions = useMemo(
    () => filterOptionsByPickerTab(filteredOptions, selectedSet, 'available'),
    [filteredOptions, selectedSet]
  )

  const inPlanTabOptions = useMemo(
    () => filterOptionsByPickerTab(filteredOptions, selectedSet, 'in_plan'),
    [filteredOptions, selectedSet]
  )

  const tabOptions = activeTab === 'in_plan' ? inPlanTabOptions : availableTabOptions

  const inPlanCount = selectedSet.size
  const tabAvailableCount = availableTabOptions.length
  const tabInPlanCount = inPlanTabOptions.length

  const handleToggleOpen = (): void => {
    const next = !open
    setOpen(next)
    writeWalletPickerSessionOpen(next)
  }

  const handleClose = (): void => {
    setOpen(false)
    writeWalletPickerSessionOpen(false)
  }

  const hasMaxSelect = typeof maxSelect === 'number' && Number.isFinite(maxSelect) && maxSelect > 0

  return (
    <div className="w-full rounded-lg border border-sky-500/30 bg-slate-950/80 overflow-hidden text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-900/70 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <WalletIcon className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="font-semibold text-slate-100 truncate">
            Pick from Wallets · {inPlanCount} in plan / {totalBeforeListCount} available
          </span>
          {isLoading && (
            <span className="text-[10px] text-sky-400 font-mono animate-pulse shrink-0">(syncing…)</span>
          )}
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggleOpen}
          className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold text-xs bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 cursor-pointer shrink-0"
        >
          <span>{open ? 'Done' : 'Open'}</span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {open && (
        <div className="p-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3 sm:top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search MongoDB wallet labels or 0x addresses…"
                className="w-full pl-8 pr-7 py-1.5 min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-800 rounded text-base sm:text-xs text-slate-100 placeholder:text-slate-500 font-mono focus:outline-none focus:border-sky-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear query"
                  className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 absolute right-1 top-0 bottom-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1 min-w-[140px]">
              <ListFilter className="w-3 h-3 text-sky-400 shrink-0" />
              <select
                aria-label="Filter by list"
                value={listFilter}
                onChange={(e) => setListFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-base sm:text-xs font-mono text-slate-200"
              >
                <option value={ALL_WALLETS_LIST_ID}>All MongoDB Wallets ({totalBeforeListCount})</option>
                {namedLists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({listCounts[l.id] ?? 0})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void refresh()}
              title="Refresh from MongoDB"
              aria-label="Refresh from MongoDB"
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-sky-300 cursor-pointer inline-flex items-center justify-center shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
            <div className="inline-flex rounded-md bg-slate-900 p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('available')}
                className={`min-h-[44px] sm:min-h-0 px-3 py-1 rounded text-xs font-medium cursor-pointer ${
                  activeTab === 'available'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Available ({tabAvailableCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('in_plan')}
                className={`min-h-[44px] sm:min-h-0 px-3 py-1 rounded text-xs font-medium cursor-pointer ${
                  activeTab === 'in_plan'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                In plan ({tabInPlanCount})
              </button>
            </div>

            <PickFromWalletsQuickSelect
              visibleOptions={filteredOptions}
              selectedAddresses={selectedAddresses}
              maxSelect={maxSelect}
              disabled={disabled}
              onBulkAdd={onBulkSelect}
              onBulkRemove={onRemoveAddresses}
              onClear={onClearSelection}
            />
          </div>

          <div
            role="listbox"
            aria-multiselectable="true"
            className="max-h-64 sm:max-h-72 overflow-y-auto divide-y divide-slate-800/60 rounded border border-slate-800/80 bg-slate-950/60"
          >
            {tabOptions.length === 0 ? (
              <div className="p-4 text-center text-slate-400 font-mono text-xs">
                {activeTab === 'in_plan'
                  ? 'No selected wallets currently in the address plan.'
                  : 'No available wallets found matching filter.'}
              </div>
            ) : (
              tabOptions.map((item) => {
                const lower = item.address.toLowerCase()
                const isSelected = selectedSet.has(lower)
                const capReached = hasMaxSelect && !isSelected && selectedSet.size >= (maxSelect ?? 0)
                return (
                  <PickFromWalletsOptionRow
                    key={item.rowKey}
                    item={item}
                    isSelected={isSelected}
                    capReached={capReached}
                    onSelect={() => {
                      if (!capReached) onToggleAddress(item)
                    }}
                  />
                )
              })
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] font-mono text-slate-400">
              {inPlanCount} wallet(s) chosen for plan
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md font-semibold text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done ({inPlanCount} selected)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
```

---

## 2. Diff Summary & File Digests

Workspace has no `.git` repository (`git diff --stat` unavailable). Changes verified by file summary and SHA-256 checksums:

| File | Summary of Changes | SHA-256 |
| --- | --- | --- |
| `components/vault/wallet-picker-section.tsx` | Added `onRemoveAddresses`; computed `availableTabOptions`/`inPlanTabOptions` on `filteredOptions` so `Available (N)` and `In plan (M)` reflect list/search filters accurately; passed `onBulkRemove={onRemoveAddresses}` to `PickFromWalletsQuickSelect` | `a54061e6d7ae1c889fd2c3b97ae48417f48964a54bb1b36dfcb98a77b84bf7ab` |
| `components/vault/pick-from-wallets-quick-select.tsx` | Added `onBulkRemove` support so `Clear` removes strictly selected addresses within `visibleOptions` (the active filtered list) | `57de350d5bb2f7fc8499155af3286805acfd0707712038a7d672f31dc641dfb7` |
| `components/vault/vanity-address-plan-panel.tsx` | Added `handleRemoveFilteredAddresses` using `removeAddressesFromPlanState` and passed `onRemoveAddresses` to `WalletPickerSection` | `42f95bcd973480063c02d7a2773a37be72762e59e9e0fa9a4a53a4d7abe2daaa` |
| `lib/vanity-plan/address-input.ts` | Added pure helper `removeAddressesFromPlanState` | `d0a53855b90fd399e01eaff6e985b1084e08ca456f3a0ef2e6a388cb9e23c417` |
| `lib/vanity-plan/index.ts` | Exported `removeAddressesFromPlanState` | `d602faa9903c4bc7599987a91a19ff38ceae1c23e0ef88bad3e486357a1f4f0c` |
| `scripts/test-dom-env.ts` | Added `happy-dom` browser test harness & React input/select change helpers | `2a493913500cb5124aeb223e67d2be258bbf7ecd290c783f4533bb43cf42ea9c` |
| `scripts/test-wallet-picker-wiring.ts` | Replaced helper-only parity test with full `WalletPickerSection` + `usePickableWallets` + `syncWithMongo` test (151 MongoDB wallets, 26 ETH list, quick-select controls, filtered Clear, zero Sheet calls) | `918720b90f90c564f18e7d9426a70e53d24d79931c365c8a841577db1619e286` |
| `package.json` | Added `"happy-dom"` to `devDependencies` for offline DOM component testing | `ec95d33198b335117fa3c2ab31be810283eb4c5a4ca46fe0bc7430c2c5532904` |

---

## 3. Literal Test, TypeScript, and ESLint Outputs

### Tests (One `PASS` line per test case)

```text
$ bun run scripts/test-wallet-picker-wiring.ts && bun run scripts/test-wallet-picker-section.ts && bun run scripts/test-vanity-quick-select.ts; echo EXIT:$?
PASS: WalletPickerSection renders 151 real MongoDB wallets via usePickableWallets with 151 Available / 0 In plan
PASS: ETH list filter narrows visible wallets to 26 with Available (26) / In plan (0)
PASS: Quick-select All, Top 5, Top 10, Top 20, custom Top N (22) act on filtered 26-wallet list with live tab counts
PASS: Quick-select Clear removes only filtered ETH wallets while preserving selections outside the filter
PASS: Zero Google Sheet loader calls during WalletPickerSection mount, filtering, and selection
Running test-wallet-picker-section...
PASS: filterOptionsByPickerTab correctly separates available wallets
PASS: filterOptionsByPickerTab correctly filters in-plan wallets
PASS: computeWalletPickerCounts accurately calculates inPlan and available counts
PASS: isMongoCountParity asserts exact match between available and Wallets MongoDB count
PASS: session storage helper writes and reads open state correctly
All 5 tests passed successfully.
PASS: test-vanity-quick-select (7 assertions groups ok · 160-wallet single-batch merge in 1.16ms)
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
