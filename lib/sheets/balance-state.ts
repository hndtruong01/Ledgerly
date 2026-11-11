// lib/sheets/balance-state.ts — Per-wallet check state (Not checked, Fresh, Stale, Error), value class (Empty, Dust, Funded), scope counts, and per-chain value table rows
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { getLatestMarketSnapshot } from '@/lib/market-client'
import { buildPriceLookupMap } from '@/lib/portfolio'
import type { ChainConfig, PersistedBalanceSnapshot, RowBalanceState, ShortBalanceStatus, UnifiedWalletRow } from '@/types/wallet'

export const DEFAULT_BALANCE_FRESH_HOURS = 24
export const DEFAULT_BALANCE_DUST_USD = 1
const FRESH_HOURS_STORAGE_KEY = 'web3_vault_balance_fresh_hours_v1'
const DUST_USD_STORAGE_KEY = 'web3_vault_balance_dust_usd_v1'

export type WalletCheckState = 'not-checked' | 'fresh' | 'stale' | 'error'
export type WalletCheckStateLabel = 'Not checked' | 'Fresh' | 'Stale' | 'Error'
export type WalletValueClass = 'empty' | 'dust' | 'funded'
export type WalletValueClassLabel = 'Empty' | 'Dust' | 'Funded'
export type SheetCheckScopeMode = 'unchecked' | 'stale' | 'errors' | 'funded' | 'all'
export const SHEET_CHECK_SCOPE_MODES: readonly SheetCheckScopeMode[] = ['unchecked', 'stale', 'errors', 'funded', 'all']

export interface SheetCheckScopeCounts { unchecked: number; stale: number; errors: number; funded: number; all: number }
export interface WalletStateClassCounts { notChecked: number; fresh: number; stale: number; errors: number; empty: number; dust: number; funded: number }
export interface EvaluatedWalletBalanceState {
  checkState: WalletCheckState; checkLabel: WalletCheckStateLabel; valueClass: WalletValueClass | null; valueLabel: WalletValueClassLabel | null
  nativeAmount: number; usdtAmount: number; usdcAmount: number; priceUsd: number; usdValue: number; ageHours: number | null
}
export interface PerChainValueRow {
  chain: string; chainName: string; symbol: string; nativeAmount: number; usdtAmount: number; usdcAmount: number
  priceUsd: number; usdValue: number; checkedCount: number; totalCount: number; checkedLabel: string
}

let inMemoryFreshHours: number | null = null, inMemoryDustUsd: number | null = null
const thresholdListeners = new Set<() => void>()
const notifyThresholdListeners = (): void => { for (const fn of thresholdListeners) fn() }

export const subscribeBalanceThresholds = (listener: () => void): (() => void) => {
  thresholdListeners.add(listener)
  return () => { thresholdListeners.delete(listener) }
}

export const getBalanceFreshnessHours = (): number => {
  if (inMemoryFreshHours !== null) return inMemoryFreshHours
  if (typeof window !== 'undefined') {
    try {
      const parsed = Number(window.localStorage.getItem(FRESH_HOURS_STORAGE_KEY) ?? '')
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 8760) { inMemoryFreshHours = parsed; return parsed }
    } catch {}
  }
  inMemoryFreshHours = DEFAULT_BALANCE_FRESH_HOURS
  return DEFAULT_BALANCE_FRESH_HOURS
}

export const setBalanceFreshnessHours = (hours: number): number => {
  const clean = Number.isFinite(hours) && hours > 0 ? Math.min(8760, Math.max(0.1, Number(hours.toFixed(2)))) : DEFAULT_BALANCE_FRESH_HOURS
  inMemoryFreshHours = clean
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(FRESH_HOURS_STORAGE_KEY, String(clean)) } catch {} }
  notifyThresholdListeners()
  return clean
}

export const getBalanceDustThresholdUsd = (): number => {
  if (inMemoryDustUsd !== null) return inMemoryDustUsd
  if (typeof window !== 'undefined') {
    try {
      const val = window.localStorage.getItem(DUST_USD_STORAGE_KEY)
      const parsed = val !== null ? Number(val) : Number.NaN
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1_000_000) { inMemoryDustUsd = parsed; return parsed }
    } catch {}
  }
  inMemoryDustUsd = DEFAULT_BALANCE_DUST_USD
  return DEFAULT_BALANCE_DUST_USD
}

export const setBalanceDustThresholdUsd = (usd: number): number => {
  const clean = Number.isFinite(usd) && usd >= 0 ? Math.min(1_000_000, Math.max(0, Number(usd.toFixed(4)))) : DEFAULT_BALANCE_DUST_USD
  inMemoryDustUsd = clean
  if (typeof window !== 'undefined') { try { window.localStorage.setItem(DUST_USD_STORAGE_KEY, String(clean)) } catch {} }
  notifyThresholdListeners()
  return clean
}

export const resolveChainPriceUsd = (chainSlug: string, customChains: readonly ChainConfig[] = [], pricesMap?: Readonly<Record<string, number>>): number => {
  const entry = getChainRegistryEntry(chainSlug, [...customChains])
  const lookup = pricesMap ?? buildPriceLookupMap(getLatestMarketSnapshot()), price = lookup[entry.symbol.toUpperCase()]
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : 0
}

export const evaluateWalletBalanceState = (
  b: RowBalanceState | undefined,
  chainSlug: string = 'ethereum',
  options?: { freshHours?: number; dustUsd?: number; customChains?: readonly ChainConfig[]; pricesMap?: Readonly<Record<string, number>> },
): EvaluatedWalletBalanceState => {
  const freshHours = options?.freshHours ?? getBalanceFreshnessHours(), dustUsd = options?.dustUsd ?? getBalanceDustThresholdUsd()
  const priceUsd = resolveChainPriceUsd(chainSlug, options?.customChains, options?.pricesMap)
  const nativeAmount = Math.max(0, Number.parseFloat(b?.eth || '0') || 0), usdtAmount = Math.max(0, Number.parseFloat(b?.usdt || '0') || 0), usdcAmount = Math.max(0, Number.parseFloat(b?.usdc || '0') || 0)
  const usdValue = nativeAmount * priceUsd + usdtAmount + usdcAmount, hasPositive = nativeAmount > 0 || usdtAmount > 0 || usdcAmount > 0
  const ts = b?.updatedAt ?? b?.snapshot?.checkedAt ?? null
  const isErr = b?.status === 'Rate limited' || b?.status === 'Offline' || b?.snapshot?.status === 'rate_limited' || b?.snapshot?.status === 'error'
  if (!b || (!ts && b.status === 'Not checked' && b.eth === null && !isErr)) {
    return { checkState: 'not-checked', checkLabel: 'Not checked', valueClass: null, valueLabel: null, nativeAmount: 0, usdtAmount: 0, usdcAmount: 0, priceUsd, usdValue: 0, ageHours: null }
  }
  const parsedMs = ts ? Date.parse(ts) : Number.NaN, ageHours = Number.isFinite(parsedMs) ? Math.max(0, (Date.now() - parsedMs) / 3_600_000) : null
  const checkState: WalletCheckState = isErr ? 'error' : ageHours !== null && ageHours <= freshHours ? 'fresh' : 'stale'
  const checkLabel: WalletCheckStateLabel = checkState === 'error' ? 'Error' : checkState === 'fresh' ? 'Fresh' : 'Stale'
  if (isErr && b.eth === null && !hasPositive) {
    return { checkState, checkLabel, valueClass: null, valueLabel: null, nativeAmount, usdtAmount, usdcAmount, priceUsd, usdValue, ageHours }
  }
  const valueClass: WalletValueClass = !hasPositive ? 'empty' : usdValue > 0 && usdValue < dustUsd ? 'dust' : 'funded'
  const valueLabel: WalletValueClassLabel = valueClass === 'empty' ? 'Empty' : valueClass === 'dust' ? 'Dust' : 'Funded'
  return { checkState, checkLabel, valueClass, valueLabel, nativeAmount, usdtAmount, usdcAmount, priceUsd, usdValue, ageHours }
}

const snapshotToMinimalRowBalance = (snap: PersistedBalanceSnapshot, chainSlug: string, freshHours: number): RowBalanceState => {
  const rawEth = typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted, rawUsdt = typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted, rawUsdc = typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted
  const status: ShortBalanceStatus = snap.status === 'rate_limited' ? 'Rate limited' : snap.status === 'error' ? 'Offline' : 'OK'
  const isErr = status !== 'OK'
  const eth = isErr && !rawEth.trim() ? null : rawEth, usdt = isErr && !rawUsdt.trim() ? null : rawUsdt, usdc = isErr && !rawUsdc.trim() ? null : rawUsdc
  const ms = snap.checkedAt ? Date.parse(snap.checkedAt) : Number.NaN, isStale = !Number.isFinite(ms) || Date.now() - ms > freshHours * 3_600_000
  return { eth, usdt, usdc, ...(snap.symbol ? { symbol: snap.symbol } : {}), status, errorTooltip: snap.lastErrorAt ? `Last error at ${snap.lastErrorAt}` : null, updatedAt: snap.checkedAt, isStale, endpointUsed: snap.endpoint || chainSlug, blockNumber: snap.blockNumber ?? null, snapshot: snap }
}

export const resolveRowBalanceForChain = (
  row: UnifiedWalletRow, resolvedBalances: Readonly<Record<string, RowBalanceState>>, targetChain?: string, freshHours: number = getBalanceFreshnessHours(),
): { chainSlug: string; balance: RowBalanceState | undefined } => {
  const chainSlug = normalizeChainSlug(targetChain && targetChain !== 'all' ? targetChain : row.chain, row.chainFamily, row.address)
  const direct = resolvedBalances[`${chainSlug}:${row.address.toLowerCase()}`] ?? (chainSlug === row.chain ? resolvedBalances[row.rowKey] : undefined)
  if (direct) return { chainSlug, balance: direct }
  const snap = row.persistedBalances?.[chainSlug] ?? (chainSlug === row.chain ? row.persistedBalance : null)
  return { chainSlug, balance: snap ? snapshotToMinimalRowBalance(snap, chainSlug, freshHours) : undefined }
}

export const computeSheetCheckScopeCounts = (params: {
  rows: readonly UnifiedWalletRow[]; resolvedBalances: Readonly<Record<string, RowBalanceState>>; targetChain?: string; freshHours?: number; dustUsd?: number; customChains?: readonly ChainConfig[]
}): SheetCheckScopeCounts & WalletStateClassCounts => {
  const { rows, resolvedBalances, targetChain, freshHours = getBalanceFreshnessHours(), dustUsd = getBalanceDustThresholdUsd(), customChains = [] } = params
  const pricesMap = buildPriceLookupMap(getLatestMarketSnapshot()), normTarget = targetChain && targetChain !== 'all' ? normalizeChainSlug(targetChain) : 'all'
  let unchecked = 0, fresh = 0, stale = 0, errors = 0, empty = 0, dust = 0, funded = 0, all = 0
  for (const row of rows) {
    if (normTarget !== 'all' && normalizeChainSlug(row.chain, row.chainFamily, row.address) !== normTarget && !(row.chains ?? []).some((c) => normalizeChainSlug(c) === normTarget)) continue
    all += 1
    const { chainSlug, balance } = resolveRowBalanceForChain(row, resolvedBalances, normTarget !== 'all' ? normTarget : undefined, freshHours)
    const ev = evaluateWalletBalanceState(balance, chainSlug, { freshHours, dustUsd, customChains, pricesMap })
    if (ev.checkState === 'not-checked') unchecked += 1; else if (ev.checkState === 'fresh') fresh += 1; else if (ev.checkState === 'stale') stale += 1; else errors += 1
    if (ev.valueClass === 'empty') empty += 1; else if (ev.valueClass === 'dust') dust += 1; else if (ev.valueClass === 'funded') funded += 1
  }
  return { unchecked, notChecked: unchecked, fresh, stale, errors, empty, dust, funded, all }
}

export const computePerChainValueRows = (params: {
  rows: readonly UnifiedWalletRow[]; resolvedBalances: Readonly<Record<string, RowBalanceState>>; customChains?: readonly ChainConfig[]; freshHours?: number; dustUsd?: number
}): PerChainValueRow[] => {
  const { rows, resolvedBalances, customChains = [], freshHours = getBalanceFreshnessHours(), dustUsd = getBalanceDustThresholdUsd() } = params
  const pricesMap = buildPriceLookupMap(getLatestMarketSnapshot()), byChain = new Map<string, PerChainValueRow>()
  for (const row of rows) {
    const { chainSlug, balance } = resolveRowBalanceForChain(row, resolvedBalances, undefined, freshHours), entry = getChainRegistryEntry(chainSlug, [...customChains])
    const ev = evaluateWalletBalanceState(balance, chainSlug, { freshHours, dustUsd, customChains, pricesMap })
    const cur = byChain.get(chainSlug) ?? { chain: chainSlug, chainName: entry.name, symbol: entry.symbol, nativeAmount: 0, usdtAmount: 0, usdcAmount: 0, priceUsd: ev.priceUsd, usdValue: 0, checkedCount: 0, totalCount: 0, checkedLabel: 'checked 0 of 0' }
    cur.totalCount += 1
    if (ev.checkState !== 'not-checked') {
      cur.checkedCount += 1; cur.nativeAmount += ev.nativeAmount; cur.usdtAmount += ev.usdtAmount; cur.usdcAmount += ev.usdcAmount
      cur.usdValue = cur.nativeAmount * cur.priceUsd + cur.usdtAmount + cur.usdcAmount
    }
    cur.checkedLabel = `checked ${cur.checkedCount} of ${cur.totalCount}`
    byChain.set(chainSlug, cur)
  }
  return Array.from(byChain.values()).sort((a, b) => b.usdValue - a.usdValue || b.totalCount - a.totalCount || a.chainName.localeCompare(b.chainName))
}
