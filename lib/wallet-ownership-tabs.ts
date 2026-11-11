// lib/wallet-ownership-tabs.ts — Ownership tab classification ("Mine", "Run results", "All"), persistence, and run-filter helpers
import { getMemberListIdsForRow } from '@/lib/named-lists'
import type { UnifiedWalletRow } from '@/types/wallet'

export type WalletOwnershipTab = 'mine' | 'run-results' | 'all'

export const WALLET_OWNERSHIP_TABS: readonly WalletOwnershipTab[] = ['mine', 'run-results', 'all']
export const WALLET_OWNERSHIP_TAB_STORAGE_KEY = 'ledgerly_wallets_ownership_tab_v1'

const MANUAL_SOURCES: ReadonlySet<string> = new Set([
  'import',
  'safe-wallet',
  'derive',
  'recover',
  'manual',
  'migration',
])

const RUN_SOURCES: ReadonlySet<string> = new Set(['vanity', 'wordlist'])

export const parseWalletOwnershipTab = (raw: string | null | undefined): WalletOwnershipTab => {
  if (raw === 'mine' || raw === 'run-results' || raw === 'all') return raw
  return 'mine'
}

export const readPersistedOwnershipTab = (): WalletOwnershipTab => {
  if (typeof window === 'undefined') return 'mine'
  try {
    return parseWalletOwnershipTab(window.localStorage.getItem(WALLET_OWNERSHIP_TAB_STORAGE_KEY))
  } catch {
    return 'mine'
  }
}

export const writePersistedOwnershipTab = (tab: WalletOwnershipTab): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(WALLET_OWNERSHIP_TAB_STORAGE_KEY, tab)
  } catch {}
}

export const isWalletInAnyList = (
  row: Pick<UnifiedWalletRow, 'walletId' | 'address' | 'chain' | 'listIds' | 'isTracked'>,
  addressBookSet?: ReadonlySet<string>,
): boolean => {
  if (row.isTracked) return true
  if (addressBookSet && addressBookSet.has(row.address.trim().toLowerCase())) return true
  return getMemberListIdsForRow(row).length > 0
}

export const detectRunWalletOrigin = (
  row: Pick<UnifiedWalletRow, 'source' | 'runId'>,
): 'vanity' | 'wordlist' | null => {
  const src = (row.source ?? '').trim().toLowerCase()
  if (src === 'vanity') return 'vanity'
  if (src === 'wordlist') return 'wordlist'
  if (MANUAL_SOURCES.has(src)) return null
  if (RUN_SOURCES.has(src)) return src === 'wordlist' ? 'wordlist' : 'vanity'

  const runId = (row.runId ?? '').trim()
  if (runId.length > 0) {
    return runId.toLowerCase().startsWith('wl-run-') ? 'wordlist' : 'vanity'
  }
  return null
}

export const classifyWalletOwnership = (
  row: Pick<UnifiedWalletRow, 'walletId' | 'address' | 'chain' | 'listIds' | 'isTracked' | 'source' | 'runId'>,
  addressBookSet?: ReadonlySet<string>,
): 'mine' | 'run-results' => {
  if (isWalletInAnyList(row, addressBookSet)) return 'mine'
  if (detectRunWalletOrigin(row) !== null) return 'run-results'
  return 'mine'
}

export interface WalletOwnershipCounts {
  mine: number
  runResults: number
  all: number
}

export const computeOwnershipTabCounts = (
  rows: readonly UnifiedWalletRow[],
  addressBookSet?: ReadonlySet<string>,
): WalletOwnershipCounts => {
  let mine = 0
  let runResults = 0
  for (const row of rows) {
    if (classifyWalletOwnership(row, addressBookSet) === 'run-results') runResults += 1
    else mine += 1
  }
  return { mine, runResults, all: rows.length }
}

export const filterRowsByOwnershipTab = (
  rows: readonly UnifiedWalletRow[],
  tab: WalletOwnershipTab,
  addressBookSet?: ReadonlySet<string>,
): UnifiedWalletRow[] => {
  if (tab === 'all') return [...rows]
  return rows.filter((row) => classifyWalletOwnership(row, addressBookSet) === tab)
}

export interface RunResultGroupOption {
  runId: string
  source: 'vanity' | 'wordlist'
  count: number
}

export const collectRunResultGroups = (
  rows: readonly UnifiedWalletRow[],
  addressBookSet?: ReadonlySet<string>,
): RunResultGroupOption[] => {
  const byRunId = new Map<string, { source: 'vanity' | 'wordlist'; count: number }>()
  for (const row of rows) {
    if (classifyWalletOwnership(row, addressBookSet) !== 'run-results') continue
    const origin = detectRunWalletOrigin(row) ?? 'vanity'
    const runId = (row.runId ?? '').trim() || (origin === 'wordlist' ? 'wordlist-untagged' : 'vanity-untagged')
    const cur = byRunId.get(runId)
    if (cur) cur.count += 1
    else byRunId.set(runId, { source: origin, count: 1 })
  }
  return Array.from(byRunId.entries())
    .map(([runId, info]) => ({ runId, source: info.source, count: info.count }))
    .sort((a, b) => b.count - a.count || a.runId.localeCompare(b.runId))
}
