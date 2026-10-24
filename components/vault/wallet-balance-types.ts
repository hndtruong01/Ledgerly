// components/vault/wallet-balance-types.ts — Unified wallet & balance row types, status dot classifier, and address-only queued fetcher
import {
  checkEndpointsCooldown,
  enqueueBalanceRequest,
  fetchErc20Balance,
  fetchNativeBalance,
  getCachedWalletBalance,
  getChainRpcUrls,
  isRateLimitError,
  resolveChainConfig,
  setCachedWalletBalance,
} from '@/lib/rpc'
import type { ChainConfig, ChainRpcMap, Erc20TokenConfig, TrackedAddress, Wallet } from '@/types/wallet'

export type ShortBalanceStatus = 'Not checked' | 'OK' | 'Rate limited' | 'Offline'
export type BalanceFilterStatus = 'all' | 'funded' | 'zero' | 'not-checked' | 'errors'
export type BalanceSortField = 'default' | 'eth_desc' | 'eth_asc' | 'usdt_desc' | 'usdc_desc'

export interface RowBalanceState {
  eth: string | null
  usdt: string | null
  usdc: string | null
  status: ShortBalanceStatus
  isRefreshing?: boolean
  retryTime?: string | null
  errorTooltip: string | null
  updatedAt: string | null
  isStale: boolean
  endpointUsed: string | null
  blockNumber: number | null
}

export interface UnifiedWalletRow {
  rowKey: string
  walletId: string | null
  trackedId: string | null
  label: string
  batchTag: string
  address: string
  chain: string
  derivationPath: string
  walletType: 'seed' | 'key' | 'watch'
  hasSecret: boolean
  isSeedWallet: boolean
  isTracked: boolean
  createdAt: string
}

export const hasPositiveBalance = (b?: RowBalanceState): boolean =>
  Boolean(b && ((parseFloat(b.eth || '0') || 0) > 0 || (parseFloat(b.usdt || '0') || 0) > 0 || (parseFloat(b.usdc || '0') || 0) > 0))

export const classifyWalletBalance = (b?: RowBalanceState): {
  dotColorClass: string
  filterCategory: Exclude<BalanceFilterStatus, 'all'>
  mainAmountText: string | null
  statusLabel: string
  tooltip: string
} => {
  if (!b || (b.status === 'Not checked' && b.eth === null)) {
    return {
      dotColorClass: 'bg-slate-500',
      filterCategory: 'not-checked',
      mainAmountText: null,
      statusLabel: 'Not checked',
      tooltip: 'Not checked yet · Click Check to query ETH, USDT, and USDC balances',
    }
  }

  const ethNum = parseFloat(b.eth || '0') || 0
  const usdtNum = parseFloat(b.usdt || '0') || 0
  const usdcNum = parseFloat(b.usdc || '0') || 0
  const funded = ethNum > 0 || usdtNum > 0 || usdcNum > 0
  const isError = b.status === 'Rate limited' || b.status === 'Offline'
  const mainAmountText = funded ? (ethNum > 0 ? `${b.eth} ETH` : usdtNum > 0 ? `${b.usdt} USDT` : `${b.usdc} USDC`) : null

  const checkedTime = b.updatedAt ? new Date(b.updatedAt).toLocaleTimeString() : 'Never'
  const amountsLine = `ETH: ${b.eth ?? '—'} | USDT: ${b.usdt ?? '—'} | USDC: ${b.usdc ?? '—'}`
  const errLine = isError && b.errorTooltip ? ` | Error: ${b.errorTooltip}` : ''
  const tooltip = `${amountsLine} | Endpoint: ${b.endpointUsed ?? 'N/A'}${errLine} | Last checked: ${checkedTime}`

  if (isError) return { dotColorClass: 'bg-rose-500', filterCategory: 'errors', mainAmountText, statusLabel: b.status, tooltip }
  if (b.isStale) return { dotColorClass: 'bg-amber-400', filterCategory: funded ? 'funded' : 'zero', mainAmountText, statusLabel: funded ? mainAmountText! : 'Stale (0)', tooltip }
  if (funded) return { dotColorClass: 'bg-emerald-400', filterCategory: 'funded', mainAmountText, statusLabel: mainAmountText!, tooltip }
  return { dotColorClass: 'bg-white', filterCategory: 'zero', mainAmountText: null, statusLabel: '0.0000', tooltip }
}

export const extractBatchTag = (label: string, isTrackedOnly: boolean, derivationPath?: string): string => {
  if (derivationPath?.startsWith('watch:')) {
    const tagPart = derivationPath.slice(6).trim()
    if (tagPart) return tagPart
  }
  if (derivationPath === 'watch-only') return 'Watch'
  const trimmed = label.trim()
  const bracketMatch = trimmed.match(/^\[([^\]]+)\]\s*/)
  if (bracketMatch?.[1]) return bracketMatch[1].trim()
  const m = trimmed.match(/^([A-Za-z0-9]+)[-_#\s]\d+/)
  if (m?.[1]) return m[1]
  if (trimmed.toLowerCase().startsWith('recovered')) return 'Recovered'
  if (trimmed.toLowerCase().startsWith('batch')) return 'Batch'
  if (trimmed.toLowerCase().startsWith('vanity')) return 'Vanity'
  if (trimmed.toLowerCase().startsWith('watch')) return 'Watch'
  return isTrackedOnly || trimmed.includes('#') ? 'Derived' : 'Manual'
}

export const buildUnifiedRows = (wallets: Wallet[], trackedAddresses: TrackedAddress[]): UnifiedWalletRow[] => {
  const map = new Map<string, UnifiedWalletRow>()
  for (const w of wallets) {
    const key = `${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`
    const match = trackedAddresses.find((t) => t.chain.toLowerCase() === w.chain.toLowerCase() && t.address.trim().toLowerCase() === w.address.trim().toLowerCase())
    const path = w.derivationPath || match?.derivationPath || "m/44'/60'/0'/0/0"
    const isKeyPath = w.type === 'key' || path === 'vanity/secp256k1' || path === 'key/secp256k1'
    const walletType: 'seed' | 'key' | 'watch' = !w.hasSecret || path.startsWith('watch:') ? 'watch' : isKeyPath ? 'key' : 'seed'
    const isSeedWallet = walletType === 'seed'
    map.set(key, {
      rowKey: key, walletId: w.id, trackedId: match?.id ?? null, label: w.label,
      batchTag: w.batchTag?.trim() || extractBatchTag(w.label, false, path), address: w.address, chain: w.chain,
      derivationPath: path, walletType, hasSecret: w.hasSecret, isSeedWallet, isTracked: Boolean(match?.tracked), createdAt: w.createdAt,
    })
  }
  for (const t of trackedAddresses) {
    const key = `${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`
    if (!map.has(key)) {
      const path = t.derivationPath ?? 'watch:Watch'
      map.set(key, {
        rowKey: key, walletId: null, trackedId: t.id, label: t.label,
        batchTag: extractBatchTag(t.label, true, path), address: t.address, chain: t.chain,
        derivationPath: path, walletType: 'watch', hasSecret: false, isSeedWallet: false, isTracked: t.tracked, createdAt: t.createdAt,
      })
    }
  }
  return Array.from(map.values())
}

const buildFallbackState = (prev?: RowBalanceState, cached?: { entry: { eth: string | null; usdt: string | null; usdc: string | null; updatedAt: string; endpointUsed: string | null; blockNumber: number | null } }) => ({
  eth: prev?.eth ?? cached?.entry.eth ?? null,
  usdt: prev?.usdt ?? cached?.entry.usdt ?? null,
  usdc: prev?.usdc ?? cached?.entry.usdc ?? null,
  updatedAt: prev?.updatedAt ?? cached?.entry.updatedAt ?? null,
  isStale: Boolean(prev?.eth !== null && prev?.eth !== undefined ? true : cached?.entry.eth),
  endpointUsed: prev?.endpointUsed ?? cached?.entry.endpointUsed ?? null,
  blockNumber: prev?.blockNumber ?? cached?.entry.blockNumber ?? null,
})

export const fetchAddressBalanceQueued = async (params: {
  address: string; chain: string; customChains: ChainConfig[]; tokens: Erc20TokenConfig[]; rpcUrls: ChainRpcMap; prevBalance?: RowBalanceState; bypassCache?: boolean
}): Promise<RowBalanceState> => {
  const { address, chain, customChains, tokens, rpcUrls, prevBalance } = params
  const cached = getCachedWalletBalance(chain, address)
  if (cached?.isFresh && !params.bypassCache) {
    return {
      eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', isRefreshing: false,
      errorTooltip: cached.entry.endpointUsed ? `Cached (60s TTL) · ${cached.entry.endpointUsed}` : 'Cached (60s TTL)',
      updatedAt: cached.entry.updatedAt, isStale: false, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
    }
  }

  const candidateUrls = getChainRpcUrls(chain, rpcUrls)
  const cdStatus = checkEndpointsCooldown(candidateUrls)
  if (cdStatus.allCoolingDown) {
    return { ...buildFallbackState(prevBalance, cached ?? undefined), status: 'Rate limited', isRefreshing: false, retryTime: cdStatus.retryTimeFormatted, errorTooltip: `Rate limited: All ${chain} endpoints in cooldown. Retry at ${cdStatus.retryTimeFormatted}.` }
  }

  return enqueueBalanceRequest(async (): Promise<RowBalanceState> => {
    const chainMeta = resolveChainConfig(chain, customChains)
    const chainTokens = tokens.filter((t) => t.chain.toLowerCase() === chain.toLowerCase())
    const usdtToken = chainTokens.find((t) => t.symbol.toUpperCase() === 'USDT')
    const usdcToken = chainTokens.find((t) => t.symbol.toUpperCase() === 'USDC')
    try {
      const [nativeRes, usdtVal, usdcVal] = await Promise.all([
        fetchNativeBalance({ address, chain, userRpcMap: rpcUrls, symbol: chainMeta.symbol }),
        usdtToken ? fetchErc20Balance({ walletAddress: address, token: usdtToken, userRpcMap: rpcUrls }) : Promise.resolve('0.0000'),
        usdcToken ? fetchErc20Balance({ walletAddress: address, token: usdcToken, userRpcMap: rpcUrls }) : Promise.resolve('0.0000'),
      ])
      const nowIso = nativeRes.fetchedAt
      setCachedWalletBalance(chain, address, {
        eth: nativeRes.formatted, usdt: usdtVal, usdc: usdcVal, updatedAt: nowIso, fetchedAtMs: Date.now(),
        endpointUsed: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null,
      })
      return { eth: nativeRes.formatted, usdt: usdtVal, usdc: usdcVal, status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: nowIso, isStale: false, endpointUsed: nativeRes.endpointUsed ?? nativeRes.rpcUrl, blockNumber: nativeRes.blockNumber ?? null }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'RPC connection failed'
      const is429 = isRateLimitError(msg)
      const afterCheck = checkEndpointsCooldown(candidateUrls)
      return { ...buildFallbackState(prevBalance, cached ?? undefined), status: is429 ? 'Rate limited' : 'Offline', isRefreshing: false, retryTime: is429 ? afterCheck.retryTimeFormatted : null, errorTooltip: msg.slice(0, 90) }
    }
  })
}
