# Vanity 20-Cap Removal Verification Report

Generated: `2026-12-17T12-42-52Z` (Version: `0.1.6`)

---

## 1. Line Counts Before / After (No Growth on Protected Files)

| File | Before (v0.1.4) | After (v0.1.6) | Delta |
| --- | ---: | ---: | ---: |
| `components/vault/vanity-results-list.tsx` | 227 | 221 | -6 |
| `components/vault/batch-generator-results.tsx` | 276 | 274 | -2 |
| `lib/addresses/check-batch-job.ts` | 234 | 234 | 0 |

```text
$ wc -l components/vault/vanity-results-list.tsx components/vault/batch-generator-results.tsx lib/addresses/check-batch-job.ts scripts/test-vanity-20-verify.tsx; echo EXIT:$?
  221 components/vault/vanity-results-list.tsx
  274 components/vault/batch-generator-results.tsx
  234 lib/addresses/check-batch-job.ts
  194 scripts/test-vanity-20-verify.tsx
  923 total
EXIT:0
```

---

## 2. 60/Hour Balance Quota Audit & Bypass Fix (`getHourlyChecksRemaining`, `consumeQuota`)

### Bug Found & Fixed
- **Bypass uncovered during audit**: In `lib/balance-fetcher.ts`, `hasAddressCheckQuota(chain, address, quotaOpts)` was previously called **inside** `dedupeAddressCheck(chain, address, effectiveIncludeTokens, ...)`. Because `dedupeAddressCheck` inserts `${addrKey}:native`/`${addrKey}:tokens` into `inFlightAddressChecks` synchronously before invoking the callback (`lib/rpc-queue.ts:130`), and `hasAddressCheckQuota` immediately returns `true` whenever `inFlightAddressChecks` contains that key (`lib/rpc-queue.ts:82`), `hasAddressCheckQuota` **always returned `true` inside `fetchAddressBalanceQueued`** even when `getHourlyChecksRemaining() === 0`. Also `runWalletBalanceBatchChunk` and `runSheetTask` omitted explicit `consumeQuota: true`.
- **Fix**:
  1. `lib/balance-fetcher.ts`: Moved fresh-cache check and `if (consumeQuota && !hasAddressCheckQuota(chain, address, quotaOpts))` **before** `dedupeAddressCheck(...)` so when `HOURLY_CHECK_CAP = 60` is active and 60 checks have been consumed, item 61+ hits `hasAddressCheckQuota() === false`, returns `status: 'Rate limited'` (`HTTP 429: Hourly limit of 60 address checks reached`), and fires **0 RPC requests**.
  2. `lib/tasks/task-runners.ts` & `store/background-tasks.ts`: Explicitly declared and passed `consumeQuota: true`.
  - Note: By design, Wallets/Watchlist default `configuredHourlyCap` to `"unlimited"` (`"Auto (Unlimited)"` in UI); when `setConfiguredHourlyCheckCap(HOURLY_CHECK_CAP)` (`60 / hr`) is active, the 60/hour limit is strictly enforced at item 61.

### Code Path

```ts
    60	
    61	  for (const item of items) {
    62	    if (shouldCancel?.()) break
    63	    const normChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
    64	    const customRpc = item.customRpcUrl?.trim() || undefined
    65	    const effectiveRpcUrls = customRpc ? { ...(rpcUrls ?? {}), [normChain]: customRpc } : rpcUrls
    66	    const state = await fetchBalanceFn({
    67	      address: item.address,
    68	      chain: normChain,
    69	      customChains,
    70	      tokens,
    71	      rpcUrls: effectiveRpcUrls,
    72	      customRpcUrl: customRpc,
    73	      bypassCache: true,
    74	      includeTokens: Boolean(item.includeTokens),
    75	      consumeQuota: true,
    76	    })
---
    80	  const storedChainRpc = rpcUrls[chain]?.trim()
    81	  const effectiveCustomRpc = params.customRpcUrl?.trim() || (storedChainRpc && storedChainRpc !== entry.defaultRpcUrl ? storedChainRpc : undefined)
    82	  const quotaOpts = { customRpcUrl: effectiveCustomRpc, customCap: params.customQuotaCap }
    83	
    84	  const cached = getCachedWalletBalance(chain, address)
    85	  if (cached?.isFresh && !params.bypassCache && (!effectiveIncludeTokens || cached.entry.tokensIncluded)) {
    86	    const isFun = (parseFloat(cached.entry.eth || '0') || 0) > 0 || (parseFloat(cached.entry.usdt || '0') || 0) > 0 || (parseFloat(cached.entry.usdc || '0') || 0) > 0
    87	    const actState: 'Fresh' | 'Active' = cached.entry.activityState ?? (isFun || (cached.entry.nonce ?? 0) > 0 || (cached.entry.txCount ?? 0) > 0 || Boolean(cached.entry.hasCode) ? 'Active' : 'Fresh')
    88	    const snap: PersistedBalanceSnapshot = {
    89	      eth: { raw: cached.entry.ethRaw ?? cached.entry.eth ?? '0', formatted: cached.entry.eth ?? (isBtc ? '0.00000000' : '0.0000') },
    90	      usdt: { raw: cached.entry.usdtRaw ?? cached.entry.usdt ?? '0', formatted: cached.entry.usdt ?? '0.0000' },
    91	      usdc: { raw: cached.entry.usdcRaw ?? cached.entry.usdc ?? '0', formatted: cached.entry.usdc ?? '0.0000' },
    92	      symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: cached.entry.endpointUsed ?? '', blockNumber: cached.entry.blockNumber ?? null, checkedAt: cached.entry.updatedAt,
    93	      ...(cached.entry.nonce !== undefined && cached.entry.nonce !== null ? { nonce: cached.entry.nonce } : {}),
    94	      ...(cached.entry.hasCode !== undefined ? { hasCode: cached.entry.hasCode } : {}),
    95	      ...(cached.entry.txCount !== undefined && cached.entry.txCount !== null ? { txCount: cached.entry.txCount } : {}),
    96	      activityState: actState,
    97	    }
    98	    return Promise.resolve({ eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: actState, snapshot: snap })
    99	  }
   100	
   101	  if (consumeQuota && !hasAddressCheckQuota(chain, address, quotaOpts)) {
   102	    const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
   103	    const cap = resolveEffectiveHourlyCap(quotaOpts)
   104	    const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
   105	    return Promise.resolve({ ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, errorTooltip: `HTTP 429: Hourly limit of ${cap === 'unlimited' ? 60 : cap} address checks reached`, snapshot: snap })
   106	  }
   107	
   108	  return dedupeAddressCheck(chain, address, effectiveIncludeTokens, async (): Promise<RowBalanceState> => {
   109	
   110	    const candidateUrls = isBtc ? [...BITCOIN_ESPLORA_ENDPOINTS] : isEvm ? getChainRpcUrls(chain, rpcUrls, customChains) : entry.rpcUrls
   111	    const cdStatus = checkEndpointsCooldown(candidateUrls)
   112	    if (cdStatus.allCoolingDown) {
   113	      const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
   114	      const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
   115	      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, retryTime: cdStatus.retryTimeFormatted, errorTooltip: `HTTP 429 Rate limited: All ${entry.name} endpoints in cooldown. Retry at ${cdStatus.retryTimeFormatted}.`, snapshot: snap }
   116	    }
   117	
   118	    return enqueueBalanceRequest(async (): Promise<RowBalanceState> => {
   119	      try {
   120	        if (isBtc) {
   121	          const btcRes = await fetchBitcoinEsploraBalance({ address })
   122	          if (consumeQuota) consumeAddressCheckQuota(chain, address, quotaOpts)
   123	          const nowIso = btcRes.fetchedAt, ep = btcRes.endpointUsed ?? btcRes.rpcUrl
   124	          const actState: 'Fresh' | 'Active' = btcRes.totalSats === 0 && btcRes.txCount === 0 ? 'Fresh' : 'Active'
   125	          const snap: PersistedBalanceSnapshot = {
   126	            eth: { raw: String(btcRes.totalSats), formatted: btcRes.formatted },
   127	            usdt: { raw: '0', formatted: '0.0000' }, usdc: { raw: '0', formatted: '0.0000' },
   128	            symbol: 'BTC', status: btcRes.totalSats > 0 ? 'ok' : 'zero', endpoint: ep, blockNumber: null, checkedAt: nowIso,
   129	            confirmedSats: btcRes.confirmedSats, unconfirmedSats: btcRes.unconfirmedSats,
   130	            nonce: btcRes.txCount, hasCode: false, txCount: btcRes.txCount, activityState: actState,
   131	          }
   132	          setCachedWalletBalance(chain, address, { eth: btcRes.formatted, ethRaw: String(btcRes.totalSats), usdt: null, usdtRaw: '0', usdc: null, usdcRaw: '0', updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: null, latencyMs: btcRes.latencyMs ?? null, tokensIncluded: false, nonce: btcRes.txCount, hasCode: false, txCount: btcRes.txCount, activityState: actState })
   133	          return { eth: btcRes.formatted, usdt: null, usdc: null, symbol: 'BTC', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: null, nonce: btcRes.txCount, hasCode: false, txCount: btcRes.txCount, activityState: actState, snapshot: snap }
   134	        }
   135	
   136	        const nativeRes = await fetchNativeBalance({ address, chain, rpcUrl: effectiveCustomRpc, userRpcMap: rpcUrls, customChains, symbol: entry.symbol })
   137	        let usdtRaw = cached?.entry.usdtRaw ?? '0', usdtFmt: string | null = prevBalance?.usdt ?? cached?.entry.usdt ?? null
   138	        let usdcRaw = cached?.entry.usdcRaw ?? '0', usdcFmt: string | null = prevBalance?.usdc ?? cached?.entry.usdc ?? null
   139	
   140	        if (effectiveIncludeTokens) {
   141	          const tokenMap = await fetchMulticall3TokenBalances({ walletAddress: address, chain, tokens, userRpcMap: rpcUrls })
   142	          usdtRaw = tokenMap.USDT?.raw ?? '0'; usdtFmt = tokenMap.USDT?.formatted ?? '0.0000'
   143	          usdcRaw = tokenMap.USDC?.raw ?? '0'; usdcFmt = tokenMap.USDC?.formatted ?? '0.0000'
   144	        }
   145	
   146	        if (consumeQuota) consumeAddressCheckQuota(chain, address, quotaOpts)
   147	        const nowIso = nativeRes.fetchedAt, ep = nativeRes.endpointUsed ?? nativeRes.rpcUrl
   148	        const isFun = (parseFloat(nativeRes.formatted) || 0) > 0 || (parseFloat(usdtFmt || '0') || 0) > 0 || (parseFloat(usdcFmt || '0') || 0) > 0
   149	        const nonceVal = nativeRes.nonce ?? 0, hasCodeVal = Boolean(nativeRes.hasCode), txCountVal = nativeRes.txCount ?? nonceVal
   150	        const actState: 'Fresh' | 'Active' = isFun || nonceVal > 0 || txCountVal > 0 || hasCodeVal || nativeRes.activityState === 'Active' ? 'Active' : 'Fresh'
---
    63	export const resolveEffectiveHourlyCap = (options?: QuotaCheckOptions): number | 'unlimited' => {
    64	  const capOverride = options?.customCap !== undefined ? options.customCap : configuredHourlyCap
    65	  if (capOverride === 'unlimited' || capOverride === null || capOverride === undefined) return 'unlimited'
    66	  if (typeof capOverride === 'number' && Number.isFinite(capOverride)) {
    67	    return capOverride <= 0 ? 'unlimited' : Math.round(capOverride)
    68	  }
    69	  return 'unlimited'
    70	}
    71	
    72	export const getHourlyChecksRemaining = (options?: QuotaCheckOptions): number => {
    73	  const cutoff = Date.now() - HOURLY_WINDOW_MS
    74	  hourlyCheckTimestamps = hourlyCheckTimestamps.filter((ts) => ts > cutoff)
    75	  const effectiveCap = resolveEffectiveHourlyCap(options)
    76	  if (effectiveCap === 'unlimited') return Number.POSITIVE_INFINITY
    77	  return Math.max(0, effectiveCap - hourlyCheckTimestamps.length)
    78	}
    79	
    80	export const hasAddressCheckQuota = (chain: string, address: string, options?: QuotaCheckOptions): boolean => {
    81	  const addrKey = normAddressKey(chain, address)
    82	  if (inFlightAddressChecks.has(`${addrKey}:native`) || inFlightAddressChecks.has(`${addrKey}:tokens`)) return true
    83	  const lastQuotaMs = quotaConsumedAtByAddress.get(addrKey) ?? 0
    84	  if (Date.now() - lastQuotaMs < STRICT_MODE_DEDUPE_WINDOW_MS) return true
    85	  return getHourlyChecksRemaining(options) > 0
    86	}
    87	
    88	export const consumeHourlyChecks = (requestedCount: number, options?: QuotaCheckOptions): number => {
    89	  const remaining = getHourlyChecksRemaining(options)
    90	  if (!Number.isFinite(remaining)) return requestedCount
    91	  const allowed = Math.max(0, Math.min(requestedCount, remaining)), now = Date.now()
    92	  for (let i = 0; i < allowed; i += 1) hourlyCheckTimestamps.push(now)
    93	  return allowed
    94	}
    95	
    96	export const consumeAddressCheckQuota = (chain: string, address: string, options?: QuotaCheckOptions): boolean => {
    97	  const addrKey = normAddressKey(chain, address)
    98	  const lastQuotaMs = quotaConsumedAtByAddress.get(addrKey) ?? 0
    99	  if (Date.now() - lastQuotaMs < STRICT_MODE_DEDUPE_WINDOW_MS) return true
   100	  if (consumeHourlyChecks(1, options) <= 0) return false
   101	  quotaConsumedAtByAddress.set(addrKey, Date.now())
   102	  return true
   103	}
   104	
EXIT:0
```

---

## 3. `storageOrigin: "sheet"` & `Saved` vs `Local only` Proofs

- **Reload & Queue Safety (`storageOrigin: "sheet"`)**: `savePendingTasksSnapshot` (`lib/tasks/task-manager-storage.ts:107`) writes non-`isSheetScope` pending items (including `storageOrigin: "sheet"`) exclusively to IndexedDB/localStorage with zero Sheets calls. On reload, `HeaderTasksChip` calls `hydrateReloadTasks()` which populates `reloadPromptTasks` only (`tasks` stays empty; runner does not start) until the user explicitly clicks `Resume` (`acceptReloadTask`).
- **`Saved` vs `Local only` Gating**: `vanity-results-list.tsx:125` sets `storageOrigin` when `syncStatus === 'Saved'` and `skipPersist: true` otherwise (`'Local only'`). `runWalletBalanceBatchChunk` (`lib/tasks/task-runners.ts:78`) calls `syncBalanceFn` only when `!item.skipPersist`.

---

## 4. Verification Outputs, Diff & Checksums

```text
$ bun run scripts/test-vanity-remove-20-limit.tsx; echo EXIT:$?
PASS: more than 20 items accepted — 55 vanity matches enqueue via background tasks (50/batch, 60s cadence) and execute all 55 checks
PASS: no x/20 text rendered — VanityResultsToolbar, BatchGeneratorToolbar, and VanityHistoryExpandedRow render Check selected (N) without /20
PASS: 501 patterns still rejected — 500-pattern cap, 9-position feasibility block, and stop limits remain enforced
EXIT:0

$ bun run scripts/test-vanity-20-verify.tsx; echo EXIT:$?
PASS: 60/hour quota enforced on >60 background-task items — 60 RPC calls executed, items 61-65 blocked with Rate limited and 0 extra RPC calls
PASS: storageOrigin "sheet" items persist across reload, auto-resume stays blocked with 0 Sheets calls, and explicit Resume syncs Sheets once
PASS: Saved match calls syncBalanceFn with storageOrigin while Local only match sets skipPersist and skips syncBalanceFn
EXIT:0

$ timeout 180 ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0

$ timeout 180 ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```

### Real `diff -u`

```diff
--- /tmp/pre-round2/lib/balance-fetcher.ts	2026-12-17 12:37:51.502570500 +0000
+++ lib/balance-fetcher.ts	2026-12-17 12:38:04.001165067 +0000
@@ -81,30 +81,31 @@
   const effectiveCustomRpc = params.customRpcUrl?.trim() || (storedChainRpc && storedChainRpc !== entry.defaultRpcUrl ? storedChainRpc : undefined)
   const quotaOpts = { customRpcUrl: effectiveCustomRpc, customCap: params.customQuotaCap }
 
-  return dedupeAddressCheck(chain, address, effectiveIncludeTokens, async (): Promise<RowBalanceState> => {
-    const cached = getCachedWalletBalance(chain, address)
-    if (cached?.isFresh && !params.bypassCache && (!effectiveIncludeTokens || cached.entry.tokensIncluded)) {
-      const isFun = (parseFloat(cached.entry.eth || '0') || 0) > 0 || (parseFloat(cached.entry.usdt || '0') || 0) > 0 || (parseFloat(cached.entry.usdc || '0') || 0) > 0
-      const actState: 'Fresh' | 'Active' = cached.entry.activityState ?? (isFun || (cached.entry.nonce ?? 0) > 0 || (cached.entry.txCount ?? 0) > 0 || Boolean(cached.entry.hasCode) ? 'Active' : 'Fresh')
-      const snap: PersistedBalanceSnapshot = {
-        eth: { raw: cached.entry.ethRaw ?? cached.entry.eth ?? '0', formatted: cached.entry.eth ?? (isBtc ? '0.00000000' : '0.0000') },
-        usdt: { raw: cached.entry.usdtRaw ?? cached.entry.usdt ?? '0', formatted: cached.entry.usdt ?? '0.0000' },
-        usdc: { raw: cached.entry.usdcRaw ?? cached.entry.usdc ?? '0', formatted: cached.entry.usdc ?? '0.0000' },
-        symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: cached.entry.endpointUsed ?? '', blockNumber: cached.entry.blockNumber ?? null, checkedAt: cached.entry.updatedAt,
-        ...(cached.entry.nonce !== undefined && cached.entry.nonce !== null ? { nonce: cached.entry.nonce } : {}),
-        ...(cached.entry.hasCode !== undefined ? { hasCode: cached.entry.hasCode } : {}),
-        ...(cached.entry.txCount !== undefined && cached.entry.txCount !== null ? { txCount: cached.entry.txCount } : {}),
-        activityState: actState,
-      }
-      return { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: actState, snapshot: snap }
+  const cached = getCachedWalletBalance(chain, address)
+  if (cached?.isFresh && !params.bypassCache && (!effectiveIncludeTokens || cached.entry.tokensIncluded)) {
+    const isFun = (parseFloat(cached.entry.eth || '0') || 0) > 0 || (parseFloat(cached.entry.usdt || '0') || 0) > 0 || (parseFloat(cached.entry.usdc || '0') || 0) > 0
+    const actState: 'Fresh' | 'Active' = cached.entry.activityState ?? (isFun || (cached.entry.nonce ?? 0) > 0 || (cached.entry.txCount ?? 0) > 0 || Boolean(cached.entry.hasCode) ? 'Active' : 'Fresh')
+    const snap: PersistedBalanceSnapshot = {
+      eth: { raw: cached.entry.ethRaw ?? cached.entry.eth ?? '0', formatted: cached.entry.eth ?? (isBtc ? '0.00000000' : '0.0000') },
+      usdt: { raw: cached.entry.usdtRaw ?? cached.entry.usdt ?? '0', formatted: cached.entry.usdt ?? '0.0000' },
+      usdc: { raw: cached.entry.usdcRaw ?? cached.entry.usdc ?? '0', formatted: cached.entry.usdc ?? '0.0000' },
+      symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: cached.entry.endpointUsed ?? '', blockNumber: cached.entry.blockNumber ?? null, checkedAt: cached.entry.updatedAt,
+      ...(cached.entry.nonce !== undefined && cached.entry.nonce !== null ? { nonce: cached.entry.nonce } : {}),
+      ...(cached.entry.hasCode !== undefined ? { hasCode: cached.entry.hasCode } : {}),
+      ...(cached.entry.txCount !== undefined && cached.entry.txCount !== null ? { txCount: cached.entry.txCount } : {}),
+      activityState: actState,
     }
+    return Promise.resolve({ eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: actState, snapshot: snap })
+  }
 
-    if (consumeQuota && !hasAddressCheckQuota(chain, address, quotaOpts)) {
-      const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
-      const cap = resolveEffectiveHourlyCap(quotaOpts)
-      const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
-      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, errorTooltip: `HTTP 429: Hourly limit of ${cap === 'unlimited' ? 60 : cap} address checks reached`, snapshot: snap }
-    }
+  if (consumeQuota && !hasAddressCheckQuota(chain, address, quotaOpts)) {
+    const fb = buildFallbackState(prevBalance, cached ?? undefined), nowIso = formatVietnamIsoTimestamp()
+    const cap = resolveEffectiveHourlyCap(quotaOpts)
+    const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '', formatted: fb.eth ?? '' }, usdt: { raw: fb.usdt ?? '', formatted: fb.usdt ?? '' }, usdc: { raw: fb.usdc ?? '', formatted: fb.usdc ?? '' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? nowIso, lastErrorAt: nowIso }
+    return Promise.resolve({ ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, errorTooltip: `HTTP 429: Hourly limit of ${cap === 'unlimited' ? 60 : cap} address checks reached`, snapshot: snap })
+  }
+
+  return dedupeAddressCheck(chain, address, effectiveIncludeTokens, async (): Promise<RowBalanceState> => {
 
     const candidateUrls = isBtc ? [...BITCOIN_ESPLORA_ENDPOINTS] : isEvm ? getChainRpcUrls(chain, rpcUrls, customChains) : entry.rpcUrls
     const cdStatus = checkEndpointsCooldown(candidateUrls)
--- /tmp/pre-round2/lib/tasks/task-runners.ts	2026-12-17 12:37:51.506367304 +0000
+++ lib/tasks/task-runners.ts	2026-12-17 12:38:04.424725112 +0000
@@ -19,6 +19,7 @@
   customRpcUrl?: string
   bypassCache?: boolean
   includeTokens?: boolean
+  consumeQuota?: boolean
 }) => Promise<RowBalanceState>
 
 export type SyncBalanceRecordFn = (params: {
@@ -71,6 +72,7 @@
       customRpcUrl: customRpc,
       bypassCache: true,
       includeTokens: Boolean(item.includeTokens),
+      consumeQuota: true,
     })
 
     let syncFailed = false
--- /tmp/pre-round2/store/background-tasks.ts	2026-12-17 12:37:51.510887301 +0000
+++ store/background-tasks.ts	2026-12-17 12:38:05.433574400 +0000
@@ -64,7 +64,7 @@
       fetchSingle: async (it, ch) => {
         const res = await (runtimeDeps.fetchBalanceFn ?? fetchAddressBalanceQueued)({
           address: it.address, chain: ch, customChains: ws.customChains, tokens: ws.tokens,
-          rpcUrls: cfg.customRpcUrl ? { ...ws.rpcUrls, [ch]: cfg.customRpcUrl } : ws.rpcUrls, customRpcUrl: cfg.customRpcUrl, bypassCache: true,
+          rpcUrls: cfg.customRpcUrl ? { ...ws.rpcUrls, [ch]: cfg.customRpcUrl } : ws.rpcUrls, customRpcUrl: cfg.customRpcUrl, bypassCache: true, consumeQuota: true,
         })
         const key = `${ch}:${it.address.toLowerCase()}`
         set((s) => ({ latestBalanceUpdates: { ...s.latestBalanceUpdates, [key]: res, [`wallet:${it.walletId}`]: res } }))
--- /tmp/pre-round2/package.json	2026-12-17 12:27:19.053089069 +0000
+++ package.json	2026-12-17 12:38:46.605011068 +0000
@@ -1,6 +1,6 @@
 {
   "name": "ledgerly",
-  "version": "0.1.5",
+  "version": "0.1.6",
   "private": true,
   "scripts": {
     "dev": "next dev -p 3000",
--- /dev/null	2026-12-17 12:26:46.491285765 +0000
+++ scripts/test-vanity-20-verify.tsx	2026-12-17 12:40:42.892334627 +0000
@@ -0,0 +1,194 @@
+// scripts/test-vanity-20-verify.tsx — Offline verification of 60/hr quota on >60 items, sheet storageOrigin reload safety, and Saved vs Local only syncBalanceFn gating
+import assert from 'node:assert/strict'
+import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
+import { getHourlyChecksRemaining, HOURLY_CHECK_CAP, refundAddressCheckQuota, setConfiguredHourlyCheckCap } from '@/lib/rpc'
+import { createTaskRecord } from '@/lib/tasks/task-manager-helpers'
+import { clearPendingTasksSnapshot, loadPendingTasksSnapshot, savePendingTasksSnapshot } from '@/lib/tasks/task-manager-storage'
+import { useBackgroundTaskStore } from '@/store/background-tasks'
+import { findButtonByText, flushAsyncTicks, setupHappyDomEnv } from './test-dom-env'
+
+const mockRouter = { back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }
+const evm = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`, sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), noop = (): void => {}
+const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
+
+async function main(): Promise<void> {
+  const dom = setupHappyDomEnv({ width: 1280, height: 900 })
+  const originalFetch = globalThis.fetch
+  let rpcFetchCalls = 0, sheetFetchCalls = 0, allowSheetCalls = false
+
+  globalThis.fetch = async (input, init): Promise<Response> => {
+    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
+    if (/\/api\/sheet-store|\/api\/sheets|script\.google/i.test(url)) {
+      sheetFetchCalls += 1
+      assert(allowSheetCalls, `Unexpected Sheets call without explicit start: ${url}`)
+      return new Response(JSON.stringify({ ok: true, updatedCount: 1, failedCount: 0, failures: [] }), { status: 200 })
+    }
+    if (url.includes('/api/')) return new Response(JSON.stringify({ ok: true, items: [], wallets: [], lists: [], entries: [] }), { status: 200 })
+    if (init?.method === 'POST' && typeof init.body === 'string') {
+      rpcFetchCalls += 1
+      const parsed: unknown = JSON.parse(init.body)
+      const batch = Array.isArray(parsed) ? parsed : [parsed]
+      const reply = batch.map((req) => {
+        const id = isRec(req) ? req.id : 1, method = isRec(req) ? req.method : ''
+        const result = method === 'eth_chainId' ? '0x1' : method === 'eth_blockNumber' ? '0x10' : method === 'eth_getCode' ? '0x' : '0x0'
+        return { jsonrpc: '2.0', id, result }
+      })
+      return new Response(JSON.stringify(Array.isArray(parsed) ? reply : reply[0]), { status: 200 })
+    }
+    throw new Error(`Unexpected live network request in offline test: ${url}`)
+  }
+
+  const [{ createRoot }, { HeaderTasksChip }, { VanityResultsList }] = await Promise.all([
+    import('react-dom/client'), import('@/components/layout/header-tasks-chip'), import('@/components/vault/vanity-results-list'),
+  ])
+
+  const checkedForRefund: string[] = []
+  try {
+    await clearPendingTasksSnapshot({ indexedDB: null, localStorage: globalThis.localStorage })
+    const storageDeps = { indexedDB: null, localStorage: globalThis.localStorage }
+
+    // Case 1: 60/hour balance quota enforced across >60 background-task items (real fetchAddressBalanceQueued + getHourlyChecksRemaining + consumeQuota)
+    setConfiguredHourlyCheckCap(HOURLY_CHECK_CAP)
+    assert.equal(getHourlyChecksRemaining(), 60)
+    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })
+    useBackgroundTaskStore.getState().configureRuntimeDeps({ storageDeps, tickMs: 5, syncBalanceFn: async () => true })
+
+    const items65 = Array.from({ length: 65 }, (_, i) => {
+      const addr = evm(i + 1)
+      checkedForRefund.push(addr)
+      return { address: addr, chain: 'ethereum', chainFamily: 'evm' as const, label: `Quota-${i + 1}`, skipPersist: true }
+    })
+    const enq65 = await useBackgroundTaskStore.getState().enqueueWalletBalanceCheck({ label: 'Quota 65', scopeKey: 'quota-65', addresses: items65 })
+    assert.equal(enq65.accepted, true)
+    const taskId65 = enq65.taskId ?? ''
+    for (let i = 0; i < 400; i += 1) {
+      await sleep(60)
+      const t = useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)
+      if (t && t.checked >= 50) break
+    }
+    const mid65 = useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)
+    assert.ok(mid65 && mid65.checked === 50 && mid65.pendingItems.length === 15)
+    assert.equal(rpcFetchCalls, 50)
+    assert.equal(getHourlyChecksRemaining(), 10)
+
+    useBackgroundTaskStore.getState().checkNowTask(taskId65)
+    for (let i = 0; i < 200; i += 1) {
+      await sleep(50)
+      if (useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)?.status === 'done') break
+    }
+    const done65 = useBackgroundTaskStore.getState().tasks.find((x) => x.id === taskId65)
+    assert.ok(done65 && done65.status === 'done' && done65.checked === 65)
+    assert.equal(rpcFetchCalls, 60)
+    assert.equal(getHourlyChecksRemaining(), 0)
+    assert.equal(done65.errors, 5)
+    assert.equal(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(61)}`]?.status, 'Rate limited')
+    assert.match(useBackgroundTaskStore.getState().latestBalanceUpdates[`ethereum:${evm(65)}`]?.errorTooltip ?? '', /Hourly limit of 60/)
+    console.log('PASS: 60/hour quota enforced on >60 background-task items — 60 RPC calls executed, items 61-65 blocked with Rate limited and 0 extra RPC calls')
+
+    // Case 2: Queued items with storageOrigin "sheet" persist across reload and runner never calls Sheets without an explicit start
+    setConfiguredHourlyCheckCap('unlimited')
+    await clearPendingTasksSnapshot(storageDeps)
+    sheetFetchCalls = 0
+    allowSheetCalls = false
+    globalThis.localStorage.setItem('ledgerly.storage.mode.v1', JSON.stringify({ wallets: 'sheet', vanity: 'sheet', wordlist: 'sheet' }))
+
+    const sheetQueuedRec = createTaskRecord({
+      id: 'tsk-sheet-queued', type: 'wallet-balance-check', label: 'Sheet Vanity Queued', scopeKey: 'wallet-balance-check:sheet-queued',
+      items: [{ address: evm(301), chain: 'ethereum', id: 'v-sh-1', label: 'Sheet-1', chainFamily: 'evm', storageOrigin: 'sheet' }],
+    })
+    const sheetScopeRec = createTaskRecord({
+      id: 'tsk-sheet-scope', type: 'wallet-balance-check', label: 'Sheet Scan', scopeKey: 'wallet-balance-check:sheet:unchecked:all',
+      items: [{ address: evm(302), chain: 'ethereum', id: 'v-sh-2', chainFamily: 'evm', storageOrigin: 'sheet' }],
+      sheetConfig: { mode: 'unchecked', olderThanHours: 24, includeRunResults: false, allowedMineAddresses: [] },
+    })
+    useBackgroundTaskStore.setState({ tasks: [{ ...sheetQueuedRec, status: 'paused' }], reloadPromptTasks: [], completionToast: null, latestBalanceUpdates: {} })
+    const savedSnap = await savePendingTasksSnapshot([sheetQueuedRec, sheetScopeRec], storageDeps)
+    assert.equal(savedSnap.savedCount, 1)
+    assert.equal(sheetFetchCalls, 0)
+
+    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, latestBalanceUpdates: {} })
+    useBackgroundTaskStore.getState().configureRuntimeDeps({
+      storageDeps, tickMs: 5,
+      fetchBalanceFn: async ({ address }) => {
+        void address
+        return { eth: '0.1', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: new Date().toISOString(), isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1, snapshot: { eth: { raw: '1', formatted: '0.1' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, symbol: 'ETH', status: 'ok', endpoint: 'mock', blockNumber: 1, checkedAt: new Date().toISOString(), chain: 'ethereum' } }
+      },
+      syncBalanceFn: async ({ storageOrigin }) => { if (storageOrigin === 'sheet') await fetch('/api/sheet-store', { method: 'POST', body: '{}' }); return true },
+    })
+    const reloadEl = dom.doc.createElement('div')
+    dom.doc.body.appendChild(reloadEl)
+    const reloadRoot = createRoot(reloadEl)
+    try {
+      reloadRoot.render(<AppRouterContext.Provider value={mockRouter}><HeaderTasksChip /></AppRouterContext.Provider>)
+      for (let i = 0; i < 30 && useBackgroundTaskStore.getState().reloadPromptTasks.length === 0; i += 1) await sleep(10)
+      await flushAsyncTicks(25)
+      const loadedSnap = await loadPendingTasksSnapshot(storageDeps)
+      assert.equal(loadedSnap?.tasks[0]?.pendingItems[0]?.storageOrigin, 'sheet')
+      assert.equal(useBackgroundTaskStore.getState().reloadPromptTasks.length, 1)
+      assert.equal(useBackgroundTaskStore.getState().tasks.length, 0)
+      assert.equal(sheetFetchCalls, 0)
+
+      allowSheetCalls = true
+      const resumeBtn = findButtonByText(reloadEl, /^Resume$/)
+      assert.ok(resumeBtn, 'Reload prompt Resume button should render')
+      resumeBtn.click()
+      for (let i = 0; i < 40; i += 1) {
+        await sleep(10)
+        if (useBackgroundTaskStore.getState().tasks.find((t) => t.id === 'tsk-sheet-queued')?.status === 'done') break
+      }
+      assert.equal(sheetFetchCalls, 1)
+      console.log('PASS: storageOrigin "sheet" items persist across reload, auto-resume stays blocked with 0 Sheets calls, and explicit Resume syncs Sheets once')
+    } finally {
+      reloadRoot.unmount(); await flushAsyncTicks(25); reloadEl.remove()
+    }
+
+    // Case 3: Saved matches call syncBalanceFn, Local only matches do not
+    await clearPendingTasksSnapshot(storageDeps)
+    useBackgroundTaskStore.setState({ tasks: [], reloadPromptTasks: [], completionToast: null, pausedByVisibility: false, latestBalanceUpdates: {} })
+    const fetchedAddrs: string[] = [], syncedCalls: Array<{ address: string; storageOrigin?: string }> = []
+    useBackgroundTaskStore.getState().configureRuntimeDeps({
+      storageDeps, tickMs: 5,
+      fetchBalanceFn: async ({ address, chain }) => {
+        fetchedAddrs.push(address.toLowerCase())
+        return {
+          eth: '0.25', usdt: '0', usdc: '0', symbol: 'ETH', status: 'OK', isRefreshing: false, errorTooltip: null,
+          updatedAt: new Date().toISOString(), isStale: false, endpointUsed: 'https://rpc.mock', blockNumber: 1,
+          snapshot: { eth: { raw: '25', formatted: '0.25' }, usdt: { raw: '0', formatted: '0' }, usdc: { raw: '0', formatted: '0' }, chain, symbol: 'ETH', status: 'ok', endpoint: 'mock', blockNumber: 1, checkedAt: new Date().toISOString() },
+        }
+      },
+      syncBalanceFn: async ({ address, storageOrigin }) => { syncedCalls.push({ address: address.toLowerCase(), storageOrigin }); return true },
+    })
+
+    const savedMatch = { id: 'm-saved', address: evm(701), matchedPattern: '0000', matchedLabel: 'SavedZeros', highlightRanges: [[2, 6]] as Array<[number, number]>, attempts: 10, elapsedMs: 5, syncStatus: 'Saved' as const }
+    const localMatch = { id: 'm-local', address: evm(702), matchedPattern: '0000', matchedLabel: 'LocalZeros', highlightRanges: [[2, 6]] as Array<[number, number]>, attempts: 20, elapsedMs: 5, syncStatus: 'Local only' as const }
+    const vanityEl = dom.doc.createElement('div')
+    dom.doc.body.appendChild(vanityEl)
+    const vanityRoot = createRoot(vanityEl)
+    try {
+      vanityRoot.render(<AppRouterContext.Provider value={mockRouter}><VanityResultsList results={[savedMatch, localMatch]} onClearResults={noop} /></AppRouterContext.Provider>)
+      await flushAsyncTicks(25)
+      const selBtn = findButtonByText(vanityEl, 'Select all (2)'); assert.ok(selBtn); selBtn.click(); await flushAsyncTicks(15)
+      const chkBtn = findButtonByText(vanityEl, 'Check selected (2)'); assert.ok(chkBtn); chkBtn.click()
+      for (let i = 0; i < 60; i += 1) {
+        await sleep(10)
+        if (useBackgroundTaskStore.getState().tasks.some((t) => t.status === 'done')) break
+      }
+      assert.deepEqual(fetchedAddrs.sort(), [evm(701), evm(702)].sort())
+      assert.equal(syncedCalls.length, 1)
+      assert.equal(syncedCalls[0]?.address, evm(701))
+      assert.equal(syncedCalls[0]?.storageOrigin, 'sheet')
+      console.log('PASS: Saved match calls syncBalanceFn with storageOrigin while Local only match sets skipPersist and skips syncBalanceFn')
+    } finally {
+      vanityRoot.unmount(); await flushAsyncTicks(25); vanityEl.remove()
+    }
+  } finally {
+    for (const addr of checkedForRefund) refundAddressCheckQuota('ethereum', addr)
+    setConfiguredHourlyCheckCap('unlimited')
+    await flushAsyncTicks(4)
+    globalThis.fetch = originalFetch
+    useBackgroundTaskStore.getState().configureRuntimeDeps(null)
+    dom.cleanup()
+  }
+}
+
+main()
EXIT:0
```

### `sha256sum`

```text
$ sha256sum lib/balance-fetcher.ts lib/tasks/task-runners.ts store/background-tasks.ts components/vault/vanity-results-list.tsx components/vault/batch-generator-results.tsx lib/addresses/check-batch-job.ts scripts/test-vanity-remove-20-limit.tsx scripts/test-vanity-20-verify.tsx package.json; echo EXIT:$?
1f2369e1f777c134440e322e08d7e46c53c06efe45d6ca7282f069f76f3903fc  lib/balance-fetcher.ts
604ab5fb55a106b8322cb6117135909d5b439fb14082a8c20a7511aa2d6e9a09  lib/tasks/task-runners.ts
9e8d48ce3c318e424c2644284be6e3149e7f6feb9ae251ea3edb835d26b65e9d  store/background-tasks.ts
cd7751728eb37452915a84c2a2e16b49368fabde491a85abf3c4c0056b5cf90b  components/vault/vanity-results-list.tsx
cf2a16acbd73f496101e8e568807bb177192ca2de4e1b28b86e4e2b804a4f28f  components/vault/batch-generator-results.tsx
71ba7094394cf571af7be992f05e5839488cf9943686a5ab3c0c4cb79948f8c9  lib/addresses/check-batch-job.ts
9b4baf2f56cfdb089ce3be3a6de5ccc6386d5d601eabe24fcd1115d57d2162a7  scripts/test-vanity-remove-20-limit.tsx
0b8c909cb9df82b698a61ee1892256a0e7fdaa5ace08a3f62084c5ee54b98ac7  scripts/test-vanity-20-verify.tsx
5be4659c2fcf958adbd09f577a54e8652ab67fa3ebe32a3beab140a3d5dd458f  package.json
EXIT:0
```
