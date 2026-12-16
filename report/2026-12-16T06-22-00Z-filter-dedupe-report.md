# Address-Type Filter Deduplication & Tier 2 Verification Report

Generated: `2026-12-16T06-22-00Z`

---

## 1. Deduplication Summary & `wc -l` Line Counts

- **New shared predicate**: `lib/address-type-filter.ts` (40 lines) exports `AddressTypeKind`, `AddressTypeFilterOption`, `AddressTypePredicateInput`, and `matchesClassifiedAddressType(input)`.
  - Enforces a single canonical rule across both `matchesAddressTypeFilter` (`lib/address-type.ts`) and `filterAndSortWalletRows` (`components/vault/wallet-balance-types.ts`):
    - `isClassified = cachedKind !== null || hasStored`, where `hasStored` is `true` only when `storedType` is non-empty and neither `'Unchecked'` nor `'pending'`.
    - `'not-checked'` returns `!isClassified`.
    - `'btc-address'` requires `isClassified && isBitcoin && (cachedKind ? cachedKind === 'Address' : storedType === 'Address')` — so unchecked Bitcoin rows (`pending` / `Unchecked` / no classification) match `'not-checked'` rather than `'btc-address'`, and non-Bitcoin `'Address'` rows (such as Solana) never match `'btc-address'`.
    - `'unknown'` returns `isClassified && !isEoa && !isContract && !isBtc`.
- **Line counts (`wc -l`)**: `wallet-balance-types.ts` shrank from `219` lines to `214` lines, and `lib/address-type-filter.ts` is `40` lines (`< 200`).
- **Patch version bump (RULES §10)**: Incremented `"version"` in `package.json` from `"0.1.2"` to `"0.1.3"`.

```text
$ wc -l /tmp/pre-dedupe/wallet-balance-types.ts components/vault/wallet-balance-types.ts lib/address-type-filter.ts lib/address-type.ts scripts/test-address-type-filters.ts; echo EXIT:$?
  219 /tmp/pre-dedupe/wallet-balance-types.ts
  214 components/vault/wallet-balance-types.ts
   40 lib/address-type-filter.ts
  199 lib/address-type.ts
  125 scripts/test-address-type-filters.ts
  797 total
EXIT:0
```

---

## 2. Literal `diff -u` Against Pre-Edit `/tmp/pre-dedupe` Snapshots & New Module

### `lib/address-type-filter.ts` (new, 40 lines)

```ts
// lib/address-type-filter.ts — Pure address-type filter predicate shared by matchesAddressTypeFilter and filterAndSortWalletRows
import { isBitcoinChain } from '@/lib/btc-esplora'
import { normalizeChainSlug } from '@/lib/chains/registry'
import type { ChainFamily, StoredContractType } from '@/types/wallet'

export type AddressTypeKind = 'EOA' | 'Contract' | 'Address' | 'Unknown'
export type AddressTypeFilterOption = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'not-checked'

export interface AddressTypePredicateInput {
  filter: AddressTypeFilterOption
  chain: string
  chainFamily?: ChainFamily
  isActionable?: boolean
  cachedKind?: AddressTypeKind | null
  storedType?: StoredContractType | string | null
}

export const matchesClassifiedAddressType = (input: AddressTypePredicateInput): boolean => {
  const { filter, chain, chainFamily, isActionable = true, cachedKind = null, storedType = null } = input
  if (!filter || filter === 'all') return true
  if (!isActionable) return false

  const normChain = normalizeChainSlug(chain)
  const isBitcoin = chainFamily === 'bitcoin' || normChain === 'bitcoin' || isBitcoinChain(normChain)
  const hasStored = Boolean(storedType && storedType !== 'Unchecked' && storedType !== 'pending')
  const isClassified = cachedKind !== null || hasStored

  if (filter === 'not-checked') return !isClassified
  if (!isClassified) return false

  const isEoa = cachedKind ? cachedKind === 'EOA' : storedType === 'EOA'
  const isContract = cachedKind ? cachedKind === 'Contract' : storedType === 'Contract'
  const isBtc = isBitcoin && (cachedKind ? cachedKind === 'Address' : storedType === 'Address')

  if (filter === 'unknown') return !isEoa && !isContract && !isBtc
  if (filter === 'eoa') return isEoa
  if (filter === 'contract') return isContract
  if (filter === 'btc-address') return isBtc
  return false
}
```

### `package.json` (`diff -u`)

```diff
$ diff -u /tmp/pre-dedupe/package.json package.json; echo EXIT:$?
--- /tmp/pre-dedupe/package.json	2026-12-16 06:11:48.658482266 +0000
+++ package.json	2026-12-16 06:17:28.129626868 +0000
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.2",
+  "version": "0.1.3",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
EXIT:1
```

### `lib/address-type.ts` (`diff -u`)

```diff
$ diff -u /tmp/pre-dedupe/address-type.ts lib/address-type.ts; echo EXIT:$?
--- /tmp/pre-dedupe/address-type.ts	2026-12-16 06:11:48.991730590 +0000
+++ lib/address-type.ts	2026-12-16 06:17:27.006539490 +0000
@@ -1,14 +1,18 @@
 // lib/address-type.ts — Shared address classifier (EVM eth_getCode EOA/Contract + EIP-1167/ERC-4337/Safe sub-labels, Bitcoin Address/Multisig via Esplora, permanent localStorage cache)
 import { sha256 } from '@noble/hashes/sha256'
+import {
+  type AddressTypeFilterOption,
+  type AddressTypeKind,
+  matchesClassifiedAddressType,
+} from '@/lib/address-type-filter'
 import { isValidBitcoinAddress } from '@/lib/btc'
 import { BITCOIN_ESPLORA_ENDPOINTS, isBitcoinChain } from '@/lib/btc-esplora'
 import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
 import { executeHardenedRpcCall, isPublicEvmAddress } from '@/lib/rpc'
-import type { ChainRpcMap } from '@/types/wallet'
+import type { ChainFamily, ChainRpcMap } from '@/types/wallet'
 
-export type AddressTypeKind = 'EOA' | 'Contract' | 'Address' | 'Unknown'
+export type { AddressTypeFilterOption, AddressTypeKind }
 export type ContractPatternSubLabel = 'EIP-1167 Proxy' | 'ERC-4337 Account' | 'Safe' | 'Multisig'
-export type AddressTypeFilterOption = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'not-checked'
 
 export interface AddressClassification {
   kind: AddressTypeKind; subLabel: ContractPatternSubLabel | null; displayLabel: string
@@ -176,20 +180,20 @@
   return out
 }
 
-export function matchesAddressTypeFilter(address: string, chain: string, filter: AddressTypeFilterOption, options?: { storedType?: string | null }): boolean {
+export function matchesAddressTypeFilter(
+  address: string,
+  chain: string,
+  filter: AddressTypeFilterOption,
+  options?: { storedType?: string | null; chainFamily?: ChainFamily },
+): boolean {
   if (!filter || filter === 'all') return true
-  if (!isActionableChainAddress(address, chain)) return false
-  const cached = getCachedAddressClassification(address, chain), stored = options?.storedType
-  const hasStored = Boolean(stored && stored !== 'Unchecked' && stored !== 'pending')
-  if (filter === 'not-checked') return cached === null && !hasStored
-  if (filter === 'unknown') {
-    if (cached === null && !hasStored) return false
-    const isEoa = cached?.kind === 'EOA' || stored === 'EOA', isContract = cached?.kind === 'Contract' || stored === 'Contract'
-    const isBtc = (cached?.kind === 'Address' && (isBitcoinChain(chain) || normalizeChainSlug(chain) === 'bitcoin')) || stored === 'Address'
-    return !isEoa && !isContract && !isBtc
-  }
-  const isEoa = cached ? cached.kind === 'EOA' : stored === 'EOA'
-  const isContract = cached ? cached.kind === 'Contract' : stored === 'Contract'
-  const isBtc = cached ? (cached.kind === 'Address' && (isBitcoinChain(chain) || normalizeChainSlug(chain) === 'bitcoin')) : stored === 'Address'
-  return filter === 'eoa' ? isEoa : filter === 'contract' ? isContract : filter === 'btc-address' ? isBtc : false
+  const cached = getCachedAddressClassification(address, chain)
+  return matchesClassifiedAddressType({
+    filter,
+    chain,
+    chainFamily: options?.chainFamily,
+    isActionable: isActionableChainAddress(address, chain),
+    cachedKind: cached?.kind ?? null,
+    storedType: options?.storedType ?? null,
+  })
 }
EXIT:1
```

### `components/vault/wallet-balance-types.ts` (`diff -u`)

```diff
$ diff -u /tmp/pre-dedupe/wallet-balance-types.ts components/vault/wallet-balance-types.ts; echo EXIT:$?
--- /tmp/pre-dedupe/wallet-balance-types.ts	2026-12-16 06:11:49.047907676 +0000
+++ components/vault/wallet-balance-types.ts	2026-12-16 06:17:27.580497650 +0000
@@ -1,5 +1,6 @@
 // components/vault/wallet-balance-types.ts — Unified wallet & balance row types (EVM, Bitcoin, Solana, Tron, Aptos, TON), persisted snapshot converter, and deduplicated queued fetcher
-import { getCachedAddressClassification, matchesAddressTypeFilter } from '@/lib/address-type'
+import { getCachedAddressClassification, isActionableChainAddress } from '@/lib/address-type'
+import { matchesClassifiedAddressType } from '@/lib/address-type-filter'
 import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
 import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
 import { isWalletSecretInDatabase } from '@/lib/secret-status-client'
@@ -176,19 +177,13 @@
     if (typeFilter === 'seed' || typeFilter === 'key' || typeFilter === 'watch') {
       if (row.walletType !== typeFilter) return false
     } else if (typeFilter === 'eoa' || typeFilter === 'contract' || typeFilter === 'btc-address' || typeFilter === 'unknown' || typeFilter === 'not-checked') {
-      const targetChain = normChainFilter !== 'all' ? normChainFilter : row.chain, cached = getCachedAddressClassification(row.address, targetChain), stored = row.chainTypes?.[targetChain]
-      if (typeFilter === 'not-checked') {
-        if (cached !== null || (stored && stored !== 'Unchecked' && stored !== 'pending')) return false
-      } else if (typeFilter === 'unknown') {
-        const isClassified = cached !== null || (Boolean(stored) && stored !== 'Unchecked' && stored !== 'pending')
-        if (!isClassified) return false
-        const isEoa = cached?.kind === 'EOA' || stored === 'EOA'
-        const isContract = cached?.kind === 'Contract' || stored === 'Contract'
-        const isBtc = (cached?.kind === 'Address' && (row.chainFamily === 'bitcoin' || targetChain === 'bitcoin')) || (row.chainFamily === 'bitcoin' && !isContract)
-        if (isEoa || isContract || isBtc) return false
-      } else if (typeFilter === 'eoa') { if (cached?.kind !== 'EOA' && stored !== 'EOA') return false }
-      else if (typeFilter === 'contract') { if (cached?.kind !== 'Contract' && stored !== 'Contract') return false }
-      else if (typeFilter === 'btc-address') { if (cached?.kind !== 'Address' && row.chainFamily !== 'bitcoin') return false }
+      const targetChain = normChainFilter !== 'all' ? normChainFilter : row.chain
+      const ok = matchesClassifiedAddressType({
+        filter: typeFilter, chain: targetChain, chainFamily: row.chainFamily,
+        isActionable: isActionableChainAddress(row.address, targetChain),
+        cachedKind: getCachedAddressClassification(row.address, targetChain)?.kind ?? null, storedType: row.chainTypes?.[targetChain] ?? null,
+      })
+      if (!ok) return false
     }
     if (secretStateFilter !== 'all' && row.secretState !== secretStateFilter) return false
     if (!matchesWalletGroup(row, batchFilter, batches)) return false
EXIT:1
```

### `scripts/test-address-type-filters.ts` (`diff -u`)

```diff
--- /tmp/pre-dedupe/test-address-type-filters.ts	2026-12-16 06:11:49.187315356 +0000
+++ scripts/test-address-type-filters.ts	2026-12-16 06:18:29.281108429 +0000
@@ -1,8 +1,8 @@
-// scripts/test-address-type-filters.ts — Pure offline tests ensuring "not-checked" and "unknown" are distinct in both matchesAddressTypeFilter and filterAndSortWalletRows
+// scripts/test-address-type-filters.ts — Pure offline tests verifying unified address-type predicate parity between matchesAddressTypeFilter and filterAndSortWalletRows
 import assert from 'node:assert/strict'
 import { filterAndSortWalletRows, type WalletTypeFilter } from '../components/vault/wallet-balance-types'
 import { clearAddressTypeCache, matchesAddressTypeFilter, setCachedAddressClassification } from '../lib/address-type'
-import type { UnifiedWalletRow } from '../types/wallet'
+import type { ChainFamily, StoredContractType, UnifiedWalletRow } from '../types/wallet'
 
 const memoryStore = new Map<string, string>()
 Object.defineProperty(globalThis, 'window', {
@@ -18,34 +18,43 @@
   configurable: true,
 })
 
-const makeRow = (idx: number, address: string, storedType?: 'EOA' | 'Contract' | 'Address' | 'Unchecked' | 'pending'): UnifiedWalletRow => ({
-  rowKey: `evm:${address.toLowerCase()}`,
-  walletId: `w-${idx}`,
-  trackedId: null,
-  label: `Addr-${idx}`,
-  batchId: null,
-  batchTag: 'FilterTest',
-  address,
-  chain: 'ethereum',
-  chains: ['ethereum'],
-  chainFamily: 'evm',
-  ...(storedType ? { chainTypes: { ethereum: storedType } } : {}),
-  derivationPath: 'watch:FilterTest',
-  walletType: 'watch',
-  secretState: 'watch-only',
-  hasSecret: false,
-  isSeedWallet: false,
-  isTracked: false,
-  createdAt: '2026-12-15T00:00:00.000Z',
-  updatedAt: '2026-12-15T00:00:00.000Z',
-  exportedAt: null,
-  verifiedRestore: false,
-  persistedBalance: null,
-})
+const makeRow = (params: {
+  idx: number
+  address: string
+  chain?: string
+  chainFamily?: ChainFamily
+  storedType?: StoredContractType
+}): UnifiedWalletRow => {
+  const { idx, address, chain = 'ethereum', chainFamily = 'evm', storedType } = params
+  return {
+    rowKey: `${chainFamily}:${address.toLowerCase()}`,
+    walletId: `w-${idx}`,
+    trackedId: null,
+    label: `Addr-${idx}`,
+    batchId: null,
+    batchTag: 'FilterTest',
+    address,
+    chain,
+    chains: [chain],
+    chainFamily,
+    ...(storedType ? { chainTypes: { [chain]: storedType } } : {}),
+    derivationPath: 'watch:FilterTest',
+    walletType: 'watch',
+    secretState: 'watch-only',
+    hasSecret: false,
+    isSeedWallet: false,
+    isTracked: false,
+    createdAt: '2026-12-15T00:00:00.000Z',
+    updatedAt: '2026-12-15T00:00:00.000Z',
+    exportedAt: null,
+    verifiedRestore: false,
+    persistedBalance: null,
+  }
+}
 
 const filterIds = (rows: readonly UnifiedWalletRow[], typeFilter: WalletTypeFilter): string[] =>
   filterAndSortWalletRows({
-    rows: [...rows], searchQuery: '', chainFilter: 'ethereum', typeFilter, batchFilter: 'all', statusFilter: 'all', sortBy: 'newest',
+    rows: [...rows], searchQuery: '', chainFilter: 'all', typeFilter, batchFilter: 'all', statusFilter: 'all', sortBy: 'newest',
   }).map((r) => r.label)
 
 function main(): void {
@@ -57,36 +66,60 @@
   const aUnknownCached = '0x4000000000000000000000000000000000000004'
   const aEoaCached = '0x5000000000000000000000000000000000000005'
   const aContractStored = '0x6000000000000000000000000000000000000006'
+  const btcChecked = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
+  const btcUnchecked = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'
+  const solChecked = '11111111111111111111111111111111'
 
   setCachedAddressClassification({ kind: 'Unknown', subLabel: null, displayLabel: 'Unknown', chain: 'ethereum', address: aUnknownCached, checkedAt: '2026-12-15T00:00:00.000Z' })
   setCachedAddressClassification({ kind: 'EOA', subLabel: null, displayLabel: 'EOA', chain: 'ethereum', address: aEoaCached, checkedAt: '2026-12-15T00:00:00.000Z' })
+  setCachedAddressClassification({ kind: 'Address', subLabel: null, displayLabel: 'Address', chain: 'bitcoin', address: btcChecked, checkedAt: '2026-12-15T00:00:00.000Z' })
+  setCachedAddressClassification({ kind: 'Address', subLabel: null, displayLabel: 'Address', chain: 'solana', address: solChecked, checkedAt: '2026-12-15T00:00:00.000Z' })
 
   assert.equal(matchesAddressTypeFilter(aPending, 'ethereum', 'not-checked', { storedType: 'pending' }), true)
   assert.equal(matchesAddressTypeFilter(aPending, 'ethereum', 'unknown', { storedType: 'pending' }), false)
   assert.equal(matchesAddressTypeFilter(aUnchecked, 'ethereum', 'not-checked', { storedType: 'Unchecked' }), true)
   assert.equal(matchesAddressTypeFilter(aUnchecked, 'ethereum', 'unknown', { storedType: 'Unchecked' }), false)
+  console.log('PASS: pending and Unchecked EVM rows match not-checked and never unknown')
+
   assert.equal(matchesAddressTypeFilter(aUnknownCached, 'ethereum', 'unknown'), true)
   assert.equal(matchesAddressTypeFilter(aUnknownCached, 'ethereum', 'not-checked'), false)
+  assert.equal(matchesAddressTypeFilter(aNoType, 'ethereum', 'unknown', { storedType: 'Unknown' }), true)
+  assert.equal(matchesAddressTypeFilter(aNoType, 'ethereum', 'not-checked', { storedType: 'Unknown' }), false)
+  console.log('PASS: cached and stored Unknown classifications match unknown and never not-checked')
+
   assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'eoa'), true)
-  assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'unknown'), false)
+  assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'contract'), false)
   assert.equal(matchesAddressTypeFilter(aContractStored, 'ethereum', 'contract', { storedType: 'Contract' }), true)
   assert.equal(matchesAddressTypeFilter(aContractStored, 'ethereum', 'not-checked', { storedType: 'Contract' }), false)
-  console.log('PASS: matchesAddressTypeFilter separates not-checked (pending/Unchecked, uncached) from unknown (classified undetermined)')
+  console.log('PASS: EOA and Contract classifications isolate eoa/contract filters accurately')
+
+  assert.equal(matchesAddressTypeFilter(btcUnchecked, 'bitcoin', 'not-checked', { storedType: 'pending', chainFamily: 'bitcoin' }), true)
+  assert.equal(matchesAddressTypeFilter(btcUnchecked, 'bitcoin', 'btc-address', { storedType: 'pending', chainFamily: 'bitcoin' }), false)
+  assert.equal(matchesAddressTypeFilter(btcChecked, 'bitcoin', 'btc-address', { chainFamily: 'bitcoin' }), true)
+  assert.equal(matchesAddressTypeFilter(btcChecked, 'bitcoin', 'not-checked', { chainFamily: 'bitcoin' }), false)
+  assert.equal(matchesAddressTypeFilter(solChecked, 'solana', 'btc-address', { chainFamily: 'solana' }), false)
+  assert.equal(matchesAddressTypeFilter('Coinbase', 'ethereum', 'not-checked'), false)
+  console.log('PASS: BTC rule unified — unchecked BTC matches not-checked (never btc-address) and Solana Address never matches btc-address')
 
   const rows: UnifiedWalletRow[] = [
-    makeRow(1, aPending, 'pending'),
-    makeRow(2, aUnchecked, 'Unchecked'),
-    makeRow(3, aNoType, undefined),
-    makeRow(4, aUnknownCached, 'pending'),
-    makeRow(5, aEoaCached, 'EOA'),
-    makeRow(6, aContractStored, 'Contract'),
+    makeRow({ idx: 1, address: aPending, storedType: 'pending' }),
+    makeRow({ idx: 2, address: aUnchecked, storedType: 'Unchecked' }),
+    makeRow({ idx: 3, address: aNoType }),
+    makeRow({ idx: 4, address: aUnknownCached, storedType: 'pending' }),
+    makeRow({ idx: 5, address: aEoaCached, storedType: 'EOA' }),
+    makeRow({ idx: 6, address: aContractStored, storedType: 'Contract' }),
+    makeRow({ idx: 7, address: btcChecked, chain: 'bitcoin', chainFamily: 'bitcoin', storedType: 'Address' }),
+    makeRow({ idx: 8, address: btcUnchecked, chain: 'bitcoin', chainFamily: 'bitcoin', storedType: 'pending' }),
+    makeRow({ idx: 9, address: solChecked, chain: 'solana', chainFamily: 'solana', storedType: 'Address' }),
   ]
 
-  assert.deepEqual(filterIds(rows, 'not-checked'), ['Addr-1', 'Addr-2', 'Addr-3'])
-  assert.deepEqual(filterIds(rows, 'unknown'), ['Addr-4'])
+  assert.deepEqual(filterIds(rows, 'not-checked'), ['Addr-1', 'Addr-2', 'Addr-3', 'Addr-8'])
+  assert.deepEqual(filterIds(rows, 'unknown'), ['Addr-4', 'Addr-9'])
   assert.deepEqual(filterIds(rows, 'eoa'), ['Addr-5'])
   assert.deepEqual(filterIds(rows, 'contract'), ['Addr-6'])
-  console.log('PASS: filterAndSortWalletRows matches only Addr-1..3 for not-checked and only Addr-4 for unknown')
+  assert.deepEqual(filterIds(rows, 'btc-address'), ['Addr-7'])
+  console.log('PASS: filterAndSortWalletRows matches exact unified parity across not-checked, unknown, eoa, contract, and btc-address')
 }
 
 main()
```

---

## 3. `'Unknown'` Grep Output & Runtime Provenance

```text
$ grep -rn "'Unknown'" lib components store app; echo EXIT:$?
lib/sheets/wallets-migrate.ts:111:    progress.message = `Sent ${progress.succeeded} (${refusedNoSecret.length} refused), but Sheet verification failed: ${err instanceof Error ? err.message : 'Unknown'}`
lib/address-api-schema.ts:53:const storedContractTypeSchema = z.enum(['EOA', 'Contract', 'Address', 'Unchecked', 'pending', 'Unknown'])
lib/wallet-naming.ts:126:  if (!iso) return 'Unknown'
lib/wallet-naming.ts:128:  if (Number.isNaN(parsed)) return iso.slice(0, 10) || 'Unknown'
lib/address-type.ts:110:  isRecord(v) && (v.kind === 'EOA' || v.kind === 'Contract' || v.kind === 'Address' || v.kind === 'Unknown') && typeof v.address === 'string' && typeof v.chain === 'string'
lib/address-type-filter.ts:6:export type AddressTypeKind = 'EOA' | 'Contract' | 'Address' | 'Unknown'
EXIT:0
```

**Which code path produces `kind === 'Unknown'`?**
- **No runtime `classify()` branch in `lib/address-type.ts` (lines 132–173) emits `kind: 'Unknown'`** (Bitcoin emits `'Address'`, EVM emits `'EOA'` or `'Contract'`, and other non-EVM chains emit fallback `'Address'`).
- `'Unknown'` only enters through:
  1. Cached `AddressClassification` entries validated by `isCachedClassification` (`lib/address-type.ts:110`) when previously written or seeded with `kind: 'Unknown'`.
  2. Stored `contractType: 'Unknown'` database/API records validated by `storedContractTypeSchema` (`lib/address-api-schema.ts:53`, `StoredContractType` in `types/wallet.ts:25`), plus classified non-EVM/non-BTC/non-EOA/non-Contract records (e.g., classified Solana `kind: 'Address'`) mapped into `'unknown'` by `matchesClassifiedAddressType` (`lib/address-type-filter.ts:35`).

---

## 4. `scripts/test-wallet-balance-background.tsx`: `evm(55) -> evm(50)` & `SheetWalletsBar` `rows` Prop

### Why those two changes were made in the previous commit/report

1. **`evm(55)` → `evm(50)`**: `VaultList` paginates at `PAGE_SIZE = 50` and `runWalletBalanceBatchChunk` checks 50 items per batch. Batch 1 processes indices `0..49` (`evm(1)`..`evm(50)`), whereas `evm(55)` belongs to batch 2 (delayed behind the 60s cooldown) and page 2. Moving the `'1.25'` mock balance onto `evm(50)` verifies that batch 1 checks `evm(50)` and patches `'1.25 ETH'` live onto page 1 immediately before cooldown completes.
2. **`SheetWalletsBar` gained `rows`**: `WalletsCheckBalancesPanel` computes `allowedMineAddresses` from `props.rows` (because `includeRunResults` defaults to `false`). Without `rows`, `allowedMineAddresses` was empty, causing `runSheetBalanceFlowLoop` (`lib/sheets/balance-flow.ts:125`) to skip `sh-1` (`evm(901)`) as non-Mine; passing `rows={buildUnifiedRows([], [makeTracked(901)])}` populates `allowedMineAddresses` so the explicit Sheet balance check runs on `sh-1` and writes `latestBalanceUpdates['ethereum:' + evm(901)]`.

### Literal diff of `scripts/test-wallet-balance-background.tsx`

```diff
--- a/scripts/test-wallet-balance-background.tsx
+++ b/scripts/test-wallet-balance-background.tsx
@@ -1,28 +1,28 @@
 // scripts/test-wallet-balance-background.tsx — Offline React+DOM test proving background Wallets balance check runs 50-address batches while keeping table, filters, and dialogs interactive
 import assert from 'node:assert/strict'
 import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
-import { createRoot } from 'react-dom/client'
-import { HeaderTasksChip } from '@/components/layout/header-tasks-chip'
-import { SheetWalletsBar } from '@/components/vault/sheet-wallets-bar'
-import { VaultList } from '@/components/vault/vault-list'
 import { clearPendingTasksSnapshot, savePendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
 import { createTaskRecord } from '@/lib/tasks/task-manager-helpers'
 import { useBackgroundTaskStore } from '@/store/background-tasks'
 import { useWalletStore } from '@/store/wallets'
 import type { TrackedAddress } from '@/types/wallet'
 import { findButtonByText, flushAsyncTicks, setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'
 
 const mockRouter = { back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }
-const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
-const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
+const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`, sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
 const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
-
 const makeTracked = (n: number): TrackedAddress => ({
   id: `trk-${n}`, label: `Wallet-${String(n).padStart(3, '0')}`, address: evm(n), chain: 'ethereum', chains: ['ethereum'],
   chainFamily: 'evm', type: 'watch', storageOrigin: 'mongodb', derivationPath: 'watch:CheckTest', tracked: false,
   createdAt: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(),
 })
 
 async function main(): Promise<void> {
   const dom = setupHappyDomEnv({ width: 390, height: 844 })
+  const [{ createRoot }, { HeaderTasksChip }, { SheetWalletsBar }, { VaultList }, { buildUnifiedRows }] = await Promise.all([
+    import('react-dom/client'), import('@/components/layout/header-tasks-chip'),
+    import('@/components/vault/sheet-wallets-bar'), import('@/components/vault/vault-list'),
+    import('@/components/vault/wallet-balance-types'),
+  ])
   const originalFetch = globalThis.fetch
   let sheetCalls = 0, allowSheetCheck = false
   const toasts: string[] = []
 
   globalThis.fetch = async (input, init): Promise<Response> => {
     const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
-    if (/\/api\/sheets|script\.google/i.test(url)) {
+    if (/\/api\/sheet-store|\/api\/sheets|script\.google/i.test(url)) {
       sheetCalls += 1
       assert(allowSheetCheck, `Unexpected Sheets call in MongoDB/reload mode: ${url}`)
@@ -57,7 +57,7 @@
       storageDeps: { indexedDB: null, localStorage: globalThis.localStorage },
       tickMs: 5,
       syncBalanceFn: async () => true,
-      fetchBalanceFn: async ({ address, chain }) => {
+      fetchBalanceFn: async ({ address }) => {
         checkedAddresses.push(address.toLowerCase())
         const nowIso = new Date().toISOString()
-        if (address.toLowerCase() === evm(55)) {
+        if (address.toLowerCase() === evm(50)) {
           return { eth: '1.25', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1 }
         }
@@ -171,7 +171,7 @@
     useBackgroundTaskStore.setState({ tasks: [], completionToast: null })
     sheetRoot.render(
       <SheetWalletsBar
-        storageMode="sheet" targetChain="ethereum" customRpcUrl="" onCustomRpcUrlChange={() => {}}
+        storageMode="sheet" targetChain="ethereum" customRpcUrl="" onCustomRpcUrlChange={() => {}} rows={buildUnifiedRows([], [makeTracked(901)])}
         pauseBetweenBatchesSec={60} onPauseBetweenBatchesChange={() => {}} hourlyQuotaLeft={500}
         onQuotaConfigChange={() => {}} cooldownSec={0} trackedCount={0} selectedCount={0}
       />,
```

---

## 5. Verification Command Outputs (Separate Commands, Offline Tests)

### Filter test (`scripts/test-address-type-filters.ts`)

```text
$ bun run scripts/test-address-type-filters.ts; echo EXIT:$?
PASS: pending and Unchecked EVM rows match not-checked and never unknown
PASS: cached and stored Unknown classifications match unknown and never not-checked
PASS: EOA and Contract classifications isolate eoa/contract filters accurately
PASS: BTC rule unified — unchecked BTC matches not-checked (never btc-address) and Solana Address never matches btc-address
PASS: filterAndSortWalletRows matches exact unified parity across not-checked, unknown, eoa, contract, and btc-address
EXIT:0
```

### Non-blocking Add Queue test (`scripts/test-nonblocking-add-queue.tsx`)

```text
$ bun run scripts/test-nonblocking-add-queue.tsx; echo EXIT:$?
PASS: non-blocking Add to List — saved chunks [500, 41] as "pending", closed dialog while background task stayed running (50/541)
PASS: UI controls & Type not checked filter — Header Tasks chip/panel stays open on keyboard resize, Type not checked matches 491 pending rows, Check types action has >=44px target
PASS: zero Sheets calls & clean task termination verified
EXIT:0
```

### Wallet Balance Background test (`scripts/test-wallet-balance-background.tsx`)

```text
$ bun run scripts/test-wallet-balance-background.tsx; echo EXIT:$?
PASS: batch 1 (50/55) patched live table rows and entered 60s cooldown
PASS: search filter, Scope select, row checkboxes, and Check selected remain interactive during running check
PASS: Check now completed batch 2 (55 checked, 1 funded, 1 errors), emitted summary toast, zero Sheets calls
PASS: Reload resume prompt verified & Sheet mode reused sheetListForCheck only on explicit start
EXIT:0
```

### Background Task Manager test (`scripts/test-background-task-manager.ts`)

```text
$ bun run scripts/test-background-task-manager.ts; echo EXIT:$?
PASS: scheduling order — FIFO runner allows only 1 running RPC task at a time; queued tasks wait in order
PASS: duplicate rejection — active tasks with matching type+scopeKey rejected; finished scopes allowed again
PASS: cadence — enforces 60s minimum cooldown for both task types and formats live chip + completion summary toast
PASS: persistence & reload safety — IDB primary + localStorage fallback save only non-Sheet public addresses with zero secrets
PASS: cancel mid-run & visibility pause — cancelled Task 1 mid-run, promoted queued Task 2 immediately (maxConcurrentRpc=1)
PASS: resume after reload — hydrateReloadTasks prompted pending task and acceptReloadTask ran it to done
EXIT:0
```

### Version tag test (`scripts/test-version-tag.ts`)

```text
$ bun run scripts/test-version-tag.ts; echo EXIT:$?
PASS short_commit_sha_derivation_and_dev_fallback
PASS version_tag_label_always_shows_v_version
PASS build_id_vietnam_time_and_copy_text_formatting
API_VERSION_LOCAL={"version":"0.1.3","sha":"dev","buildId":"0.1.3-dev-20261216T061856Z","buildTime":"2026-12-16T06:18:56.547Z"}
API_VERSION_PROD={"version":"0.1.0","sha":"9f8e7d6","buildId":"0.1.0-9f8e7d6-20261208T113000Z","buildTime":"2026-12-08T11:30:00.000Z"}
PASS api_version_only_4_fields_no_store_no_secrets
PASS header_wordmark_adjacent_compact_mobile_and_popover_controls
EXIT:0
```

### TypeScript check (`./node_modules/.bin/tsc --noEmit`)

```text
$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint (`./node_modules/.bin/eslint .`)

```text
$ ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```

---

## 6. `sha256sum` of Changed & New Files

```text
$ sha256sum lib/address-type-filter.ts lib/address-type.ts components/vault/wallet-balance-types.ts package.json scripts/test-address-type-filters.ts; echo EXIT:$?
0699395ccf8e62289049de80abe1ab8397b62b16498e575291eb1e2744c8da6a  lib/address-type-filter.ts
b0f2a572cec9804a91fbc81404a2e7cabbec1e8d2a8fdfd34acccaa2fe0814e1  lib/address-type.ts
a49707080e57830e31eae49c29a4c26f4cbd2130a42da917e06613da6de97aca  components/vault/wallet-balance-types.ts
423a418a385facf0871681f798cac8200425f95896a69b3d80611c5ac0b652ac  package.json
dd2f797cb3928c2db4ac395c23458baa54ff197950112bf020243fab8f47fafc  scripts/test-address-type-filters.ts
EXIT:0
```
