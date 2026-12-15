// components/vault/wallet-balance-types.ts — Unified wallet & balance row types (EVM, Bitcoin, Solana, Tron, Aptos, TON), persisted snapshot converter, and deduplicated queued fetcher
import { getCachedAddressClassification, matchesAddressTypeFilter } from '@/lib/address-type'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { isWalletSecretInDatabase } from '@/lib/secret-status-client'
import { evaluateWalletBalanceState, getBalanceFreshnessHours, type WalletCheckState, type WalletCheckStateLabel, type WalletValueClass, type WalletValueClassLabel } from '@/lib/sheets/balance-state'
import { resolveWalletStorageOrigin } from '@/lib/sheets/wallet-origin'
import { compareAddressesHex, compareDates, compareNumbers, compareStrings, parseSortParam, type SortState } from '@/lib/sortable-table'
import type { WalletsUrlState } from '@/lib/url-state/schemas'
import { matchesWalletGroup } from '@/lib/wallet-groups'
import { inferBitcoinAddressType, inferChainFamily, migrateWalletChainSlug, pickNewerBalanceSnapshot } from '@/lib/wallet-store-helpers'
import { getFamilyAddressKey, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeListIds, mergeNotes, mergeTags, migrateTrackedAddressesList, migrateWalletsList } from '@/lib/wallet-family-migration'
import type { ChainConfig, ChainFamily, PersistedBalanceSnapshot, RowBalanceState, SecretStorageState, ShortBalanceStatus, TrackedAddress, UnifiedWalletRow, Wallet, WalletBatchRecord } from '@/types/wallet'
import { hasPositiveBalance } from '@/types/wallet'

export { fetchAddressBalanceQueued, hasPositiveBalance }
export type { RowBalanceState, ShortBalanceStatus, UnifiedWalletRow, WalletCheckState, WalletCheckStateLabel, WalletValueClass, WalletValueClassLabel }
export type BalanceFilterStatus = 'all' | 'funded' | 'dust' | 'zero' | 'empty' | 'fresh' | 'stale' | 'active' | 'not-checked' | 'unchecked' | 'errors' | 'tracked'
export type WalletSortColumn = 'createdAt' | 'label' | 'chain' | 'batch' | 'address' | 'balance' | 'secret'
export type BalanceSortField = WalletsUrlState['sort']
export type WalletTypeFilter = 'all' | 'seed' | 'key' | 'watch' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'not-checked'
export type SecretStateFilter = 'all' | SecretStorageState
export const WALLET_SORT_COLUMNS: readonly WalletSortColumn[] = ['createdAt', 'label', 'chain', 'batch', 'address', 'balance', 'secret']
const WALLET_LEGACY_SORT_ALIASES: Readonly<Record<string, SortState<WalletSortColumn>>> = {
  newest: { column: 'createdAt', direction: 'desc' }, default: { column: 'createdAt', direction: 'desc' }, oldest: { column: 'createdAt', direction: 'asc' },
  label: { column: 'label', direction: 'asc' }, balance: { column: 'balance', direction: 'desc' }, eth_desc: { column: 'balance', direction: 'desc' },
  eth_asc: { column: 'balance', direction: 'asc' }, usdt_desc: { column: 'balance', direction: 'desc' }, usdc_desc: { column: 'balance', direction: 'desc' },
}
export const resolveWalletSortState = (sortBy: BalanceSortField): SortState<WalletSortColumn> =>
  parseSortParam(sortBy, WALLET_SORT_COLUMNS, { column: 'createdAt', direction: 'desc' }, WALLET_LEGACY_SORT_ALIASES)
export const walletSortStateToParam = (state: SortState<WalletSortColumn>): BalanceSortField => {
  switch (`${state.column}:${state.direction}`) {
    case 'createdAt:desc': return 'createdAt:desc'; case 'createdAt:asc': return 'createdAt:asc'; case 'label:asc': return 'label:asc'; case 'label:desc': return 'label:desc'
    case 'chain:asc': return 'chain:asc'; case 'chain:desc': return 'chain:desc'; case 'batch:asc': return 'batch:asc'; case 'batch:desc': return 'batch:desc'
    case 'address:asc': return 'address:asc'; case 'address:desc': return 'address:desc'; case 'balance:desc': return 'balance:desc'; case 'balance:asc': return 'balance:asc'
    case 'secret:asc': return 'secret:asc'; case 'secret:desc': return 'secret:desc'; default: return 'createdAt:desc'
  }
}

export const persistedSnapshotToRowBalance = (snap: PersistedBalanceSnapshot, chainSlug?: string): RowBalanceState => {
  const rawEth = typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted, rawUsdt = typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted, rawUsdc = typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted
  const status: ShortBalanceStatus = snap.status === 'rate_limited' ? 'Rate limited' : snap.status === 'error' ? 'Offline' : 'OK'
  const isErr = status !== 'OK'
  const eth = isErr && !rawEth.trim() ? null : rawEth, usdt = isErr && !rawUsdt.trim() ? null : rawUsdt, usdc = isErr && !rawUsdc.trim() ? null : rawUsdc
  const symbol = snap.symbol ?? (chainSlug ? getChainRegistryEntry(chainSlug).symbol : undefined)
  const funded = (parseFloat(eth || '0') || 0) > 0 || (parseFloat(usdt || '0') || 0) > 0 || (parseFloat(usdc || '0') || 0) > 0
  const txOrNonce = snap.txCount ?? snap.nonce ?? 0, checkedMs = snap.checkedAt ? Date.parse(snap.checkedAt) : Number.NaN
  const isStale = !Number.isFinite(checkedMs) || Date.now() - checkedMs > getBalanceFreshnessHours() * 3_600_000
  const activityState = snap.activityState ?? (status === 'OK' ? (funded || txOrNonce > 0 || Boolean(snap.hasCode) ? 'Active' : 'Fresh') : undefined)
  return {
    eth, usdt, usdc, ...(symbol ? { symbol } : {}), status, isRefreshing: false,
    errorTooltip: snap.lastErrorAt ? `Last error at ${new Date(snap.lastErrorAt).toLocaleTimeString()}` : null,
    updatedAt: snap.checkedAt, isStale, endpointUsed: snap.endpoint || null, blockNumber: snap.blockNumber ?? null,
    nonce: snap.nonce ?? null, hasCode: snap.hasCode ?? false, txCount: snap.txCount ?? null,
    ...(activityState ? { activityState } : {}), snapshot: snap,
  }
}

export const classifyWalletBalance = (
  b?: RowBalanceState, chainFamily: ChainFamily = 'evm', chainSlug: string = 'ethereum', customChains: ChainConfig[] = []
): {
  dotColorClass: string; filterCategory: 'funded' | 'zero' | 'not-checked' | 'errors'; mainAmountText: string | null
  statusLabel: string; checkedTimeShort: string | null; tooltip: string; nativeSymbol: string
  activityState: 'Fresh' | 'Active' | null; activityDetail: string | null
  checkState: WalletCheckState; checkLabel: WalletCheckStateLabel; valueClass: WalletValueClass | null; valueLabel: WalletValueClassLabel | null; usdValue: number
} => {
  const entry = getChainRegistryEntry(chainSlug, customChains), nativeSymbol = b?.symbol ?? entry.symbol
  const isBtc = chainFamily === 'bitcoin' || entry.family === 'bitcoin', zeroFmt = isBtc ? `0.00000000 ${nativeSymbol}` : `0.0000 ${nativeSymbol}`
  const ev = evaluateWalletBalanceState(b, chainSlug, { customChains })
  if (ev.checkState === 'not-checked') {
    return {
      dotColorClass: 'bg-slate-500', filterCategory: 'not-checked', mainAmountText: null, statusLabel: `Not checked (${nativeSymbol})`, checkedTimeShort: null,
      tooltip: `Not checked yet on ${entry.name} (${nativeSymbol}) · Click Check to query balance & activity state`, nativeSymbol, activityState: null, activityDetail: null,
      checkState: ev.checkState, checkLabel: ev.checkLabel, valueClass: ev.valueClass, valueLabel: ev.valueLabel, usdValue: ev.usdValue,
    }
  }
  const ethNum = ev.nativeAmount, usdtNum = ev.usdtAmount, usdcNum = ev.usdcAmount
  const funded = ethNum > 0 || usdtNum > 0 || usdcNum > 0, isError = ev.checkState === 'error'
  const mainAmountText = funded ? (isBtc ? `${b?.eth} ${nativeSymbol}` : ethNum > 0 ? `${b?.eth} ${nativeSymbol}` : usdtNum > 0 ? `${b?.usdt} USDT` : `${b?.usdc} USDC`) : null

  let checkedTimeShort: string | null = null
  if (b?.updatedAt) { try { checkedTimeShort = new Date(b.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) } catch { checkedTimeShort = b.updatedAt.slice(11, 19) } }
  const nonceVal = b?.nonce ?? b?.snapshot?.nonce ?? null, txCountVal = b?.txCount ?? b?.snapshot?.txCount ?? nonceVal, hasCodeVal = Boolean(b?.hasCode ?? b?.snapshot?.hasCode)
  const activityState: 'Fresh' | 'Active' | null = isError && b?.eth === null ? null : (b?.activityState ?? b?.snapshot?.activityState ?? (funded || (txCountVal !== null && txCountVal > 0) || hasCodeVal ? 'Active' : 'Fresh'))
  const activityDetail = activityState ? (isBtc ? `txs: ${txCountVal ?? 0}` : entry.family === 'evm' ? `nonce: ${nonceVal ?? 0}${hasCodeVal ? ', contract' : ''}` : null) : null
  const totalSats = b?.snapshot?.eth.raw ?? String(Math.round(ethNum * 100_000_000)), confSats = b?.snapshot?.confirmedSats, unconfSats = b?.snapshot?.unconfirmedSats
  const satsInfo = confSats !== undefined ? `${totalSats} sats (confirmed: ${confSats}, unconfirmed: ${unconfSats ?? 0})` : `${totalSats} sats`
  const amountsLine = isBtc ? `BTC: ${b?.eth ?? '0.00000000'} | Satoshis: ${satsInfo}` : entry.family === 'evm' ? `${nativeSymbol}: ${b?.eth ?? '—'} | USDT: ${b?.usdt ?? '—'} | USDC: ${b?.usdc ?? '—'}` : `${nativeSymbol}: ${b?.eth ?? '—'}`
  const actLine = activityState ? ` | Activity: ${activityState}${activityDetail ? ` (${activityDetail})` : ''}` : ''
  const errLine = isError && b?.errorTooltip ? ` | Error: ${b.errorTooltip}` : ''
  const tooltip = `${entry.name} · ${amountsLine} | Check: ${ev.checkLabel}${ev.valueLabel ? ` · Value: ${ev.valueLabel}` : ''}${actLine} | Endpoint: ${b?.endpointUsed ?? 'N/A'}${errLine} | Last checked: ${checkedTimeShort ?? 'Never'}`
  const baseRet = { mainAmountText, checkedTimeShort, tooltip, nativeSymbol, activityState, activityDetail, checkState: ev.checkState, checkLabel: ev.checkLabel, valueClass: ev.valueClass, valueLabel: ev.valueLabel, usdValue: ev.usdValue }

  if (isError) return { ...baseRet, dotColorClass: 'bg-rose-500', filterCategory: 'errors', statusLabel: b?.status ?? 'Error' }
  if (ev.checkState === 'stale') return { ...baseRet, dotColorClass: 'bg-amber-400', filterCategory: funded ? 'funded' : 'zero', statusLabel: mainAmountText ?? zeroFmt }
  if (funded) return { ...baseRet, dotColorClass: 'bg-emerald-400', filterCategory: 'funded', statusLabel: mainAmountText ?? zeroFmt }
  return { ...baseRet, dotColorClass: 'bg-white', filterCategory: 'zero', mainAmountText: null, statusLabel: zeroFmt }
}

export const extractBatchTag = (label: string, isTrackedOnly: boolean, derivationPath?: string): string => {
  if (derivationPath?.startsWith('watch:')) { const tagPart = derivationPath.slice(6).trim(); if (tagPart) return tagPart }
  if (derivationPath === 'watch-only') return 'Watch'
  const trimmed = label.trim(), canonical = trimmed.match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/), bracketMatch = trimmed.match(/^\[([^\]]+)\]\s*/), m = trimmed.match(/^([A-Za-z0-9-]+?)[-_#\s]\d+$/)
  if (canonical?.[1]) return canonical[1].trim()
  if (bracketMatch?.[1]) return bracketMatch[1].trim()
  if (m?.[1]) return m[1]
  const low = trimmed.toLowerCase()
  if (low.startsWith('recovered')) return 'Recovered'
  if (low.startsWith('batch')) return 'Batch-Wallet'
  if (low.startsWith('vanity')) return 'Vanity'
  if (low.startsWith('watch')) return 'Watch'
  return isTrackedOnly || trimmed.includes('#') ? 'Derived' : 'Manual'
}

export const buildUnifiedRows = (wallets: Wallet[], trackedAddresses: TrackedAddress[]): UnifiedWalletRow[] => {
  const migratedWallets = migrateWalletsList(wallets).merged, migratedTracked = migrateTrackedAddressesList(trackedAddresses).merged
  const map = new Map<string, UnifiedWalletRow>()
  for (const w of migratedWallets) {
    const chainFamily = inferChainFamily(w), effectiveChain = migrateWalletChainSlug({ ...w, chainFamily }), addressType = inferBitcoinAddressType({ ...w, chain: effectiveChain, chainFamily })
    const key = getFamilyAddressKey(chainFamily, w.address), match = migratedTracked.find((t) => getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address) === key)
    const path = w.derivationPath || match?.derivationPath || (chainFamily === 'bitcoin' ? "m/84'/0'/0'/0/0" : "m/44'/60'/0'/0/0")
    const isExplicitWatch = path.startsWith('watch:') || path === 'watch-only', isKeyPath = w.type === 'key' || path === 'vanity/secp256k1' || path.startsWith('key/') || path.startsWith('wif/')
    const storageOrigin = resolveWalletStorageOrigin({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin })
    const inDb = isWalletSecretInDatabase({ walletId: w.id, address: w.address }) || storageOrigin === 'sheet'
    const walletType: 'seed' | 'key' | 'watch' = isExplicitWatch ? 'watch' : isKeyPath ? 'key' : 'seed', secretState: SecretStorageState = (w.hasSecret || inDb) ? 'stored' : isExplicitWatch ? 'watch-only' : 'missing'
    const parsed = w.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/), persistedBalances = mergeBalancesMaps(w.balances, match?.balances, w.balance, effectiveChain, match?.balance, match?.chain)
    const chainTypes = mergeChainTypesMaps(w.chainTypes, match?.chainTypes), chains = mergeChainsList(w.chains, match?.chains, effectiveChain, [...Object.keys(persistedBalances), ...Object.keys(chainTypes)])
    const tags = mergeTags(w.tags, match?.tags), notes = mergeNotes(w.notes, match?.note), listIds = mergeListIds(w.listIds, match?.listIds)
    map.set(key, {
      rowKey: key, walletId: w.id, trackedId: match?.id ?? null, label: w.label, batchId: w.batchId ?? parsed?.[2] ?? null, runId: w.runId ?? match?.runId ?? null, ...(w.source ? { source: w.source } : {}),
      batchTag: w.batchTag?.trim() || extractBatchTag(w.label, false, path), address: w.address, chain: effectiveChain, chains: chains.length > 0 ? chains : [effectiveChain], chainFamily,
      ...(addressType ? { addressType } : {}), ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}), ...(tags.length > 0 ? { tags } : {}), ...(listIds.length > 0 ? { listIds } : {}), ...(notes ? { notes } : {}),
      ...(storageOrigin ? { storageOrigin } : {}), derivationPath: path, walletType, secretState, hasSecret: w.hasSecret || inDb, isSeedWallet: walletType === 'seed' && (w.hasSecret || inDb), isTracked: Boolean(match?.tracked), trackedAt: match?.trackedAt ?? null,
      isInternalBatch: Boolean(match?.isInternalBatch ?? w.isInternalBatch), isVaultRecovery: Boolean(match?.isVaultRecovery ?? w.isVaultRecovery),
      createdAt: w.createdAt, updatedAt: w.updatedAt ?? w.createdAt, exportedAt: w.exportedAt ?? null, verifiedRestore: Boolean(w.verifiedRestore),
      persistedBalance: pickNewerBalanceSnapshot(w.balance, match?.balance), persistedBalances,
    })
  }
  for (const t of migratedTracked) {
    const chainFamily = inferChainFamily(t), effectiveChain = migrateWalletChainSlug({ ...t, chainFamily }), key = getFamilyAddressKey(chainFamily, t.address)
    if (!map.has(key)) {
      const addressType = inferBitcoinAddressType({ ...t, chain: effectiveChain, chainFamily }), path = t.derivationPath ?? 'watch:Watch', parsed = t.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
      const balances = mergeBalancesMaps(t.balances, undefined, t.balance, effectiveChain), chainTypes = mergeChainTypesMaps(t.chainTypes, undefined, t.contractType, effectiveChain)
      const chains = mergeChainsList(t.chains, undefined, effectiveChain, [...Object.keys(balances), ...Object.keys(chainTypes)])
      const storageOrigin = resolveWalletStorageOrigin({ walletId: t.id, address: t.address, storageOrigin: t.storageOrigin })
      const inDb = isWalletSecretInDatabase({ trackedId: t.id, address: t.address }) || storageOrigin === 'sheet'
      map.set(key, {
        rowKey: key, walletId: null, trackedId: t.id, label: t.label, batchId: t.batchId ?? parsed?.[2] ?? null, runId: t.runId ?? null,
        batchTag: extractBatchTag(t.label, true, path), address: t.address, chain: effectiveChain, chains: chains.length > 0 ? chains : [effectiveChain], chainFamily,
        ...(addressType ? { addressType } : {}), ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}), ...(t.tags?.length ? { tags: t.tags } : {}), ...(t.listIds?.length ? { listIds: t.listIds } : {}), ...(t.note ? { notes: t.note } : {}),
        ...(storageOrigin ? { storageOrigin } : {}), derivationPath: path, walletType: 'watch', secretState: inDb ? 'stored' : 'watch-only', hasSecret: false, isSeedWallet: false, isTracked: t.tracked, trackedAt: t.trackedAt ?? null,
        isInternalBatch: Boolean(t.isInternalBatch), isVaultRecovery: Boolean(t.isVaultRecovery),
        createdAt: t.createdAt, updatedAt: t.updatedAt ?? t.createdAt, exportedAt: null, verifiedRestore: false, persistedBalance: t.balance ?? null, persistedBalances: balances,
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
  const q = searchQuery.trim().toLowerCase(), normRunId = runIdFilter.trim()
  const normStatus = statusFilter === 'zero' ? 'empty' : statusFilter === 'unchecked' ? 'not-checked' : statusFilter
  const normChainFilter = chainFilter === 'all' ? 'all' : normalizeChainSlug(chainFilter)
  const list = rows.filter((row) => {
    if (normRunId && row.runId !== normRunId && row.batchId !== normRunId) return false
    if (normChainFilter !== 'all') {
      const hasChain = row.chain.toLowerCase() === normChainFilter || (row.chains ?? []).some((c) => normalizeChainSlug(c) === normChainFilter)
      if (!hasChain) return false
    }
    if (typeFilter === 'seed' || typeFilter === 'key' || typeFilter === 'watch') {
      if (row.walletType !== typeFilter) return false
    } else if (typeFilter === 'eoa' || typeFilter === 'contract' || typeFilter === 'btc-address' || typeFilter === 'unknown' || typeFilter === 'not-checked') {
      const targetChain = normChainFilter !== 'all' ? normChainFilter : row.chain, cached = getCachedAddressClassification(row.address, targetChain), stored = row.chainTypes?.[targetChain]
      if (typeFilter === 'not-checked') {
        if (cached !== null || (stored && stored !== 'Unchecked' && stored !== 'pending')) return false
      } else if (typeFilter === 'unknown') {
        const isClassified = cached !== null || (Boolean(stored) && stored !== 'Unchecked' && stored !== 'pending')
        if (!isClassified) return false
        const isEoa = cached?.kind === 'EOA' || stored === 'EOA'
        const isContract = cached?.kind === 'Contract' || stored === 'Contract'
        const isBtc = (cached?.kind === 'Address' && (row.chainFamily === 'bitcoin' || targetChain === 'bitcoin')) || (row.chainFamily === 'bitcoin' && !isContract)
        if (isEoa || isContract || isBtc) return false
      } else if (typeFilter === 'eoa') { if (cached?.kind !== 'EOA' && stored !== 'EOA') return false }
      else if (typeFilter === 'contract') { if (cached?.kind !== 'Contract' && stored !== 'Contract') return false }
      else if (typeFilter === 'btc-address') { if (cached?.kind !== 'Address' && row.chainFamily !== 'bitcoin') return false }
    }
    if (secretStateFilter !== 'all' && row.secretState !== secretStateFilter) return false
    if (!matchesWalletGroup(row, batchFilter, batches)) return false
    if (q && !row.label.toLowerCase().includes(q) && !row.address.toLowerCase().includes(q) && !row.batchTag.toLowerCase().includes(q) && !(row.batchId?.toLowerCase().includes(q)) && !(row.runId?.toLowerCase().includes(q))) return false
    if (normStatus === 'all') return true
    if (normStatus === 'tracked') return row.isTracked
    const info = classifyWalletBalance(resolvedBalances[row.rowKey], row.chainFamily, row.chain, customChains)
    if (normStatus === 'active') return info.checkState !== 'not-checked' && info.checkState !== 'error' && info.activityState === 'Active'
    if (normStatus === 'not-checked' || normStatus === 'fresh' || normStatus === 'stale') return info.checkState === normStatus
    if (normStatus === 'errors') return info.checkState === 'error'
    if (normStatus === 'empty' || normStatus === 'dust' || normStatus === 'funded') return info.valueClass === normStatus
    return true
  })
  const sortState = resolveWalletSortState(sortBy), dir = sortState.direction === 'asc' ? 1 : -1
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
