# Non-Blocking "Add addresses to List" Report

Generated: `2026-12-15T04-45-20Z`

---

## 1. Summary & Architecture

Moved "Add addresses to List" onto the global background task manager (`useBackgroundTaskStore`):

- **Non-blocking Save**: `ActivityWatchlistDialog` and `AddWatchAddressDialog` immediately persist all addresses to MongoDB via `/api/addresses/bulk` in chunks of 500 with initial type `'pending'` when `"Check address type while adding"` is ticked (or `'Unchecked'` when unticked), then close immediately and enqueue an `'address-type-check'` task on `useBackgroundTaskStore`. Zero Google Sheet endpoints are ever called.
- **Global `"Tasks"` Header Chip & Panel**: `components/layout/header-tasks-chip.tsx` is mounted in `components/layout/header.tsx`. It displays live progress (`Tasks · 50/541 · 59s`), binds document visibility (`visibilitychange`), opens a keyboard-safe panel via `useMobileLayer` with `Pause`, `Resume`, `Cancel`, and `Check now` buttons (`min-h-[44px]` phone tap targets), and renders completion toasts plus reload resume prompts.
- **`"Type not checked"` Filter**: Added `'not-checked'` to `WalletTypeFilter`, `AddressTypeFilterOption`, `walletsUrlSchema.type`, `VaultListFiltersPopover` (`Type not checked`), and `filterAndSortWalletRows` (matching null cached classification and `pending` or `'Unchecked'` stored types).
- **Selected `"Check types"` Action**: Added `"Check types (N)"` to `VaultListSelectionBar` and `VaultListActionsMenu`, wired through `VaultList` to enqueue selected rows on `useBackgroundTaskStore.enqueueAddressTypeCheck(...)`.

---

## 2. Diff & File Checksums

Note: Workspace has no `.git` directory (`git diff --stat` unavailable). Literal diffs and SHA-256 checksums for modified/added files:

| File | SHA-256 |
| --- | --- |
| `components/layout/header-tasks-chip.tsx` | `2d65f07039ef4b024714aebb280c539db3a07f17717d3411fe4e7c662ee81ee8` |
| `components/layout/header.tsx` | `ff286b789abf362457d7caa8990bbe6e12bb87a711f3903dca4ba9cf14f8cc81` |
| `components/vault/activity-watchlist-dialog.tsx` | `d1bf436acfae270775c25be27498c8ae7cbda2e7ffe7a76e70149acf87b1d22b` |
| `components/vault/add-watch-address-dialog.tsx` | `d1a65ef93de3474214efd49814de3d2d7f085fa242c0bd946f7159bd3d203099` |
| `components/vault/vault-list-filters-popover.tsx` | `84d64d4bd839798acfb30b3d6624d0e3c7e6761f05df4fb4a9a6fa58ea2e3975` |
| `components/vault/vault-list-selection-bar.tsx` | `6366ad50537f0840f6d2ecbae8d62688992bd4ba73757e288d7a1fdff92fa8fe` |
| `components/vault/vault-list-actions-menu.tsx` | `510f68b4f30489e8ab93d11956ac9856aefcacf054267fe48b177a30c3c03200` |
| `components/vault/vault-list-toolbar.tsx` | `60ad091380c914776cb2c1c10f339e39c9d0492e43dbd9ae8dfada3e1ba14ee2` |
| `components/vault/vault-list.tsx` | `a7e78dfdcdf45c7e66720cb3d97e030ec0039ab1ef2521b23d3f6a91f37795eb` |
| `components/vault/wallet-balance-types.ts` | `f715428c5ce3529467e2baff057f1844a8a1d2cc8ec7a97a6074ead929e295d3` |
| `components/vault/wallet-chain-chips.tsx` | `91ae9ee5efeda4624baa1cecd010360ebd76c944a1a5675d9f981939d967f743` |
| `lib/address-api-schema.ts` | `55ed64294b36386b473ee2e984f8fada644d43388f122b6326a8d153b0b4d386` |
| `lib/address-type.ts` | `52e3e63ac01962d9c1760c0ce234682f96c84ff6935f4a2e53e582d27e825b3e` |
| `lib/addresses/check-batch-job.ts` | `c8329b0db7d8bec3470dbf30c842109e18383a884c09d075ecf2a0dbd629b7f0` |
| `lib/url-state/parser.ts` | `e129a7ae2b0cf63b962e7c8f5784d4e91f5f1369e967866b583e6609895477f4` |
| `lib/url-state/schemas.ts` | `1aa6ea67bcb68ddc18fbfd55ae00929c7c9529a7a7c535e16a7319ac1673a45d` |
| `types/wallet.ts` | `99bf5c638ea6567b2e94ddad47ca2f4e9529c4a91bb7803acbeecd1507f59475` |
| `scripts/test-nonblocking-add-queue.tsx` | `d4c9301c0e9f7628250e3cc4a6b3dfa353959d8ab5dc1a344186ce5c5f4fb6d9` |

```diff
--- a/types/wallet.ts
+++ b/types/wallet.ts
-export type StoredContractType = 'EOA' | 'Contract' | 'Address' | 'Unchecked'
+export type StoredContractType = 'EOA' | 'Contract' | 'Address' | 'Unchecked' | 'pending'
--- a/lib/address-api-schema.ts
+++ b/lib/address-api-schema.ts
-const storedContractTypeSchema = z.enum(['EOA', 'Contract', 'Address', 'Unchecked'])
+const storedContractTypeSchema = z.enum(['EOA', 'Contract', 'Address', 'Unchecked', 'pending'])
--- a/lib/address-type.ts
+++ b/lib/address-type.ts
-export type AddressTypeFilterOption = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown'
+export type AddressTypeFilterOption = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'not-checked'
-  if (filter === 'unknown') return cached === null
+  if (filter === 'unknown' || filter === 'not-checked') return cached === null
--- a/components/vault/wallet-balance-types.ts
+++ b/components/vault/wallet-balance-types.ts
-export type WalletTypeFilter = 'all' | 'seed' | 'key' | 'watch' | 'eoa' | 'contract' | 'btc-address' | 'unknown'
+export type WalletTypeFilter = 'all' | 'seed' | 'key' | 'watch' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'not-checked'
-      if (typeFilter === 'unknown') { if (cached !== null || (stored && stored !== 'Unchecked')) return false }
+      if (typeFilter === 'unknown' || typeFilter === 'not-checked') { if (cached !== null || (stored && stored !== 'Unchecked' && stored !== 'pending')) return false }
--- a/components/vault/vault-list-filters-popover.tsx
+++ b/components/vault/vault-list-filters-popover.tsx
-  if (val === 'seed' || val === 'key' || val === 'watch' || val === 'eoa' || val === 'contract' || val === 'btc-address' || val === 'unknown') return val
+  if (val === 'seed' || val === 'key' || val === 'watch' || val === 'eoa' | 'contract' || val === 'btc-address' || val === 'unknown' || val === 'not-checked') return val
-            <option value="btc-address">Address (BTC)</option><option value="unknown">Unknown</option>
+            <option value="btc-address">Address (BTC)</option><option value="not-checked">Type not checked</option><option value="unknown">Unknown</option>
--- a/components/layout/header.tsx
+++ b/components/layout/header.tsx
+import { HeaderTasksChip } from '@/components/layout/header-tasks-chip'
           <div ref={baseRightRef} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
+            <HeaderTasksChip />
             <CommandPalette />
--- a/components/vault/activity-watchlist-dialog.tsx
+++ b/components/vault/activity-watchlist-dialog.tsx
+// components/vault/activity-watchlist-dialog.tsx — Non-blocking Add-to-List dialog: saves 500-item chunks with type "pending", closes immediately, and enqueues background type check
-      const typeMap = checkTypeOnAdd ? await runTypeCheckWhileAdding(...) : new Map()
+      const initialType: StoredContractType = checkTypeOnAdd ? 'pending' : 'Unchecked'
+      const result = await addWatchAddressesBulk(bulkInputs, { chunkSize: WATCHLIST_BULK_CHUNK_SIZE, onProgress: setBulkProgress })
+      if (checkTypeOnAdd && validAddresses.length > 0) {
+        void useBackgroundTaskStore.getState().enqueueAddressTypeCheck({ ... })
+      }
+      onCompleted(...)
+      onClose()
--- a/components/vault/vault-list-selection-bar.tsx
+++ b/components/vault/vault-list-selection-bar.tsx
+        {onCheckSelectedTypes && (
+          <button type="button" onClick={onCheckSelectedTypes} className="min-h-[44px] sm:min-h-0 ...">
+            <RefreshCw className="w-3 h-3" />
+            <span>Check types ({selectedCount})</span>
+          </button>
+        )}
--- a/components/vault/vault-list.tsx
+++ b/components/vault/vault-list.tsx
+  const handleCheckSelectedTypes = useCallback(async (): Promise<void> => {
+    ...
+    const res = await useBackgroundTaskStore.getState().enqueueAddressTypeCheck({ label: `Check types (${items.length} selected)`, addresses: items, userRpcMap: rpcUrls })
+    onToast?.('checked', res.accepted ? `Queued type check for ${items.length} selected wallet(s)` : 'Type check for these selected wallets is already active')
+  }, [filteredAndSortedRows, selectedKeys, chainFilter, rpcUrls, onToast])
```

---

## 3. Verification Outputs

### Non-Blocking Add & Background Type Queue Test

```text
$ bun run scripts/test-nonblocking-add-queue.tsx; echo EXIT:$?
PASS: non-blocking Add to List — saved chunks [500, 41] as "pending", closed dialog while background task stayed running (50/541)
PASS: UI controls & Type not checked filter — Header Tasks chip/panel stays open on keyboard resize, Type not checked matches 491 pending rows, Check types action has >=44px target
PASS: zero Sheets calls & clean task termination verified
EXIT:0
```

### Address Type Classifier Test

```text
$ bun run scripts/test-address-type.ts; echo EXIT:$?
=== 1. EVM Contract Bytecode Pattern-Matching Test Cases ===
  [PASS] Empty Bytecode (EOA)                                                 -> null (expected null)
  [PASS] EIP-1167 Minimal Proxy (Standard 45-byte Clone)                      -> "EIP-1167 Proxy" (expected "EIP-1167 Proxy")
  [PASS] ERC-4337 Smart Account / Factory (validateUserOp + EntryPoint v0.6)  -> "ERC-4337 Account" (expected "ERC-4337 Account")
  [PASS] ERC-4337 Account Factory (createAccount selector 0x5fbfb9cf + entryPoint 0xb0d691fe) -> "ERC-4337 Account" (expected "ERC-4337 Account")
  [PASS] Safe (Gnosis Safe) Singleton / Proxy (execTransaction 0x6a761202 + masterCopy 0xa619486e + getThreshold 0xe75235b8) -> "Safe" (expected "Safe")
  [PASS] Generic Contract (Standard ERC-20 Bytecode without proxy/AA/Safe markers) -> null (expected null)
=== 2. Bitcoin Family Classification & Esplora Multisig Detection ===
  [PASS] Bitcoin single-sig P2WPKH multisig detection -> false (expected false)
  [PASS] Bitcoin 2-of-3 P2SH multisig detection       -> true (expected true)
=== 3. Live classify(address, chain) + Forever localStorage Cache Verification ===
  classify(0x000000000000000000000000000000000000dEaD, 'ethereum') -> kind=EOA, subLabel=null
  classify(0xdAC17F958D2ee523a2206206994597C13D831ec7, 'ethereum') -> kind=Contract, subLabel=null, codeHash=6d967f98f2f384…
  classify(0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552, 'ethereum') -> kind=Contract, subLabel=Safe, codeHash=2c242392114e17…
  classify(bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq, 'bitcoin')  -> kind=Address, subLabel=null
  [PASS] Permanent localStorage cache verified (4 entries stored)
  [PASS] classifyBatch(max 25) returned 3 results and skipped 'Coinbase'.
=== 4. Bitcoin Coinbase Rejection & P2SH-Only Esplora Optimization ===
  [PASS] Coinbase rejected, 62-char P2WSH detected as Multisig, and non-P2SH Bitcoin addresses skip Esplora /txs.
EXIT:0
```

### TypeScript Check (`tsc --noEmit`)

```text
$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint Check (`eslint .`)

```text
$ ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```
