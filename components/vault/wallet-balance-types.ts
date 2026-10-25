// components/vault/wallet-balance-types.ts — Unified wallet & balance row types (EVM, Bitcoin, Solana, Tron), persisted snapshot converter, and deduplicated queued fetcher
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import {
  BITCOIN_ESPLORA_ENDPOINTS, checkEndpointsCooldown, consumeAddressCheckQuota, dedupeAddressCheck,
  enqueueBalanceRequest, fetchBitcoinEsploraBalance, fetchMulticall3TokenBalances, fetchNativeBalance,
  getCachedWalletBalance, getChainRpcUrls, isBitcoinChain, isRateLimitError, setCachedWalletBalance,
} from '@/lib/rpc'
import { inferBitcoinAddressType, inferChainFamily, migrateWalletChainSlug, pickNewerBalanceSnapshot } from '@/lib/wallet-store-helpers'
import type { BitcoinAddressType, ChainConfig, ChainFamily, ChainRpcMap, Erc20TokenConfig, PersistedBalanceSnapshot, SecretStorageState, TrackedAddress, Wallet } from '@/types/wallet'

export type ShortBalanceStatus = 'Not checked' | 'OK' | 'Rate limited' | 'Offline'
export type BalanceFilterStatus = 'all' | 'funded' | 'zero' | 'not-checked' | 'errors'
export type BalanceSortField = 'default' | 'eth_desc' | 'eth_asc' | 'usdt_desc' | 'usdc_desc'
export type WalletTypeFilter = 'all' | 'seed' | 'key' | 'watch'
export type SecretStateFilter = 'all' | SecretStorageState

export interface RowBalanceState {
  eth: string | null; usdt: string | null; usdc: string | null; symbol?: string; status: ShortBalanceStatus
  isRefreshing?: boolean; retryTime?: string | null; errorTooltip: string | null; updatedAt: string | null
  isStale: boolean; endpointUsed: string | null; blockNumber: number | null; snapshot?: PersistedBalanceSnapshot
}

export interface UnifiedWalletRow {
  rowKey: string; walletId: string | null; trackedId: string | null; label: string; batchId: string | null; batchTag: string
  address: string; chain: string; chainFamily: ChainFamily; addressType?: BitcoinAddressType
  derivationPath: string; walletType: 'seed' | 'key' | 'watch'
  secretState: SecretStorageState; hasSecret: boolean; isSeedWallet: boolean; isTracked: boolean
  createdAt: string; exportedAt: string | null; verifiedRestore: boolean
  persistedBalance?: PersistedBalanceSnapshot | null
  persistedBalances?: Record<string, PersistedBalanceSnapshot>
}

export const hasPositiveBalance = (b?: RowBalanceState): boolean =>
  Boolean(b && ((parseFloat(b.eth || '0') || 0) > 0 || (parseFloat(b.usdt || '0') || 0) > 0 || (parseFloat(b.usdc || '0') || 0) > 0))

export const persistedSnapshotToRowBalance = (snap: PersistedBalanceSnapshot, chainSlug?: string): RowBalanceState => {
  const eth = typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted
  const usdt = typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted
  const usdc = typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted
  const status: ShortBalanceStatus = snap.status === 'rate_limited' ? 'Rate limited' : snap.status === 'error' ? 'Offline' : 'OK'
  const symbol = snap.symbol ?? (chainSlug ? getChainRegistryEntry(chainSlug).symbol : undefined)
  return {
    eth, usdt, usdc, ...(symbol ? { symbol } : {}), status, isRefreshing: false,
    errorTooltip: snap.lastErrorAt ? `Last error at ${new Date(snap.lastErrorAt).toLocaleTimeString()}` : null,
    updatedAt: snap.checkedAt, isStale: true, endpointUsed: snap.endpoint || null, blockNumber: snap.blockNumber ?? null, snapshot: snap,
  }
}

export const classifyWalletBalance = (
  b?: RowBalanceState,
  chainFamily: ChainFamily = 'evm',
  chainSlug: string = 'ethereum',
  customChains: ChainConfig[] = []
): {
  dotColorClass: string; filterCategory: Exclude<BalanceFilterStatus, 'all'>; mainAmountText: string | null
  statusLabel: string; checkedTimeShort: string | null; tooltip: string; nativeSymbol: string
} => {
  const entry = getChainRegistryEntry(chainSlug, customChains)
  const nativeSymbol = b?.symbol ?? entry.symbol
  const isBtc = chainFamily === 'bitcoin' || entry.family === 'bitcoin'
  const zeroFmt = isBtc ? `0.00000000 ${nativeSymbol}` : `0.0000 ${nativeSymbol}`
  if (!b || (b.status === 'Not checked' && b.eth === null)) {
    return {
      dotColorClass: 'bg-slate-500', filterCategory: 'not-checked', mainAmountText: null, statusLabel: `Not checked (${nativeSymbol})`, checkedTimeShort: null,
      tooltip: `Not checked yet on ${entry.name} (${nativeSymbol}) · Click Check to query balance`, nativeSymbol,
    }
  }
  const ethNum = parseFloat(b.eth || '0') || 0, usdtNum = parseFloat(b.usdt || '0') || 0, usdcNum = parseFloat(b.usdc || '0') || 0
  const funded = ethNum > 0 || usdtNum > 0 || usdcNum > 0
  const isError = b.status === 'Rate limited' || b.status === 'Offline'
  const mainAmountText = funded
    ? (isBtc ? `${b.eth} ${nativeSymbol}` : ethNum > 0 ? `${b.eth} ${nativeSymbol}` : usdtNum > 0 ? `${b.usdt} USDT` : `${b.usdc} USDC`)
    : null

  let checkedTimeShort: string | null = null
  if (b.updatedAt) {
    try { checkedTimeShort = new Date(b.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }
    catch { checkedTimeShort = b.updatedAt.slice(11, 19) }
  }
  const totalSats = b.snapshot?.eth.raw ?? String(Math.round(ethNum * 100_000_000))
  const confSats = b.snapshot?.confirmedSats
  const unconfSats = b.snapshot?.unconfirmedSats
  const satsInfo = confSats !== undefined ? `${totalSats} sats (confirmed: ${confSats}, unconfirmed: ${unconfSats ?? 0})` : `${totalSats} sats`
  const amountsLine = isBtc
    ? `BTC: ${b.eth ?? '0.00000000'} | Satoshis: ${satsInfo}`
    : entry.family === 'evm'
      ? `${nativeSymbol}: ${b.eth ?? '—'} | USDT: ${b.usdt ?? '—'} | USDC: ${b.usdc ?? '—'}`
      : `${nativeSymbol}: ${b.eth ?? '—'}`
  const errLine = isError && b.errorTooltip ? ` | Error: ${b.errorTooltip}` : ''
  const tooltip = `${entry.name} · ${amountsLine} | Endpoint: ${b.endpointUsed ?? 'N/A'}${errLine} | Last checked: ${checkedTimeShort ?? 'Never'}`

  if (isError) return { dotColorClass: 'bg-rose-500', filterCategory: 'errors', mainAmountText, statusLabel: b.status, checkedTimeShort, tooltip, nativeSymbol }
  if (b.isStale) return { dotColorClass: 'bg-amber-400', filterCategory: funded ? 'funded' : 'zero', mainAmountText, statusLabel: funded ? mainAmountText! : zeroFmt, checkedTimeShort, tooltip, nativeSymbol }
  if (funded) return { dotColorClass: 'bg-emerald-400', filterCategory: 'funded', mainAmountText, statusLabel: mainAmountText!, checkedTimeShort, tooltip, nativeSymbol }
  return { dotColorClass: 'bg-white', filterCategory: 'zero', mainAmountText: null, statusLabel: zeroFmt, checkedTimeShort, tooltip, nativeSymbol }
}

export const extractBatchTag = (label: string, isTrackedOnly: boolean, derivationPath?: string): string => {
  if (derivationPath?.startsWith('watch:')) { const tagPart = derivationPath.slice(6).trim(); if (tagPart) return tagPart }
  if (derivationPath === 'watch-only') return 'Watch'
  const trimmed = label.trim()
  const canonical = trimmed.match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
  if (canonical?.[1]) return canonical[1].trim()
  const bracketMatch = trimmed.match(/^\[([^\]]+)\]\s*/)
  if (bracketMatch?.[1]) return bracketMatch[1].trim()
  const m = trimmed.match(/^([A-Za-z0-9-]+?)[-_#\s]\d+$/)
  if (m?.[1]) return m[1]
  if (trimmed.toLowerCase().startsWith('recovered')) return 'Recovered'
  if (trimmed.toLowerCase().startsWith('batch')) return 'Batch-Wallet'
  if (trimmed.toLowerCase().startsWith('vanity')) return 'Vanity'
  if (trimmed.toLowerCase().startsWith('watch')) return 'Watch'
  return isTrackedOnly || trimmed.includes('#') ? 'Derived' : 'Manual'
}

export const buildUnifiedRows = (wallets: Wallet[], trackedAddresses: TrackedAddress[]): UnifiedWalletRow[] => {
  const map = new Map<string, UnifiedWalletRow>()
  for (const w of wallets) {
    const chainFamily = inferChainFamily(w)
    const effectiveChain = migrateWalletChainSlug({ ...w, chainFamily })
    const addressType = inferBitcoinAddressType({ ...w, chain: effectiveChain, chainFamily })
    const key = `${effectiveChain.toLowerCase()}:${w.address.trim().toLowerCase()}`
    const match = trackedAddresses.find((t) => migrateWalletChainSlug(t) === effectiveChain && t.address.trim().toLowerCase() === w.address.trim().toLowerCase())
    const path = w.derivationPath || match?.derivationPath || (chainFamily === 'bitcoin' ? "m/84'/0'/0'/0/0" : "m/44'/60'/0'/0/0")
    const isExplicitWatch = path.startsWith('watch:') || path === 'watch-only'
    const isKeyPath = w.type === 'key' || path === 'vanity/secp256k1' || path.startsWith('key/') || path.startsWith('wif/')
    const walletType: 'seed' | 'key' | 'watch' = isExplicitWatch ? 'watch' : isKeyPath ? 'key' : 'seed'
    const secretState: SecretStorageState = w.hasSecret ? 'stored' : isExplicitWatch ? 'watch-only' : 'missing'
    const parsed = w.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
    const persistedBalances = { ...(match?.balances ?? {}), ...(w.balances ?? {}) }
    map.set(key, {
      rowKey: key, walletId: w.id, trackedId: match?.id ?? null, label: w.label,
      batchId: w.batchId ?? parsed?.[2] ?? null,
      batchTag: w.batchTag?.trim() || extractBatchTag(w.label, false, path), address: w.address,
      chain: effectiveChain, chainFamily, ...(addressType ? { addressType } : {}),
      derivationPath: path, walletType, secretState, hasSecret: w.hasSecret,
      isSeedWallet: walletType === 'seed' && w.hasSecret, isTracked: Boolean(match?.tracked),
      createdAt: w.createdAt, exportedAt: w.exportedAt ?? null, verifiedRestore: Boolean(w.verifiedRestore),
      persistedBalance: pickNewerBalanceSnapshot(w.balance, match?.balance),
      persistedBalances,
    })
  }
  for (const t of trackedAddresses) {
    const chainFamily = inferChainFamily(t)
    const effectiveChain = migrateWalletChainSlug({ ...t, chainFamily })
    const addressType = inferBitcoinAddressType({ ...t, chain: effectiveChain, chainFamily })
    const key = `${effectiveChain.toLowerCase()}:${t.address.trim().toLowerCase()}`
    if (!map.has(key)) {
      const path = t.derivationPath ?? 'watch:Watch'
      const parsed = t.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
      map.set(key, {
        rowKey: key, walletId: null, trackedId: t.id, label: t.label,
        batchId: parsed?.[2] ?? null,
        batchTag: extractBatchTag(t.label, true, path), address: t.address,
        chain: effectiveChain, chainFamily, ...(addressType ? { addressType } : {}),
        derivationPath: path, walletType: 'watch', secretState: 'watch-only', hasSecret: false,
        isSeedWallet: false, isTracked: t.tracked, createdAt: t.createdAt,
        exportedAt: null, verifiedRestore: false, persistedBalance: t.balance ?? null,
        persistedBalances: t.balances,
      })
    }
  }
  return Array.from(map.values())
}

const buildFallbackState = (prev?: RowBalanceState, cached?: { entry: { eth: string | null; usdt: string | null; usdc: string | null; updatedAt: string; endpointUsed: string | null; blockNumber: number | null } }) => ({
  eth: prev?.eth ?? cached?.entry.eth ?? null, usdt: prev?.usdt ?? cached?.entry.usdt ?? null, usdc: prev?.usdc ?? cached?.entry.usdc ?? null,
  updatedAt: prev?.updatedAt ?? cached?.entry.updatedAt ?? null, isStale: Boolean(prev?.eth !== null && prev?.eth !== undefined ? true : cached?.entry.eth),
  endpointUsed: prev?.endpointUsed ?? cached?.entry.endpointUsed ?? null, blockNumber: prev?.blockNumber ?? cached?.entry.blockNumber ?? null,
})

export const fetchAddressBalanceQueued = (params: {
  address: string; chain: string; customChains: ChainConfig[]; tokens: Erc20TokenConfig[]; rpcUrls: ChainRpcMap
  prevBalance?: RowBalanceState; bypassCache?: boolean; includeTokens?: boolean; consumeQuota?: boolean
}): Promise<RowBalanceState> => {
  const { address, customChains, tokens, rpcUrls, prevBalance, includeTokens = false, consumeQuota = true } = params
  const chain = normalizeChainSlug(params.chain, undefined, address)
  const entry = getChainRegistryEntry(chain, customChains)
  const isBtc = entry.family === 'bitcoin' || isBitcoinChain(chain)
  const isEvm = entry.family === 'evm'
  const effectiveIncludeTokens = isEvm && includeTokens

  return dedupeAddressCheck(chain, address, effectiveIncludeTokens, async (): Promise<RowBalanceState> => {
    const cached = getCachedWalletBalance(chain, address)
    if (cached?.isFresh && !params.bypassCache && (!effectiveIncludeTokens || cached.entry.tokensIncluded)) {
      const isFun = (parseFloat(cached.entry.eth || '0') || 0) > 0 || (parseFloat(cached.entry.usdt || '0') || 0) > 0 || (parseFloat(cached.entry.usdc || '0') || 0) > 0
      const snap: PersistedBalanceSnapshot = {
        eth: { raw: cached.entry.ethRaw ?? cached.entry.eth ?? '0', formatted: cached.entry.eth ?? (isBtc ? '0.00000000' : '0.0000') },
        usdt: { raw: cached.entry.usdtRaw ?? cached.entry.usdt ?? '0', formatted: cached.entry.usdt ?? '0.0000' },
        usdc: { raw: cached.entry.usdcRaw ?? cached.entry.usdc ?? '0', formatted: cached.entry.usdc ?? '0.0000' },
        symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: cached.entry.endpointUsed ?? '', blockNumber: cached.entry.blockNumber ?? null, checkedAt: cached.entry.updatedAt,
      }
      return { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, snapshot: snap }
    }

    if (consumeQuota && !consumeAddressCheckQuota(chain, address)) {
      const fb = buildFallbackState(prevBalance, cached ?? undefined)
      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, errorTooltip: 'Hourly limit of 60 address checks reached' }
    }

    const candidateUrls = isBtc ? [...BITCOIN_ESPLORA_ENDPOINTS] : isEvm ? getChainRpcUrls(chain, rpcUrls, customChains) : entry.rpcUrls
    const cdStatus = checkEndpointsCooldown(candidateUrls)
    if (cdStatus.allCoolingDown) {
      const fb = buildFallbackState(prevBalance, cached ?? undefined)
      const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '0', formatted: fb.eth ?? (isBtc ? '0.00000000' : '0.0000') }, usdt: { raw: fb.usdt ?? '0', formatted: fb.usdt ?? '0.0000' }, usdc: { raw: fb.usdc ?? '0', formatted: fb.usdc ?? '0.0000' }, symbol: entry.symbol, status: 'rate_limited', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? new Date().toISOString(), lastErrorAt: new Date().toISOString() }
      return { ...fb, symbol: entry.symbol, status: 'Rate limited', isRefreshing: false, retryTime: cdStatus.retryTimeFormatted, errorTooltip: `Rate limited: All ${entry.name} endpoints in cooldown. Retry at ${cdStatus.retryTimeFormatted}.`, snapshot: snap }
    }

    return enqueueBalanceRequest(async (): Promise<RowBalanceState> => {
      try {
        if (isBtc) {
          const btcRes = await fetchBitcoinEsploraBalance({ address })
          const nowIso = btcRes.fetchedAt, ep = btcRes.endpointUsed ?? btcRes.rpcUrl
          const snap: PersistedBalanceSnapshot = {
            eth: { raw: String(btcRes.totalSats), formatted: btcRes.formatted },
            usdt: { raw: '0', formatted: '0.0000' }, usdc: { raw: '0', formatted: '0.0000' },
            symbol: 'BTC', status: btcRes.totalSats > 0 ? 'ok' : 'zero', endpoint: ep, blockNumber: null, checkedAt: nowIso,
            confirmedSats: btcRes.confirmedSats, unconfirmedSats: btcRes.unconfirmedSats,
          }
          setCachedWalletBalance(chain, address, { eth: btcRes.formatted, ethRaw: String(btcRes.totalSats), usdt: null, usdtRaw: '0', usdc: null, usdcRaw: '0', updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: null, latencyMs: btcRes.latencyMs ?? null, tokensIncluded: false })
          return { eth: btcRes.formatted, usdt: null, usdc: null, symbol: 'BTC', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: null, snapshot: snap }
        }

        const nativeRes = await fetchNativeBalance({ address, chain, userRpcMap: rpcUrls, customChains, symbol: entry.symbol })
        let usdtRaw = cached?.entry.usdtRaw ?? '0', usdtFmt: string | null = prevBalance?.usdt ?? cached?.entry.usdt ?? null
        let usdcRaw = cached?.entry.usdcRaw ?? '0', usdcFmt: string | null = prevBalance?.usdc ?? cached?.entry.usdc ?? null

        if (effectiveIncludeTokens) {
          const tokenMap = await fetchMulticall3TokenBalances({ walletAddress: address, chain, tokens, userRpcMap: rpcUrls })
          usdtRaw = tokenMap.USDT?.raw ?? '0'; usdtFmt = tokenMap.USDT?.formatted ?? '0.0000'
          usdcRaw = tokenMap.USDC?.raw ?? '0'; usdcFmt = tokenMap.USDC?.formatted ?? '0.0000'
        }

        const nowIso = nativeRes.fetchedAt, ep = nativeRes.endpointUsed ?? nativeRes.rpcUrl
        const isFun = (parseFloat(nativeRes.formatted) || 0) > 0 || (parseFloat(usdtFmt || '0') || 0) > 0 || (parseFloat(usdcFmt || '0') || 0) > 0
        const snap: PersistedBalanceSnapshot = {
          eth: { raw: nativeRes.rawWei, formatted: nativeRes.formatted },
          usdt: { raw: usdtRaw, formatted: usdtFmt ?? '0.0000' },
          usdc: { raw: usdcRaw, formatted: usdcFmt ?? '0.0000' },
          symbol: entry.symbol, status: isFun ? 'ok' : 'zero', endpoint: ep, blockNumber: nativeRes.blockNumber ?? null, checkedAt: nowIso,
        }
        setCachedWalletBalance(chain, address, { eth: nativeRes.formatted, ethRaw: nativeRes.rawWei, usdt: usdtFmt, usdtRaw, usdc: usdcFmt, usdcRaw, updatedAt: nowIso, fetchedAtMs: Date.now(), endpointUsed: ep, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null, tokensIncluded: effectiveIncludeTokens })
        return { eth: nativeRes.formatted, usdt: usdtFmt, usdc: usdcFmt, symbol: entry.symbol, status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: ep, blockNumber: nativeRes.blockNumber ?? null, snapshot: snap }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'RPC connection failed', is429 = isRateLimitError(msg), afterCheck = checkEndpointsCooldown(candidateUrls), fb = buildFallbackState(prevBalance, cached ?? undefined)
        const snap: PersistedBalanceSnapshot = { eth: { raw: fb.eth ?? '0', formatted: fb.eth ?? (isBtc ? '0.00000000' : '0.0000') }, usdt: { raw: fb.usdt ?? '0', formatted: fb.usdt ?? '0.0000' }, usdc: { raw: fb.usdc ?? '0', formatted: fb.usdc ?? '0.0000' }, symbol: entry.symbol, status: is429 ? 'rate_limited' : 'error', endpoint: fb.endpointUsed ?? '', blockNumber: fb.blockNumber ?? null, checkedAt: fb.updatedAt ?? new Date().toISOString(), lastErrorAt: new Date().toISOString() }
        return { ...fb, symbol: entry.symbol, status: is429 ? 'Rate limited' : 'Offline', isRefreshing: false, retryTime: is429 ? afterCheck.retryTimeFormatted : null, errorTooltip: msg.slice(0, 90), snapshot: snap }
      }
    })
  })
}
