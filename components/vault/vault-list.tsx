// components/vault/vault-list.tsx — My Wallets tab: balances table, Lists selector, managed 50-batch Check queue with pause/resume/cancel, chunked resumable delete, and detail drawer
'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { SortableColumnHeader, type SortableColumnDef } from '@/components/ui/sortable-table'
import { LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import { AddWatchAddressDialog } from '@/components/vault/add-watch-address-dialog'
import { BulkDeleteDialog, BulkDeleteUndoToast } from '@/components/vault/bulk-delete-dialog'
import { CheckAllChainsPopover } from '@/components/vault/check-all-chains-popover'
import { CopyAddressBackupModal } from '@/components/vault/copy-address-backup-modal'
import { ImportPrivateKeyDialog, type ImportKeyDialogMode } from '@/components/vault/import-private-key-dialog'
import { SheetMigrationDialog } from '@/components/vault/sheet-migration-dialog'
import { SheetWalletsBar } from '@/components/vault/sheet-wallets-bar'
import { UploadSecretsDialog } from '@/components/vault/upload-secrets-dialog'
import { VaultListSelectionBar } from '@/components/vault/vault-list-selection-bar'
import { type ChainFilterOption, VaultListPagination, VaultListToolbar } from '@/components/vault/vault-list-toolbar'
import { type BalanceFilterStatus, type BalanceSortField, buildUnifiedRows, fetchAddressBalanceQueued, filterAndSortWalletRows, hasPositiveBalance, persistedSnapshotToRowBalance, resolveWalletSortState, type RowBalanceState, type SecretStateFilter, type UnifiedWalletRow, walletSortStateToParam, type WalletSortColumn, type WalletTypeFilter } from '@/components/vault/wallet-balance-types'
import { WalletDetailDrawer } from '@/components/vault/wallet-detail-drawer'
import { WalletTableRow } from '@/components/vault/wallet-table-row'
import { WalletsOwnershipTabsBar } from '@/components/vault/wallets-ownership-tabs-bar'
import { WATCHLIST_BATCH_SIZE, type WatchlistRefreshSummary } from '@/components/vault/watchlist-refresh-bar'
import { getInMemorySheetWallets } from '@/lib/sheets/wallets-sync'
import { useRunResultsSheetLoader } from '@/hooks/use-run-results-sheet-loader'
import { subscribeBalanceThresholds } from '@/lib/sheets/balance-state'
import { deriveAndSaveNextWalletRow, mapSheetDtosToWallets, mergeEffectiveWalletsForList } from '@/lib/sheets/vault-sheet-helpers'
import { isWalletMarkedDeleted } from '@/lib/sheets/wallet-origin'
import { fetchBatchSecretsPaged, subscribeBatchSecrets } from '@/lib/secret-batch-client'
import { readStorageBackendMode, subscribeStorageBackendMode, type StorageBackendId } from '@/lib/storage-backend'
import { DEFAULT_BATCH_PAUSE_SEC, executeManagedPagedCheck } from '@/lib/addresses/paged-check-runner'
import { readAddressBookEntries } from '@/lib/address-book'
import { classifyBatch, subscribeAddressTypes } from '@/lib/address-type'
import { downloadVaultBackupFile } from '@/lib/backup'
import { type BulkDeleteProgress, executeChunkedBulkDelete } from '@/lib/bulk-delete-client'
import { needsDeleteConfirmation } from '@/lib/delete-confirmation'
import { getAllRegistryChains, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { ADDRESS_BOOK_LIST_ID, getNamedLists, hydrateNamedListsFromServer, rowBelongsToNamedList, subscribeNamedLists, WATCHLIST_LIST_ID } from '@/lib/named-lists'
import { getCachedWalletBalance, getHourlyChecksRemaining, getWatchlistCooldownRemainingSec, isAddressCheckInFlight, markWatchlistRefreshStarted } from '@/lib/rpc'
import { getCachedSecretsStatusMap, isWalletSecretInDatabase, refreshSecretsStatusCache, subscribeSecretsStatus } from '@/lib/secret-status-client'
import { parseUrlStateForPage, type ParsedUrlStateResult, useUrlState, type WalletsTabId, type WalletsUrlState } from '@/lib/url-state'
import { collectRunResultGroups, computeOwnershipTabCounts, filterRowsByOwnershipTab, readPersistedOwnershipTab, type WalletOwnershipTab, writePersistedOwnershipTab } from '@/lib/wallet-ownership-tabs'
import { applyExtraWalletTableFilters, DEFAULT_WALLET_TABLE_EXTRA_FILTERS, runBulkWalletListAssignment, type WalletTableExtraFiltersState } from '@/lib/wallet-table-filters'
import { getSharedWatchlistTrackedCount } from '@/lib/watchlist-bulk'
import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { RemoteAddressDto, SoftDeletedWalletBatch, Wallet } from '@/types/wallet'

const PAGE_SIZE = 50, OVERSCAN_ROWS = 25, MAX_REFRESH_BATCH = WATCHLIST_BATCH_SIZE, UNDO_SECONDS = 10

export interface VaultListProps {
  activeTab?: WalletsTabId; externalBatchFilter?: string | null
  onNavigateToCreateImport?: (mode: 'generate' | 'import') => void
  onToast?: (kind: 'saved' | 'deleted' | 'checked', message: string) => void
}

export const VaultList = ({ activeTab = 'my-wallets', externalBatchFilter, onNavigateToCreateImport, onToast }: VaultListProps = {}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)
  const encryptedSecrets = useWalletStore((s) => s.encryptedSecrets), vaultVerifier = useWalletStore((s) => s.vaultVerifier)
  const addWallet = useWalletStore((s) => s.addWallet), updateWalletLabel = useWalletStore((s) => s.updateWalletLabel)
  const updateAddressBalance = useWalletStore((s) => s.updateAddressBalance), softDeleteBulk = useWalletStore((s) => s.softDeleteBulk)
  const restoreSoftDeletedBulk = useWalletStore((s) => s.restoreSoftDeletedBulk), toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)
  const markBackupExported = useWalletStore((s) => s.markBackupExported), setWalletVerifiedRestore = useWalletStore((s) => s.setWalletVerifiedRestore), revealSecret = useWalletStore((s) => s.revealSecret)

  const [initUrl] = useState(() => parseUrlStateForPage('wallets', '').state)
  const [ownershipTab, setOwnershipTab] = useState<WalletOwnershipTab>(() => (initUrl.runId ? 'run-results' : 'mine'))
  const [viewMode, setViewMode] = useState<'all' | 'watchlist'>(() => (initUrl.filter === 'tracked' ? 'watchlist' : 'all')), [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [activeListId, setActiveListId] = useState<string>(() => (initUrl.filter === 'tracked' ? WATCHLIST_LIST_ID : 'all'))
  const [listsTick, setListsTick] = useState<number>(0), [secretStatusTick, setSecretStatusTick] = useState<number>(0)
  const [searchQuery, setSearchQuery] = useState<string>(() => initUrl.q), [chainFilter, setChainFilter] = useState<string>(() => initUrl.chain)
  const [typeFilter, setTypeFilter] = useState<WalletTypeFilter>(() => initUrl.type), [secretStateFilter, setSecretStateFilter] = useState<SecretStateFilter>('all')
  const [extraFilters, setExtraFilters] = useState<WalletTableExtraFiltersState>(DEFAULT_WALLET_TABLE_EXTRA_FILTERS)
  const [batchFilter, setBatchFilter] = useState<string>(() => externalBatchFilter || initUrl.batch), [runIdFilter, setRunIdFilter] = useState<string>(() => initUrl.runId || ''), [statusFilter, setStatusFilter] = useState<BalanceFilterStatus>(() => initUrl.filter)
  const [sortBy, setSortBy] = useState<BalanceSortField>(() => initUrl.sort), [page, setPage] = useState<number>(() => initUrl.page), [typeTick, setTypeTick] = useState<number>(0)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [copyNoticeRowKey, setCopyNoticeRowKey] = useState<string | null>(null), [checkAllChainsRow, setCheckAllChainsRow] = useState<UnifiedWalletRow | null>(null), [detailRow, setDetailRow] = useState<UnifiedWalletRow | null>(null)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [hourlyQuotaLeft, setHourlyQuotaLeft] = useState<number>(500)
  const [isRefreshingBatch, setIsRefreshingBatch] = useState<boolean>(false), [isRefreshingWatchlist, setIsRefreshingWatchlist] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
  const [isCheckPaused, setIsCheckPaused] = useState<boolean>(false), [pauseBetweenBatchesSec, setPauseBetweenBatchesSec] = useState<number>(DEFAULT_BATCH_PAUSE_SEC), [customRpcUrl, setCustomRpcUrl] = useState<string>('')
  const [watchlistSummary, setWatchlistSummary] = useState<WatchlistRefreshSummary | null>(null), [cooldownSec, setCooldownSec] = useState<number>(0)
  const [addDialogOpen, setAddDialogOpen] = useState<boolean>(false), [addDialogTab, setAddDialogTab] = useState<'single' | 'bulk'>('single'), [importKeyOpen, setImportKeyOpen] = useState<boolean>(false), [uploadSecretsOpen, setUploadSecretsOpen] = useState<boolean>(false)
  const [importKeyMode, setImportKeyMode] = useState<ImportKeyDialogMode>('evm'), [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false)
  const [deleteProgress, setDeleteProgress] = useState<BulkDeleteProgress | null>(null), [isDeletingChunks, setIsDeletingChunks] = useState<boolean>(false)
  const [undoState, setUndoState] = useState<{ snapshot: SoftDeletedWalletBatch; count: number; secondsLeft: number } | null>(null)
  const [storageMode, setStorageMode] = useState<StorageBackendId>('mongodb'), [sheetWallets, setSheetWallets] = useState<RemoteAddressDto[]>(() => getInMemorySheetWallets()), [migrateModalOpen, setMigrateModalOpen] = useState<boolean>(false)
  const cancelWatchlistRef = useRef<boolean>(false), pausedCheckRef = useRef<boolean>(false)
  const { sheetDates, selectedSheetDate, isLoadingSheet, selectSheetDate } = useRunResultsSheetLoader({ ownershipTab, setSheetWallets })
  useEffect(() => { const u1 = subscribeAddressTypes(() => setTypeTick((t) => t + 1)), u2 = subscribeBalanceThresholds(() => setTypeTick((t) => t + 1)); return () => { u1(); u2() } }, [])
  useEffect(() => { if (!initUrl.runId) setOwnershipTab(readPersistedOwnershipTab()); void hydrateNamedListsFromServer(); const u1 = subscribeNamedLists(() => setListsTick((t) => t + 1)), u2 = subscribeBatchSecrets(() => setSecretStatusTick((t) => t + 1)); return () => { u1(); u2() } }, [initUrl.runId])
  useEffect(() => { setStorageMode(readStorageBackendMode('wallets')); setHourlyQuotaLeft(getHourlyChecksRemaining()); setCooldownSec(getWatchlistCooldownRemainingSec()); return subscribeStorageBackendMode(() => setStorageMode(readStorageBackendMode('wallets'))) }, [])
  useEffect(() => { void refreshSecretsStatusCache(); return subscribeSecretsStatus(() => setSecretStatusTick((t) => t + 1)) }, [])
  useEffect(() => { if (externalBatchFilter) { setBatchFilter(externalBatchFilter); setPage(1) } }, [externalBatchFilter])

  const handleInitialUrlLoad = useCallback((parsed: ParsedUrlStateResult<'wallets'>) => {
    const s = parsed.state
    setSearchQuery(s.q); setBatchFilter(s.batch); setRunIdFilter(s.runId || ''); if (s.runId) setOwnershipTab('run-results'); setTypeFilter(s.type); setChainFilter(s.chain)
    setStatusFilter(s.filter); setViewMode(s.filter === 'tracked' ? 'watchlist' : 'all'); setActiveListId(s.filter === 'tracked' ? WATCHLIST_LIST_ID : 'all'); setSortBy(s.sort); setPage(s.page)
  }, [])

  const currentUrlState = useMemo<Partial<WalletsUrlState>>(() => ({
    tab: activeTab, q: searchQuery, batch: batchFilter, runId: runIdFilter, type: typeFilter, chain: chainFilter,
    filter: viewMode === 'watchlist' && statusFilter === 'all' ? 'tracked' : statusFilter, sort: sortBy, page,
  }), [activeTab, searchQuery, batchFilter, runIdFilter, typeFilter, chainFilter, viewMode, statusFilter, sortBy, page])

  const urlState = useUrlState('wallets', currentUrlState, handleInitialUrlLoad)

  useEffect(() => {
    if (cooldownSec <= 0) return
    const timer = setInterval(() => { const rem = getWatchlistCooldownRemainingSec(); setCooldownSec(rem); if (rem <= 0) clearInterval(timer) }, 1000)
    return () => clearInterval(timer)
  }, [cooldownSec])

  const hasUndo = Boolean(undoState)
  useEffect(() => {
    if (!hasUndo) return
    const startedAt = Date.now(), timer = setInterval(() => {
      const rem = UNDO_SECONDS - Math.floor((Date.now() - startedAt) / 1000)
      if (rem <= 0) { setUndoState(null); clearInterval(timer) } else setUndoState((prev) => (prev ? { ...prev, secondsLeft: rem } : null))
    }, 250)
    return () => clearInterval(timer)
  }, [hasUndo])

  const evmChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const chainOptions: ChainFilterOption[] = useMemo(() => getAllRegistryChains(customChains).map((c) => ({ id: c.id, label: `${c.name} (${c.symbol})` })), [customChains])
  const secretsStatusMap = useMemo(() => { void secretStatusTick; return getCachedSecretsStatusMap() }, [secretStatusTick])
  const effectiveWallets = useMemo<Wallet[]>(() => (storageMode === 'sheet' ? mapSheetDtosToWallets(sheetWallets) : mergeEffectiveWalletsForList(storageMode, wallets, sheetWallets)), [storageMode, wallets, sheetWallets])
  const activeTracked = useMemo(() => trackedAddresses.filter((t) => !isWalletMarkedDeleted({ walletId: t.id, address: t.address })), [trackedAddresses, sheetWallets])
  const allRows = useMemo(() => { void secretStatusTick; return buildUnifiedRows(effectiveWallets, activeTracked) }, [effectiveWallets, activeTracked, secretStatusTick])
  const rowMap = useMemo(() => new Map(allRows.map((r) => [r.rowKey, r])), [allRows])
  const trackedRows = useMemo(() => allRows.filter((r) => r.isTracked), [allRows])
  const sharedTrackedCount = useMemo(() => getSharedWatchlistTrackedCount(activeTracked), [activeTracked])
  const addressBookSet = useMemo(() => { void listsTick; return new Set(readAddressBookEntries().map((e) => e.address.trim().toLowerCase())) }, [listsTick])
  const ownershipCounts = useMemo(() => { void listsTick; return computeOwnershipTabCounts(allRows, addressBookSet) }, [allRows, addressBookSet, listsTick])
  const runGroups = useMemo(() => { void listsTick; return collectRunResultGroups(allRows, addressBookSet) }, [allRows, addressBookSet, listsTick])
  const ownershipRows = useMemo(() => { void listsTick; return filterRowsByOwnershipTab(allRows, ownershipTab, addressBookSet) }, [allRows, ownershipTab, addressBookSet, listsTick])
  const listCounts = useMemo(() => {
    void listsTick; const counts: Record<string, number> = {}
    for (const l of getNamedLists()) counts[l.id] = allRows.filter((r) => rowBelongsToNamedList(r, l.id, addressBookSet)).length
    return counts
  }, [allRows, addressBookSet, listsTick])
  const batchTags = useMemo(() => Array.from(new Set(allRows.map((r) => r.batchTag))).sort(), [allRows])
  const copyNoticeRow = useMemo(() => (copyNoticeRowKey ? rowMap.get(copyNoticeRowKey) ?? null : null), [rowMap, copyNoticeRowKey])

  const resolvedBalances = useMemo(() => {
    void typeTick; const next: Record<string, RowBalanceState> = { ...balances }
    for (const r of allRows) {
      if (!next[r.rowKey]) {
        const cached = getCachedWalletBalance(r.chain, r.address)
        if (cached) next[r.rowKey] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: cached.entry.activityState }
        else if (r.persistedBalance) next[r.rowKey] = persistedSnapshotToRowBalance(r.persistedBalance, r.chain)
      }
      if (r.persistedBalances) for (const [cSlug, snap] of Object.entries(r.persistedBalances)) { const ck = `${cSlug}:${r.address.toLowerCase()}`; if (!next[ck]) next[ck] = persistedSnapshotToRowBalance(snap, cSlug) }
    }
    return next
  }, [allRows, balances, typeTick])

  const baseRows = useMemo(() => {
    void listsTick
    if (activeListId === 'all') return viewMode === 'watchlist' ? ownershipRows.filter((r) => r.isTracked) : ownershipRows
    return ownershipRows.filter((r) => rowBelongsToNamedList(r, activeListId, addressBookSet))
  }, [activeListId, viewMode, ownershipRows, addressBookSet, listsTick])

  const activeWalletSort = useMemo(() => resolveWalletSortState(sortBy), [sortBy])
  const walletColumns = useMemo<ReadonlyArray<SortableColumnDef<UnifiedWalletRow, WalletSortColumn>>>(() => [
    { key: 'createdAt', kind: 'date', defaultDirection: 'desc', getValue: (r) => r.createdAt }, { key: 'label', kind: 'string', defaultDirection: 'asc', getValue: (r) => r.label },
    { key: 'chain', kind: 'string', defaultDirection: 'asc', getValue: (r) => r.chain }, { key: 'batch', kind: 'string', defaultDirection: 'asc', getValue: (r) => r.batchTag },
    { key: 'address', kind: 'address', defaultDirection: 'asc', getValue: (r) => r.address }, { key: 'balance', kind: 'number', defaultDirection: 'desc', getValue: (r) => resolvedBalances[r.rowKey]?.eth ?? '0' },
    { key: 'secret', kind: 'string', defaultDirection: 'asc', getValue: (r) => r.secretState },
  ], [resolvedBalances])
  const handleToggleColumnSort = useCallback((col: WalletSortColumn): void => {
    const colDef = walletColumns.find((c) => c.key === col), defaultDir: 'asc' | 'desc' = colDef?.defaultDirection ?? 'desc'
    const nextDir: 'asc' | 'desc' = activeWalletSort.direction === 'asc' ? 'desc' : 'asc'
    setSortBy(walletSortStateToParam(activeWalletSort.column === col ? { column: col, direction: nextDir } : { column: col, direction: defaultDir })); setPage(1)
  }, [activeWalletSort, walletColumns])

  const filteredAndSortedRows = useMemo(() => {
    void typeTick
    const extraFiltered = applyExtraWalletTableFilters(baseRows, extraFilters, secretsStatusMap)
    return filterAndSortWalletRows({ rows: extraFiltered, searchQuery, chainFilter, typeFilter, secretStateFilter, batchFilter, runIdFilter, statusFilter, sortBy, resolvedBalances, customChains })
  }, [baseRows, extraFilters, secretsStatusMap, searchQuery, chainFilter, typeFilter, secretStateFilter, batchFilter, runIdFilter, statusFilter, sortBy, resolvedBalances, customChains, typeTick])

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / PAGE_SIZE)), safePage = Math.min(page, totalPages), pageStartIdx = (safePage - 1) * PAGE_SIZE
  const pageRows = useMemo(() => filteredAndSortedRows.slice(pageStartIdx, pageStartIdx + PAGE_SIZE), [filteredAndSortedRows, pageStartIdx])
  const overscanTargets = useMemo(() => {
    const start = Math.max(0, pageStartIdx - OVERSCAN_ROWS), end = Math.min(filteredAndSortedRows.length, pageStartIdx + PAGE_SIZE + OVERSCAN_ROWS)
    return filteredAndSortedRows.slice(start, end).filter((r) => Boolean(r.walletId) && r.walletType !== 'watch').map((r) => ({ walletId: r.walletId ?? '', address: r.address, storageOrigin: r.storageOrigin }))
  }, [filteredAndSortedRows, pageStartIdx])
  useEffect(() => { if (overscanTargets.length > 0) void fetchBatchSecretsPaged({ targets: overscanTargets, activeMode: ownershipTab === 'run-results' ? storageMode : 'mongodb', allowSheetFallback: ownershipTab === 'run-results', skipInFlight: true }) }, [overscanTargets, storageMode, ownershipTab])
  const allCurrentPageSelected = pageRows.length > 0 && pageRows.every((r) => selectedKeys.has(r.rowKey))
  const allMatchingSelected = filteredAndSortedRows.length > 0 && filteredAndSortedRows.every((r) => selectedKeys.has(r.rowKey))

  const deleteSummary = useMemo(() => {
    let totalCount = 0, seedCount = 0, keyCount = 0, fundedCount = 0
    for (const rk of selectedKeys) {
      const r = rowMap.get(rk); if (!r) continue; totalCount += 1
      if (r.hasSecret && r.walletType === 'seed') seedCount += 1; else if (r.hasSecret && r.walletType === 'key') keyCount += 1
      if (hasPositiveBalance(resolvedBalances[r.rowKey])) fundedCount += 1
    }
    return { totalCount, seedCount, keyCount, fundedCount }
  }, [selectedKeys, rowMap, resolvedBalances])

  const runChunkedDelete = useCallback(async (keysToDelete: ReadonlySet<string> | readonly string[], isResume: boolean = false): Promise<void> => {
    if (isDeletingChunks) return
    setIsDeletingChunks(true)
    try {
      const res = await executeChunkedBulkDelete({
        selectedRowKeys: keysToDelete, onProgress: setDeleteProgress,
        getCurrentRowMap: () => {
          const st = useWalletStore.getState(), curSheet = getInMemorySheetWallets(), eff = storageMode === 'sheet' ? mapSheetDtosToWallets(curSheet) : mergeEffectiveWalletsForList(storageMode, st.wallets, curSheet)
          const m = new Map(rowMap); for (const r of buildUnifiedRows(eff, st.trackedAddresses.filter((t) => !isWalletMarkedDeleted({ walletId: t.id, address: t.address })))) m.set(r.rowKey, r)
          return m
        },
        commitLocalChunk: (wIds, tIds, addrs) => {
          const addrSet = new Set(addrs.map((a) => a.trim().toLowerCase())), st = useWalletStore.getState()
          const mW = st.wallets.filter((w) => addrSet.has(w.address.trim().toLowerCase())).map((w) => w.id), mT = st.trackedAddresses.filter((t) => addrSet.has(t.address.trim().toLowerCase())).map((t) => t.id)
          const snap = softDeleteBulk(Array.from(new Set([...wIds, ...mW])), Array.from(new Set([...tIds, ...mT])), { skipRemote: true }); setSheetWallets(getInMemorySheetWallets()); return snap
        },
        alreadyDeletedCount: isResume ? deleteProgress?.deleted ?? 0 : 0,
        initialTotalCount: isResume ? deleteProgress?.total ?? Array.from(keysToDelete).length : Array.from(keysToDelete).length,
        initialSnapshot: isResume && undoState ? undoState.snapshot : undefined,
      })
      const keyArray = Array.from(keysToDelete), deletedSet = new Set(keyArray.filter((k) => !res.remainingRowKeys.includes(k)))
      setSheetWallets(getInMemorySheetWallets()); setSelectedKeys((prev) => new Set(Array.from(prev).filter((k) => !deletedSet.has(k))))
      if (res.deletedCount > 0) setUndoState({ snapshot: res.deletedSnapshot, count: res.deletedCount, secondsLeft: UNDO_SECONDS })
      if (res.completed) { setDeleteDialogOpen(false); setDeleteProgress(null); onToast?.('deleted', `Deleted ${res.deletedCount.toLocaleString()} wallet(s)`) }
      else { setDeleteDialogOpen(true) }
    } finally { setIsDeletingChunks(false) }
  }, [isDeletingChunks, storageMode, rowMap, softDeleteBulk, deleteProgress, undoState, onToast])
  const handleTriggerDeleteKeys = useCallback((keys: ReadonlySet<string> | readonly string[]): void => {
    const keyList = Array.from(new Set(keys)); if (keyList.length === 0) return
    setDeleteProgress(null); if (needsDeleteConfirmation(keyList.length)) setDeleteDialogOpen(true); else void runChunkedDelete(keyList, false)
  }, [runChunkedDelete])

  const handleDeriveNextAddress = useCallback(async (row: UnifiedWalletRow): Promise<void> => {
    const res = await deriveAndSaveNextWalletRow({ row, storageMode, wallets: effectiveWallets, localRevealFn: revealSecret, addWallet })
    onToast?.(res.ok ? 'saved' : 'deleted', res.message)
  }, [storageMode, effectiveWallets, revealSecret, addWallet, onToast])

  const checkSingleRow = useCallback(async (row: UnifiedWalletRow, bypassCache: boolean = false, targetChain?: string): Promise<RowBalanceState> => {
    const checkChain = normalizeChainSlug(targetChain ?? row.chain, row.chainFamily, row.address), stateKey = `${checkChain}:${row.address.toLowerCase()}`, rowIncludeTokens = row.chainFamily === 'evm' && includeTokens
    const trimmedCustomRpc = customRpcUrl.trim() || undefined, effectiveRpcUrls = trimmedCustomRpc ? { ...rpcUrls, [checkChain]: trimmedCustomRpc } : rpcUrls
    if (isAddressCheckInFlight(checkChain, row.address)) return fetchAddressBalanceQueued({ address: row.address, chain: checkChain, customChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, prevBalance: resolvedBalances[stateKey], bypassCache, includeTokens: rowIncludeTokens })
    setBalances((prev) => ({ ...prev, [stateKey]: { eth: prev[stateKey]?.eth ?? null, usdt: prev[stateKey]?.usdt ?? null, usdc: prev[stateKey]?.usdc ?? null, status: prev[stateKey]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking via hardened queue...', updatedAt: prev[stateKey]?.updatedAt ?? null, isStale: Boolean(prev[stateKey]?.eth), endpointUsed: prev[stateKey]?.endpointUsed ?? null, blockNumber: prev[stateKey]?.blockNumber ?? null } }))
    const rawState = await fetchAddressBalanceQueued({ address: row.address, chain: checkChain, customChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, prevBalance: resolvedBalances[stateKey], bypassCache, includeTokens: rowIncludeTokens })
    let syncFailed = false
    if (rawState.snapshot) {
      const synced = await updateAddressBalance({ id: row.walletId ?? row.trackedId, chain: checkChain, address: row.address, label: row.label, storageOrigin: row.storageOrigin, balance: rawState.snapshot })
      if (!synced) syncFailed = true
      else if (synced.storageOrigin === 'sheet') setSheetWallets(getInMemorySheetWallets())
    }
    const nextState: RowBalanceState = syncFailed ? { ...rawState, syncFailed: true } : rawState
    setBalances((prev) => ({ ...prev, [stateKey]: nextState, ...(checkChain === row.chain ? { [row.rowKey]: nextState } : {}) })); setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: trimmedCustomRpc }))
    return nextState
  }, [customChains, tokens, rpcUrls, customRpcUrl, resolvedBalances, updateAddressBalance, includeTokens])

  const handleCheckPageTypes = async (): Promise<void> => {
    if (isCheckingTypes || pageRows.length === 0) return
    setIsCheckingTypes(true)
    try {
      const byChain = new Map<string, string[]>()
      for (const r of pageRows.slice(0, 50)) { const c = chainFilter !== 'all' ? chainFilter : r.chain; byChain.set(c, [...(byChain.get(c) ?? []), r.address]) }
      for (const [c, addrs] of byChain.entries()) await classifyBatch(addrs, c, { max: 50, userRpcMap: rpcUrls })
      onToast?.('checked', `Classified address types for ${Math.min(pageRows.length, 50)} row(s)`)
    } finally { setIsCheckingTypes(false) }
  }

  const runManagedRowList = async (targetRows: readonly UnifiedWalletRow[], isWatchlistRun: boolean): Promise<void> => {
    if (isRefreshingBatch || isRefreshingWatchlist || targetRows.length === 0) return
    cancelWatchlistRef.current = false; pausedCheckRef.current = false; setIsCheckPaused(false)
    markWatchlistRefreshStarted(); setCooldownSec(getWatchlistCooldownRemainingSec())
    if (isWatchlistRun) setIsRefreshingWatchlist(true); else setIsRefreshingBatch(true)
    try {
      const finalProg = await executeManagedPagedCheck({
        rows: targetRows, batchSize: MAX_REFRESH_BATCH, pauseBetweenBatchesSec, customRpcUrl: customRpcUrl.trim() || undefined,
        targetChainOverride: chainFilter !== 'all' ? chainFilter : undefined,
        shouldCancel: () => cancelWatchlistRef.current, isPaused: () => pausedCheckRef.current, checkSingleRow,
        onProgress: (prog) => { setWatchlistSummary(prog); setHourlyQuotaLeft(prog.hourlyQuotaLeft) },
      })
      if (!cancelWatchlistRef.current) onToast?.('checked', `Checked ${finalProg.completed}/${finalProg.total} wallet(s)`)
    } finally { setIsRefreshingBatch(false); setIsRefreshingWatchlist(false); setIsCheckPaused(false) }
  }

  const handlePauseManagedCheck = useCallback((): void => { pausedCheckRef.current = true; setIsCheckPaused(true); setWatchlistSummary((prev) => (prev ? { ...prev, isPaused: true } : null)) }, [])
  const handleResumeManagedCheck = useCallback((): void => { pausedCheckRef.current = false; setIsCheckPaused(false); setWatchlistSummary((prev) => (prev ? { ...prev, isPaused: false } : null)) }, [])
  const handleCancelManagedCheck = useCallback((): void => {
    cancelWatchlistRef.current = true; pausedCheckRef.current = false; setIsCheckPaused(false); setIsRefreshingWatchlist(false); setIsRefreshingBatch(false)
    setWatchlistSummary((prev) => (prev ? { ...prev, cancelled: true, waitingCooldownSec: 0, isPaused: false } : null))
  }, [])

  const handleBulkListAction = useCallback(async (mode: 'add' | 'move', listId: string): Promise<void> => {
    const res = await runBulkWalletListAssignment({ mode, listId, allRows, selectedKeys, toggleTrackedAddress })
    if (!res) return
    setListsTick((t) => t + 1); onToast?.('saved', res.message)
  }, [allRows, selectedKeys, toggleTrackedAddress, onToast])

  const handleSelectListFilter = useCallback((id: string): void => {
    setActiveListId(id); setViewMode(id === WATCHLIST_LIST_ID ? 'watchlist' : 'all')
    if (id === WATCHLIST_LIST_ID) setStatusFilter('tracked'); else if (statusFilter === 'tracked') setStatusFilter('all')
    setPage(1)
  }, [statusFilter])

  const handleStatusFilterChange = useCallback((next: BalanceFilterStatus): void => {
    setStatusFilter(next)
    if (next === 'tracked') { setViewMode('watchlist'); setActiveListId(WATCHLIST_LIST_ID) }
    else if (viewMode === 'watchlist') { setViewMode('all'); setActiveListId('all') }
    setPage(1)
  }, [viewMode])

  return (
    <section className="w-full max-w-full border border-slate-800 bg-slate-900/50 rounded-lg">
      {urlState.loadedFromLink && <div className="p-3 border-b border-slate-800"><LoadedFromLinkBanner visible={urlState.loadedFromLink} appliedParts={urlState.appliedParts} ignoredParts={urlState.ignoredParts} onDismiss={urlState.dismissBanner} /></div>}
      <WalletsOwnershipTabsBar activeOwnershipTab={ownershipTab} counts={ownershipCounts} runGroups={runGroups} runIdFilter={runIdFilter} selectedCount={selectedKeys.size} sheetDates={sheetDates} selectedSheetDate={selectedSheetDate} isLoadingSheet={isLoadingSheet} onSelectSheetDate={selectSheetDate} onSelectOwnershipTab={(t) => { setOwnershipTab(t); writePersistedOwnershipTab(t); setPage(1) }} onChangeRunIdFilter={(r) => { setRunIdFilter(r); setPage(1) }} onAddSelectedToList={(listId) => void handleBulkListAction('add', listId)} />
      {runIdFilter && <div className="px-4 py-2 border-b border-sky-500/40 bg-sky-950/30 flex items-center justify-between text-xs font-mono text-sky-200"><span>Filtered by Run ID: <strong>{runIdFilter}</strong> ({filteredAndSortedRows.length} saved wallet{filteredAndSortedRows.length === 1 ? '' : 's'})</span><button type="button" onClick={() => setRunIdFilter('')} className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /><span>Clear Run Filter</span></button></div>}
      <VaultListToolbar
        visibleCount={filteredAndSortedRows.length} totalCount={baseRows.length} selectedCount={selectedKeys.size} includeTokens={includeTokens} onToggleIncludeTokens={setIncludeTokens}
        searchQuery={searchQuery} onSearchChange={(q) => { setSearchQuery(q); setPage(1) }} activeListId={activeListId} onSelectList={handleSelectListFilter}
        totalWalletsCount={allRows.length} watchlistCount={sharedTrackedCount} addressBookCount={listCounts[ADDRESS_BOOK_LIST_ID] ?? 0} listCounts={listCounts}
        onWalletsLoaded={() => setSheetWallets(getInMemorySheetWallets())} onOpenMigrate={() => setMigrateModalOpen(true)}
        chainFilter={chainFilter} chainOptions={chainOptions} onChainFilterChange={(c) => { setChainFilter(c); setPage(1) }}
        typeFilter={typeFilter} onTypeFilterChange={(t) => { setTypeFilter(t); setPage(1) }} secretStateFilter={secretStateFilter} onSecretStateFilterChange={(s) => { setSecretStateFilter(s); setPage(1) }}
        batchFilter={batchFilter} batchTags={batchTags} onBatchFilterChange={(b) => { setBatchFilter(b); setPage(1) }} runIdFilter={runIdFilter} onRunIdFilterChange={(r) => { setRunIdFilter(r); setPage(1) }}
        statusFilter={statusFilter} onStatusFilterChange={handleStatusFilterChange}
        extraFilters={extraFilters} onExtraFiltersChange={(ef) => { setExtraFilters(ef); setPage(1) }} sortBy={sortBy} onSortChange={(s) => { setSortBy(s); setPage(1) }} shareUrl={urlState.shareUrl}
        isCheckingPageTypes={isCheckingTypes} onCheckPageTypes={() => void handleCheckPageTypes()}
        onSelectAllMatching={() => setSelectedKeys(new Set(filteredAndSortedRows.map((r) => r.rowKey)))}
        onSelectBatch={() => { const t = batchFilter !== 'all' ? batchFilter : batchTags[0]; if (!t) return; if (batchFilter === 'all') setBatchFilter(t); setSelectedKeys(new Set(baseRows.filter((r) => r.batchTag === t || r.batchId === t).map((r) => r.rowKey))) }}
        onCheckSelected={() => void runManagedRowList(filteredAndSortedRows.filter((r) => selectedKeys.has(r.rowKey)), false)}
        isCheckingSelected={isRefreshingBatch}
        onOpenDeleteSelected={() => handleTriggerDeleteKeys(selectedKeys)}
        onOpenAddAddress={() => { setAddDialogTab('single'); setAddDialogOpen(true) }} onOpenBulkImport={() => { setAddDialogTab('bulk'); setAddDialogOpen(true) }}
        onOpenImportKey={() => { setImportKeyMode('evm'); setImportKeyOpen(true) }} onOpenImportWif={() => { setImportKeyMode('wif'); setImportKeyOpen(true) }} onOpenUploadSecrets={() => setUploadSecretsOpen(true)}
        onOpenGenerateNew={() => onNavigateToCreateImport?.('generate')} onOpenImportSeed={() => onNavigateToCreateImport?.('import')}
      />
      <SheetWalletsBar
        targetChain={chainFilter} customRpcUrl={customRpcUrl} onCustomRpcUrlChange={(u) => { setCustomRpcUrl(u); setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: u.trim() || undefined })) }}
        pauseBetweenBatchesSec={pauseBetweenBatchesSec} onPauseBetweenBatchesChange={setPauseBetweenBatchesSec}
        hourlyQuotaLeft={hourlyQuotaLeft} onQuotaConfigChange={() => setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: customRpcUrl.trim() || undefined }))}
        cooldownSec={cooldownSec} trackedCount={sharedTrackedCount} selectedCount={selectedKeys.size}
        isLocalRunning={isRefreshingBatch || isRefreshingWatchlist} isLocalPaused={isCheckPaused} localSummary={watchlistSummary}
        onRunWatchlist={() => void runManagedRowList(trackedRows, true)}
        onRunAllVisible={() => void runManagedRowList(filteredAndSortedRows, false)}
        onRunSelected={() => void runManagedRowList(filteredAndSortedRows.filter((r) => selectedKeys.has(r.rowKey)), false)}
        onPauseLocal={handlePauseManagedCheck} onResumeLocal={handleResumeManagedCheck} onCancelLocal={handleCancelManagedCheck}
        rows={baseRows} resolvedBalances={resolvedBalances} customChains={customChains} statusFilter={statusFilter} onStatusFilterChange={handleStatusFilterChange}
        onSheetBalanceChecked={(item, chain, st) => { const withTs: RowBalanceState = { ...st, updatedAt: st.updatedAt ?? new Date().toISOString(), isStale: false }, ck = `${chain}:${item.address.toLowerCase()}`, fk = `${item.family}:${item.address.toLowerCase()}`, rk = `wallet:${item.walletId}`; setBalances((p) => ({ ...p, [ck]: withTs, [fk]: withTs, [rk]: withTs })) }}
        onSheetSyncFailures={(failedItems) => setBalances((p) => { const next = { ...p }; for (const it of failedItems) { const addr = (it.address ?? '').toLowerCase(), ch = it.chain ?? 'ethereum', ck = `${ch}:${addr}`; if (next[ck]) next[ck] = { ...next[ck], syncFailed: true }; for (const [k, v] of Object.entries(next)) { if (addr && k.endsWith(`:${addr}`)) next[k] = { ...v, syncFailed: true } } }; return next })}
        onSheetBalanceLoopCompleted={(prog) => { setSheetWallets(getInMemorySheetWallets()); onToast?.('checked', `Sheet check: ${prog.totalChecked} checked (${prog.funded} funded, ${prog.dust} dust)`) }}
      />
      {migrateModalOpen && <SheetMigrationDialog open={migrateModalOpen} wallets={wallets} onClose={() => setMigrateModalOpen(false)} onSuccess={() => setSheetWallets(getInMemorySheetWallets())} />}
      <AddWatchAddressDialog open={addDialogOpen} initialTab={addDialogTab} onClose={() => setAddDialogOpen(false)} onSavedToast={(msg) => onToast?.('saved', msg)} />
      <ImportPrivateKeyDialog open={importKeyOpen} initialMode={importKeyMode} onClose={() => setImportKeyOpen(false)} />
      <UploadSecretsDialog open={uploadSecretsOpen} onClose={() => setUploadSecretsOpen(false)} />
      <CopyAddressBackupModal row={copyNoticeRow} onClose={() => setCopyNoticeRowKey(null)} onExportBackup={(bId) => { downloadVaultBackupFile({ wallets, trackedAddresses, customChains, rpcUrls, tokens, encryptedVault: { vaultVerifier, encryptedSecrets } }, bId); markBackupExported(bId); onToast?.('saved', 'Exported encrypted vault backup') }} onToggleVerifiedRestore={setWalletVerifiedRestore} />
      {checkAllChainsRow && <CheckAllChainsPopover address={checkAllChainsRow.address} walletId={checkAllChainsRow.walletId ?? checkAllChainsRow.trackedId} label={checkAllChainsRow.label} storageOrigin={checkAllChainsRow.storageOrigin} onClose={() => setCheckAllChainsRow(null)} onCompleted={() => { setSheetWallets(getInMemorySheetWallets()); setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: customRpcUrl.trim() || undefined })); onToast?.('checked', `Checked all chains for ${checkAllChainsRow.label}`) }} />}
      <WalletDetailDrawer row={detailRow} balancesMap={resolvedBalances} onClose={() => setDetailRow(null)} onToggleTrack={(r) => { toggleTrackedAddress({ address: r.address, chain: r.chain, label: r.label, derivationPath: r.derivationPath, sourceWalletId: r.walletId ?? undefined, isInternalBatch: false, isVaultRecovery: r.isVaultRecovery }) }} />
      <BulkDeleteDialog open={deleteDialogOpen} totalCount={deleteSummary.totalCount} seedCount={deleteSummary.seedCount} keyCount={deleteSummary.keyCount} fundedCount={deleteSummary.fundedCount} progress={deleteProgress} isDeleting={isDeletingChunks} onCancel={() => { if (!isDeletingChunks) { setDeleteDialogOpen(false); setDeleteProgress(null) } }} onConfirm={() => void runChunkedDelete(selectedKeys, false)} onResume={() => { if (deleteProgress?.remainingRowKeys.length) void runChunkedDelete(deleteProgress.remainingRowKeys, true) }} />
      {undoState && <BulkDeleteUndoToast deletedCount={undoState.count} secondsLeft={undoState.secondsLeft} onUndo={() => { const snap = undoState.snapshot; setUndoState(null); void restoreSoftDeletedBulk(snap); onToast?.('saved', `Restored ${undoState.count} wallet(s)`) }} onDismiss={() => setUndoState(null)} />}
      <VaultListSelectionBar
        visibleCount={filteredAndSortedRows.length} selectedCount={selectedKeys.size} allMatchingSelected={allMatchingSelected}
        onSelectAllMatching={() => setSelectedKeys(new Set(filteredAndSortedRows.map((r) => r.rowKey)))} onClearSelection={() => setSelectedKeys(new Set())}
        isCheckingSelected={isRefreshingBatch} checkSelectedProgress={watchlistSummary}
        onCheckSelected={() => void runManagedRowList(filteredAndSortedRows.filter((r) => selectedKeys.has(r.rowKey)), false)} onCancelCheckSelected={handleCancelManagedCheck}
        onAddSelectedToList={(listId) => void handleBulkListAction('add', listId)} onMoveSelectedToList={(listId) => void handleBulkListAction('move', listId)}
        onOpenDeleteSelected={() => handleTriggerDeleteKeys(selectedKeys)}
      />
      {pageRows.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-400">{viewMode === 'watchlist' ? 'No tracked wallets in Watchlist.' : 'No wallets or tracked addresses match your current filters.'}</div>
      ) : (
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[640px] md:min-w-0 table-auto text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-slate-950/70">
                <th className="py-2.5 px-2 sm:px-2.5 w-8 sm:w-9"><input type="checkbox" aria-label="Select all rows on current page" checked={allCurrentPageSelected} onChange={() => setSelectedKeys((prev) => { const n = new Set(prev); for (const r of pageRows) { if (allCurrentPageSelected) n.delete(r.rowKey); else n.add(r.rowKey) }; return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></th>
                <SortableColumnHeader column="label" label="Label" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} className="py-2.5 px-2 sm:px-2.5" />
                <SortableColumnHeader column="chain" label="Chain / Type" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} className="py-2.5 px-2" />
                <SortableColumnHeader column="batch" label="Batch" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} className="hidden xl:table-cell py-2.5 px-2.5" />
                <SortableColumnHeader column="address" label="Address" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} className="hidden md:table-cell py-2.5 px-2.5" />
                <SortableColumnHeader column="balance" label="Balance" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} className="py-2.5 px-2 sm:px-2.5" />
                <SortableColumnHeader column="secret" label="Secret" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} className="py-2.5 px-2" />
                <SortableColumnHeader column="createdAt" label="Created" activeSort={activeWalletSort} onToggleSort={handleToggleColumnSort} align="right" className="py-2.5 px-2 sm:px-2.5 whitespace-nowrap" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {pageRows.map((row) => (
                <WalletTableRow
                  key={row.rowKey} row={row} balance={resolvedBalances[row.rowKey]} chainBalancesMap={resolvedBalances} evmChains={evmChains} selected={selectedKeys.has(row.rowKey)}
                  inDatabase={isWalletSecretInDatabase({ walletId: row.walletId, trackedId: row.trackedId, address: row.address }, secretsStatusMap)}
                  onToggleSelect={(rk) => setSelectedKeys((p) => { const n = new Set(p); if (n.has(rk)) n.delete(rk); else n.add(rk); return n })} onDeriveNextAddress={handleDeriveNextAddress} onSaveLabel={async (id, lbl) => { await updateWalletLabel(id, lbl); onToast?.('saved', `Updated label to "${lbl}"`) }}
                  onToggleTrack={(r) => { toggleTrackedAddress({ address: r.address, chain: r.chain, label: row.label, derivationPath: r.derivationPath, sourceWalletId: row.walletId ?? undefined, isInternalBatch: false, isVaultRecovery: row.isVaultRecovery }) }}
                  onCheckRow={(r, targetChain) => void checkSingleRow(r, true, targetChain).then(() => onToast?.('checked', `Checked ${r.label} on ${(targetChain ?? r.chain).toUpperCase()}`))} onCheckAllChains={(r) => setCheckAllChainsRow(r)} onDeleteRow={(r) => handleTriggerDeleteKeys([r.rowKey])} onCopyAddressNotice={(r) => setCopyNoticeRowKey(r.rowKey)}
                  onOpenDetail={setDetailRow} onFilterByStatus={(st) => handleStatusFilterChange(statusFilter === st ? 'all' : st)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <VaultListPagination page={safePage} totalPages={totalPages} pageSize={PAGE_SIZE} onPrev={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />
    </section>
  )
}
