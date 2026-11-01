// components/vault/wallet-balance-types.ts — Unified wallet & balance row types (EVM, Bitcoin, Solana, Tron, Aptos, TON), persisted snapshot converter, and deduplicated queued fetcher
import { getCachedAddressClassification, matchesAddressTypeFilter } from '@/lib/address-type'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { compareAddressesHex, compareDates, compareNumbers, compareStrings, parseSortParam, type SortState } from '@/lib/sortable-table'
import type { WalletsUrlState } from '@/lib/url-state/schemas'
import { matchesWalletGroup } from '@/lib/wallet-groups'
import { inferBitcoinAddressType, inferChainFamily, migrateWalletChainSlug, pickNewerBalanceSnapshot } from '@/lib/wallet-store-helpers'
import { getFamilyAddressKey, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeNotes, mergeTags, migrateTrackedAddressesList, migrateWalletsList } from '@/lib/wallet-family-migration'
import type { ChainConfig, ChainFamily, PersistedBalanceSnapshot, RowBalanceState, SecretStorageState, ShortBalanceStatus, TrackedAddress, UnifiedWalletRow, Wallet, WalletBatchRecord } from '@/types/wallet'
import { hasPositiveBalance } from '@/types/wallet'

export { fetchAddressBalanceQueued, hasPositiveBalance }
export type { RowBalanceState, ShortBalanceStatus, UnifiedWalletRow }

export type BalanceFilterStatus = 'all' | 'funded' | 'zero' | 'empty' | 'not-checked' | 'unchecked' | 'errors' | 'tracked'
export type WalletSortColumn = 'createdAt' | 'label' | 'chain' | 'batch' | 'address' | 'balance' | 'secret'
export type BalanceSortField = WalletsUrlState['sort']
export type WalletTypeFilter = 'all' | 'seed' | 'key' | 'watch' | 'eoa' | 'contract' | 'btc-address' | 'unknown'
export type SecretStateFilter = 'all' | SecretStorageState

export const WALLET_SORT_COLUMNS: readonly WalletSortColumn[] = ['createdAt', 'label', 'chain', 'batch', 'address', 'balance', 'secret']

const WALLET_LEGACY_SORT_ALIASES: Readonly<Record<string, SortState<WalletSortColumn>>> = {
  newest: { column: 'createdAt', direction: 'desc' },
  default: { column: 'createdAt', direction: 'desc' },
  oldest: { column: 'createdAt', direction: 'asc' },
  label: { column: 'label', direction: 'asc' },
  balance: { column: 'balance', direction: 'desc' },
  eth_desc: { column: 'balance', direction: 'desc' },
  eth_asc: { column: 'balance', direction: 'asc' },
  usdt_desc: { column: 'balance', direction: 'desc' },
  usdc_desc: { column: 'balance', direction: 'desc' },
}

export const resolveWalletSortState = (sortBy: BalanceSortField): SortState<WalletSortColumn> =>
  parseSortParam(sortBy, WALLET_SORT_COLUMNS, { column: 'createdAt', direction: 'desc' }, WALLET_LEGACY_SORT_ALIASES)

export const walletSortStateToParam = (state: SortState<WalletSortColumn>): BalanceSortField => {
  const key = `${state.column}:${state.direction}`
  switch (key) {
    case 'createdAt:desc': return 'createdAt:desc'
    case 'createdAt:asc': return 'createdAt:asc'
    case 'label:asc': return 'label:asc'
    case 'label:desc': return 'label:desc'
    case 'chain:asc': return 'chain:asc'
    case 'chain:desc': return 'chain:desc'
    case 'batch:asc': return 'batch:asc'
    case 'batch:desc': return 'batch:desc'
    case 'address:asc': return 'address:asc'
    case 'address:desc': return 'address:desc'
    case 'balance:desc': return 'balance:desc'
    case 'balance:asc': return 'balance:asc'
    case 'secret:asc': return 'secret:asc'
    case 'secret:desc': return 'secret:desc'
    default: return 'createdAt:desc'
  }
}

export const persistedSnapshotToRowBalance = (snap: PersistedBalanceSnapshot, chainSlug?: string): RowBalanceState => {
  const eth = typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted, usdt = typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted, usdc = typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted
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
  dotColorClass: string; filterCategory: 'funded' | 'zero' | 'not-checked' | 'errors'; mainAmountText: string | null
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
  const migratedWallets = migrateWalletsList(wallets).merged
  const migratedTracked = migrateTrackedAddressesList(trackedAddresses).merged
  const map = new Map<string, UnifiedWalletRow>()
  for (const w of migratedWallets) {
    const chainFamily = inferChainFamily(w)
    const effectiveChain = migrateWalletChainSlug({ ...w, chainFamily })
    const addressType = inferBitcoinAddressType({ ...w, chain: effectiveChain, chainFamily })
    const key = getFamilyAddressKey(chainFamily, w.address)
    const match = migratedTracked.find((t) => getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) === key)
    const path = w.derivationPath || match?.derivationPath || (chainFamily === 'bitcoin' ? "m/84'/0'/0'/0/0" : "m/44'/60'/0'/0/0")
    const isExplicitWatch = path.startsWith('watch:') || path === 'watch-only'
    const isKeyPath = w.type === 'key' || path === 'vanity/secp256k1' || path.startsWith('key/') || path.startsWith('wif/')
    const walletType: 'seed' | 'key' | 'watch' = isExplicitWatch ? 'watch' : isKeyPath ? 'key' : 'seed'
    const secretState: SecretStorageState = w.hasSecret ? 'stored' : isExplicitWatch ? 'watch-only' : 'missing'
    const parsed = w.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
    const persistedBalances = mergeBalancesMaps(w.balances, match?.balances, w.balance, effectiveChain, match?.balance, match?.chain)
    const chainTypes = mergeChainTypesMaps(w.chainTypes, match?.chainTypes)
    const chains = mergeChainsList(w.chains, match?.chains, effectiveChain, [
      ...Object.keys(persistedBalances),
      ...Object.keys(chainTypes),
    ])
    const tags = mergeTags(w.tags, match?.tags)
    const notes = mergeNotes(w.notes, match?.note)
      map.set(key, {
      rowKey: key, walletId: w.id, trackedId: match?.id ?? null, label: w.label,
      batchId: w.batchId ?? parsed?.[2] ?? null,
      runId: w.runId ?? match?.runId ?? null,
      batchTag: w.batchTag?.trim() || extractBatchTag(w.label, false, path), address: w.address,
      chain: effectiveChain, chains: chains.length > 0 ? chains : [effectiveChain], chainFamily,
      ...(addressType ? { addressType } : {}), ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
      ...(tags.length > 0 ? { tags } : {}), ...(notes ? { notes } : {}),
      derivationPath: path, walletType, secretState, hasSecret: w.hasSecret,
      isSeedWallet: walletType === 'seed' && w.hasSecret, isTracked: Boolean(match?.tracked),
      trackedAt: match?.trackedAt ?? null,
      createdAt: w.createdAt, updatedAt: w.updatedAt ?? w.createdAt, exportedAt: w.exportedAt ?? null, verifiedRestore: Boolean(w.verifiedRestore),
      persistedBalance: pickNewerBalanceSnapshot(w.balance, match?.balance),
      persistedBalances,
    })
  }
  for (const t of migratedTracked) {
    const chainFamily = inferChainFamily(t)
    const effectiveChain = migrateWalletChainSlug({ ...t, chainFamily })
    const key = getFamilyAddressKey(chainFamily, t.address)
    if (!map.has(key)) {
      const addressType = inferBitcoinAddressType({ ...t, chain: effectiveChain, chainFamily })
      const path = t.derivationPath ?? 'watch:Watch'
      const parsed = t.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
      const balances = mergeBalancesMaps(t.balances, undefined, t.balance, effectiveChain)
      const chainTypes = mergeChainTypesMaps(t.chainTypes, undefined, t.contractType, effectiveChain)
      const chains = mergeChainsList(t.chains, undefined, effectiveChain, [
        ...Object.keys(balances),
        ...Object.keys(chainTypes),
      ])
      map.set(key, {
        rowKey: key, walletId: null, trackedId: t.id, label: t.label,
        batchId: t.batchId ?? parsed?.[2] ?? null,
        runId: t.runId ?? null,
        batchTag: extractBatchTag(t.label, true, path), address: t.address,
        chain: effectiveChain, chains: chains.length > 0 ? chains : [effectiveChain], chainFamily,
        ...(addressType ? { addressType } : {}), ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
        ...(t.tags?.length ? { tags: t.tags } : {}), ...(t.note ? { notes: t.note } : {}),
        derivationPath: path, walletType: 'watch', secretState: 'watch-only', hasSecret: false,
        isSeedWallet: false, isTracked: t.tracked, trackedAt: t.trackedAt ?? null,
        createdAt: t.createdAt, updatedAt: t.updatedAt ?? t.createdAt,
        exportedAt: null, verifiedRestore: false, persistedBalance: t.balance ?? null,
        persistedBalances: balances,
      })
    }
  }
  return Array.from(map.values())
}

export const filterAndSortWalletRows = (params: {
  rows: UnifiedWalletRow[]; searchQuery: string; chainFilter: string; typeFilter: WalletTypeFilter
  secretStateFilter?: SecretStateFilter; batchFilter: string; runIdFilter?: string; statusFilter: BalanceFilterStatus
  sortBy: BalanceSortField; resolvedBalances?: Record<string, RowBalanceState>; customChains?: ChainConfig[]
  batches?: readonly WalletBatchRecord[]
}): UnifiedWalletRow[] => {
  const { rows, searchQuery, chainFilter, typeFilter, secretStateFilter = 'all', batchFilter, runIdFilter = '', statusFilter, sortBy, resolvedBalances = {}, customChains = [], batches = [] } = params
  const q = searchQuery.trim().toLowerCase()
  const normRunId = runIdFilter.trim()
  const normStatus = statusFilter === 'empty' ? 'zero' : statusFilter === 'unchecked' ? 'not-checked' : statusFilter
  const normChainFilter = chainFilter === 'all' ? 'all' : normalizeChainSlug(chainFilter)
  const list = rows.filter((row) => {
    if (normRunId && row.runId !== normRunId && row.batchId !== normRunId) return false
    if (normChainFilter !== 'all') {
      const hasChain = row.chain.toLowerCase() === normChainFilter || (row.chains ?? []).some((c) => normalizeChainSlug(c) === normChainFilter)
      if (!hasChain) return false
    }
    if (typeFilter === 'seed' || typeFilter === 'key' || typeFilter === 'watch') {
      if (row.walletType !== typeFilter) return false
    } else if (typeFilter === 'eoa' || typeFilter === 'contract' || typeFilter === 'btc-address' || typeFilter === 'unknown') {
      const targetChain = normChainFilter !== 'all' ? normChainFilter : row.chain
      const cached = getCachedAddressClassification(row.address, targetChain)
      const stored = row.chainTypes?.[targetChain]
      if (typeFilter === 'unknown') {
        if (cached !== null || stored) return false
      } else if (typeFilter === 'eoa') {
        if (cached?.kind !== 'EOA' && stored !== 'EOA') return false
      } else if (typeFilter === 'contract') {
        if (cached?.kind !== 'Contract' && stored !== 'Contract') return false
      } else if (typeFilter === 'btc-address') {
        if (cached?.kind !== 'Address' && row.chainFamily !== 'bitcoin') return false
      } else if (!matchesAddressTypeFilter(row.address, targetChain, typeFilter)) return false
    }
    if (secretStateFilter !== 'all' && row.secretState !== secretStateFilter) return false
    if (!matchesWalletGroup(row, batchFilter, batches)) return false
    if (q && !row.label.toLowerCase().includes(q) && !row.address.toLowerCase().includes(q) && !row.batchTag.toLowerCase().includes(q) && !(row.batchId?.toLowerCase().includes(q)) && !(row.runId?.toLowerCase().includes(q))) return false
    if (normStatus === 'tracked') return row.isTracked
    if (normStatus !== 'all' && classifyWalletBalance(resolvedBalances[row.rowKey], row.chainFamily, row.chain, customChains).filterCategory !== normStatus) return false
    return true
  })
  const sortState = resolveWalletSortState(sortBy)
  const dir = sortState.direction === 'asc' ? 1 : -1
  return [...list].sort((a, b) => {
    const ba = resolvedBalances[a.rowKey], bb = resolvedBalances[b.rowKey]
    if (sortBy === 'usdt_desc') return compareNumbers(bb?.usdt ?? '0', ba?.usdt ?? '0')
    if (sortBy === 'usdc_desc') return compareNumbers(bb?.usdc ?? '0', ba?.usdc ?? '0')
    if (sortState.column === 'createdAt') return compareDates(a.createdAt, b.createdAt) * dir
    if (sortState.column === 'label') return compareStrings(a.label, b.label) * dir
    if (sortState.column === 'chain') return compareStrings(a.chain, b.chain) * dir
    if (sortState.column === 'batch') return compareStrings(a.batchTag, b.batchTag) * dir
    if (sortState.column === 'address') return compareAddressesHex(a.address, b.address) * dir
    if (sortState.column === 'balance') return compareNumbers(ba?.eth ?? '0', bb?.eth ?? '0') * dir
    if (sortState.column === 'secret') return compareStrings(a.secretState, b.secretState) * dir
    return 0
  })
}
