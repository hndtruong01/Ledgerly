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
import { type ChainFilterOption, VaultListPagination, VaultListToolbar } from '@/components/vault/vault-list-toolbar'
import { type BalanceFilterStatus, type BalanceSortField, buildUnifiedRows, fetchAddressBalanceQueued, filterAndSortWalletRows, hasPositiveBalance, persistedSnapshotToRowBalance, resolveWalletSortState, type RowBalanceState, type SecretStateFilter, type UnifiedWalletRow, walletSortStateToParam, type WalletSortColumn, type WalletTypeFilter } from '@/components/vault/wallet-balance-types'
import { WalletDetailDrawer } from '@/components/vault/wallet-detail-drawer'
import { WalletTableRow } from '@/components/vault/wallet-table-row'
import { WATCHLIST_BATCH_SIZE, WatchlistRefreshBar, type WatchlistRefreshSummary } from '@/components/vault/watchlist-refresh-bar'
import { getInMemorySheetWallets, loadWalletsFromSheet } from '@/lib/sheets/wallets-sync'
import { getStorageBackend, readStorageBackendMode, subscribeStorageBackendMode, type StorageBackendId } from '@/lib/storage-backend'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { DEFAULT_BATCH_PAUSE_SEC, executeManagedPagedCheck } from '@/lib/addresses/paged-check-runner'
import { readAddressBookEntries } from '@/lib/address-book'
import { classifyBatch, subscribeAddressTypes } from '@/lib/address-type'
import { downloadVaultBackupFile } from '@/lib/backup'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { BITCOIN_DEFAULT_PATHS, deriveBitcoinFromMnemonic } from '@/lib/btc'
import { type BulkDeleteProgress, executeChunkedBulkDelete } from '@/lib/bulk-delete-client'
import { deriveEd25519Account } from '@/lib/chains/ed25519-family'
import { getAllRegistryChains, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { deriveSolanaFromMnemonic } from '@/lib/chains/solana'
import { deriveTronFromMnemonic } from '@/lib/chains/tron'
import { deriveNextIndexedWallet } from '@/lib/derive'
import { ADDRESS_BOOK_LIST_ID, assignAddressesToNamedList, getNamedLists, rowBelongsToNamedList, subscribeNamedLists, WATCHLIST_LIST_ID } from '@/lib/named-lists'
import { getCachedWalletBalance, getHourlyChecksRemaining, getWatchlistCooldownRemainingSec, isAddressCheckInFlight, markWatchlistRefreshStarted } from '@/lib/rpc'
import { getCachedSecretsStatusMap, isWalletSecretInDatabase, refreshSecretsStatusCache, subscribeSecretsStatus } from '@/lib/secret-status-client'
import { parseUrlStateForPage, type ParsedUrlStateResult, useUrlState, type WalletsTabId, type WalletsUrlState } from '@/lib/url-state'
import { getSharedWatchlistTrackedCount } from '@/lib/watchlist-bulk'
import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { RemoteAddressDto, SoftDeletedWalletBatch, Wallet } from '@/types/wallet'

const PAGE_SIZE = 50, MAX_REFRESH_BATCH = WATCHLIST_BATCH_SIZE, UNDO_SECONDS = 10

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

  const [initUrl] = useState(() => parseUrlStateForPage('wallets', typeof window !== 'undefined' ? window.location.search : '').state)
  const [viewMode, setViewMode] = useState<'all' | 'watchlist'>(() => (initUrl.filter === 'tracked' ? 'watchlist' : 'all')), [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [activeListId, setActiveListId] = useState<string>(() => (initUrl.filter === 'tracked' ? WATCHLIST_LIST_ID : 'all'))
  const [listsTick, setListsTick] = useState<number>(0), [secretStatusTick, setSecretStatusTick] = useState<number>(0)
  const [searchQuery, setSearchQuery] = useState<string>(() => initUrl.q), [chainFilter, setChainFilter] = useState<string>(() => initUrl.chain)
  const [typeFilter, setTypeFilter] = useState<WalletTypeFilter>(() => initUrl.type), [secretStateFilter, setSecretStateFilter] = useState<SecretStateFilter>('all')
  const [batchFilter, setBatchFilter] = useState<string>(() => externalBatchFilter || initUrl.batch), [runIdFilter, setRunIdFilter] = useState<string>(() => initUrl.runId || ''), [statusFilter, setStatusFilter] = useState<BalanceFilterStatus>(() => initUrl.filter)
  const [sortBy, setSortBy] = useState<BalanceSortField>(() => initUrl.sort), [page, setPage] = useState<number>(() => initUrl.page), [typeTick, setTypeTick] = useState<number>(0)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set()), [activeReveal, setActiveReveal] = useState<{ rowKey: string; secret: string } | null>(null)
  const [copyNoticeRowKey, setCopyNoticeRowKey] = useState<string | null>(null), [checkAllChainsRow, setCheckAllChainsRow] = useState<UnifiedWalletRow | null>(null), [detailRow, setDetailRow] = useState<UnifiedWalletRow | null>(null)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [hourlyQuotaLeft, setHourlyQuotaLeft] = useState<number>(() => getHourlyChecksRemaining())
  const [isRefreshingBatch, setIsRefreshingBatch] = useState<boolean>(false), [isRefreshingWatchlist, setIsRefreshingWatchlist] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
  const [isCheckPaused, setIsCheckPaused] = useState<boolean>(false), [pauseBetweenBatchesSec, setPauseBetweenBatchesSec] = useState<number>(DEFAULT_BATCH_PAUSE_SEC), [customRpcUrl, setCustomRpcUrl] = useState<string>('')
  const [watchlistSummary, setWatchlistSummary] = useState<WatchlistRefreshSummary | null>(null), [cooldownSec, setCooldownSec] = useState<number>(() => getWatchlistCooldownRemainingSec()), [watchlistCursor, setWatchlistCursor] = useState<number>(0)
  const [addDialogOpen, setAddDialogOpen] = useState<boolean>(false), [addDialogTab, setAddDialogTab] = useState<'single' | 'bulk'>('single'), [importKeyOpen, setImportKeyOpen] = useState<boolean>(false), [uploadSecretsOpen, setUploadSecretsOpen] = useState<boolean>(false)
  const [importKeyMode, setImportKeyMode] = useState<ImportKeyDialogMode>('evm'), [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false)
  const [deleteProgress, setDeleteProgress] = useState<BulkDeleteProgress | null>(null), [isDeletingChunks, setIsDeletingChunks] = useState<boolean>(false)
  const [undoState, setUndoState] = useState<{ snapshot: SoftDeletedWalletBatch; count: number; secondsLeft: number } | null>(null)
  const [storageMode, setStorageMode] = useState<StorageBackendId>(() => readStorageBackendMode('wallets'))
  const [sheetWallets, setSheetWallets] = useState<RemoteAddressDto[]>(() => getInMemorySheetWallets())
  const [migrateModalOpen, setMigrateModalOpen] = useState<boolean>(false)
  const cancelWatchlistRef = useRef<boolean>(false), pausedCheckRef = useRef<boolean>(false)

  useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])
  useEffect(() => subscribeNamedLists(() => setListsTick((t) => t + 1)), [])
  useEffect(() => subscribeStorageBackendMode(() => setStorageMode(readStorageBackendMode('wallets'))), [])
  useEffect(() => { if (storageMode === 'sheet' && sheetWallets.length === 0) void loadWalletsFromSheet().then((res) => setSheetWallets(res.items)).catch(() => {}) }, [storageMode, sheetWallets.length])
  useEffect(() => { void refreshSecretsStatusCache(); return subscribeSecretsStatus(() => setSecretStatusTick((t) => t + 1)) }, [])
  useEffect(() => { if (externalBatchFilter) { setBatchFilter(externalBatchFilter); setPage(1) } }, [externalBatchFilter])

  const handleInitialUrlLoad = useCallback((parsed: ParsedUrlStateResult<'wallets'>) => {
    const s = parsed.state
    setSearchQuery(s.q); setBatchFilter(s.batch); setRunIdFilter(s.runId || ''); setTypeFilter(s.type); setChainFilter(s.chain)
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
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const rem = UNDO_SECONDS - Math.floor((Date.now() - startedAt) / 1000)
      if (rem <= 0) { setUndoState(null); clearInterval(timer) } else setUndoState((prev) => (prev ? { ...prev, secondsLeft: rem } : null))
    }, 250)
    return () => clearInterval(timer)
  }, [hasUndo])

  const evmChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const chainOptions: ChainFilterOption[] = useMemo(() => getAllRegistryChains(customChains).map((c) => ({ id: c.id, label: `${c.name} (${c.symbol})` })), [customChains])
  const secretsStatusMap = useMemo(() => { void secretStatusTick; return getCachedSecretsStatusMap() }, [secretStatusTick])
  const effectiveWallets = useMemo<Wallet[]>(() => {
    if (storageMode !== 'sheet') return wallets
    return sheetWallets.map((sw) => ({
      id: sw.id, label: sw.label, address: sw.address, chain: sw.chain, derivationPath: 'sheet',
      chainFamily: inferChainFamily({ chain: sw.chain }),
      type: sw.type === 'key' ? 'key' : 'seed', hasSecret: sw.type === 'seed' || sw.type === 'key',
      createdAt: sw.createdAt, updatedAt: sw.updatedAt,
    }))
  }, [storageMode, wallets, sheetWallets])
  const allRows = useMemo(() => { void secretStatusTick; return buildUnifiedRows(effectiveWallets, trackedAddresses) }, [effectiveWallets, trackedAddresses, secretStatusTick])
  const rowMap = useMemo(() => new Map(allRows.map((r) => [r.rowKey, r])), [allRows])
  const trackedRows = useMemo(() => allRows.filter((r) => r.isTracked), [allRows])
  const sharedTrackedCount = useMemo(() => getSharedWatchlistTrackedCount(trackedAddresses), [trackedAddresses])
  const addressBookSet = useMemo(() => { void listsTick; return new Set(readAddressBookEntries().map((e) => e.address.trim().toLowerCase())) }, [listsTick])
  const listCounts = useMemo(() => {
    void listsTick
    const counts: Record<string, number> = {}
    for (const l of getNamedLists()) {
      counts[l.id] = allRows.filter((r) => rowBelongsToNamedList(r, l.id, addressBookSet)).length
    }
    return counts
  }, [allRows, addressBookSet, listsTick])
  const batchTags = useMemo(() => Array.from(new Set(allRows.map((r) => r.batchTag))).sort(), [allRows])
  const activeBatchRows = useMemo(() => (batchFilter === 'all' ? [] : allRows.filter((r) => r.batchTag === batchFilter || r.batchId === batchFilter)), [allRows, batchFilter])
  const activeBatchTrackedCount = useMemo(() => activeBatchRows.filter((r) => r.isTracked).length, [activeBatchRows])
  const copyNoticeRow = useMemo(() => (copyNoticeRowKey ? rowMap.get(copyNoticeRowKey) ?? null : null), [rowMap, copyNoticeRowKey])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const r of allRows) {
      if (!next[r.rowKey]) {
        const cached = getCachedWalletBalance(r.chain, r.address)
        if (cached) next[r.rowKey] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: cached.entry.activityState }
        else if (r.persistedBalance) next[r.rowKey] = persistedSnapshotToRowBalance(r.persistedBalance, r.chain)
      }
      if (r.persistedBalances) for (const [cSlug, snap] of Object.entries(r.persistedBalances)) { const ck = `${cSlug}:${r.address.toLowerCase()}`; if (!next[ck]) next[ck] = persistedSnapshotToRowBalance(snap, cSlug) }
    }
    return next
  }, [allRows, balances])

  const baseRows = useMemo(() => {
    if (activeListId === 'all') return viewMode === 'watchlist' ? trackedRows : allRows
    return allRows.filter((r) => rowBelongsToNamedList(r, activeListId, addressBookSet))
  }, [activeListId, viewMode, trackedRows, allRows, addressBookSet])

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

  const filteredAndSortedRows = useMemo(() => { void typeTick; return filterAndSortWalletRows({ rows: baseRows, searchQuery, chainFilter, typeFilter, secretStateFilter, batchFilter, runIdFilter, statusFilter, sortBy, resolvedBalances, customChains }) }, [baseRows, searchQuery, chainFilter, typeFilter, secretStateFilter, batchFilter, runIdFilter, statusFilter, sortBy, resolvedBalances, customChains, typeTick])
  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / PAGE_SIZE)), safePage = Math.min(page, totalPages)
  const pageRows = useMemo(() => filteredAndSortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filteredAndSortedRows, safePage])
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
    setIsDeletingChunks(true); setActiveReveal(null)
    try {
      const res = await executeChunkedBulkDelete({
        selectedRowKeys: keysToDelete,
        getCurrentRowMap: () => new Map(buildUnifiedRows(useWalletStore.getState().wallets, useWalletStore.getState().trackedAddresses).map((r) => [r.rowKey, r])),
        commitLocalChunk: (wIds, tIds) => softDeleteBulk(wIds, tIds, { skipRemote: true }),
        onProgress: setDeleteProgress,
        alreadyDeletedCount: isResume ? deleteProgress?.deleted ?? 0 : 0,
        initialTotalCount: isResume ? deleteProgress?.total ?? Array.from(keysToDelete).length : Array.from(keysToDelete).length,
        initialSnapshot: isResume && undoState ? undoState.snapshot : undefined,
      })
      setSelectedKeys(new Set(res.remainingRowKeys))
      if (res.deletedCount > 0) setUndoState({ snapshot: res.deletedSnapshot, count: res.deletedCount, secondsLeft: UNDO_SECONDS })
      if (res.completed) { setDeleteDialogOpen(false); setDeleteProgress(null); onToast?.('deleted', `Deleted ${res.deletedCount.toLocaleString()} wallet(s)`) }
    } finally { setIsDeletingChunks(false) }
  }, [isDeletingChunks, softDeleteBulk, deleteProgress, undoState, onToast])

  const handleToggleReveal = useCallback((row: UnifiedWalletRow): void => {
    setActiveReveal((prev) => {
      if (prev?.rowKey === row.rowKey || !row.walletId || !row.hasSecret) return null
      const p = revealSecret(row.walletId), rawPhrase = (p?.seedPhrase ?? p?.secret ?? '').trim()
      if (row.chain.toLowerCase() === 'aptos' && rawPhrase) { try { const apt = deriveEd25519Account('aptos', rawPhrase, ''); return { rowKey: row.rowKey, secret: `${rawPhrase} | Aptos Key (AIP-80): ${apt.privateKeyExport}` } } catch {} }
      if (row.chain.toLowerCase() === 'ton' && rawPhrase) { try { const ton = deriveEd25519Account('ton', rawPhrase, '', { tonScheme: row.derivationPath.startsWith('ton-native') ? 'ton-native' : 'auto' }); return { rowKey: row.rowKey, secret: `${rawPhrase} | ${ton.schemeLabel ?? 'TON'} · Key: ${ton.privateKeyExport}` } } catch {} }
      const text = (row.chainFamily === 'bitcoin' && row.walletType === 'key' ? p?.wif : null) ?? p?.privateKey ?? p?.seedPhrase ?? p?.secret ?? null
      return text ? { rowKey: row.rowKey, secret: text } : null
    })
  }, [revealSecret])

  const handleDeriveNextAddress = useCallback(async (row: UnifiedWalletRow): Promise<void> => {
    if (!row.walletId || !row.isSeedWallet) return
    const p = revealSecret(row.walletId), mnemonic = (p?.seedPhrase ?? p?.secret ?? '').trim(); if (!mnemonic) return
    const basePrefix = row.batchTag || row.label.replace(/[-_#\s]+\d+$/, '').trim() || 'Derived', batchId = row.batchId || createBatchId()
    const siblingPaths = wallets.filter((w) => w.chain === row.chain && (w.batchId === batchId || w.batchTag === row.batchTag)).map((w) => w.derivationPath)
    const nextIdx = siblingPaths.length, walletId = crypto.randomUUID()
    const derivedSpec: { chain: string; family: 'bitcoin' | 'solana' | 'tron' | 'evm'; addressType?: 'p2wpkh' | 'p2tr' | 'p2sh-p2wpkh' | 'p2pkh'; address: string; path: string; idx: number } = row.chainFamily === 'bitcoin'
      ? (() => { const addrType = row.addressType ?? 'p2wpkh', d = deriveBitcoinFromMnemonic(mnemonic, { addressType: addrType, pathTemplate: BITCOIN_DEFAULT_PATHS[addrType], index: nextIdx }); return { chain: 'bitcoin', family: 'bitcoin', addressType: addrType, address: d.address, path: d.derivationPath, idx: nextIdx + 1 } })()
      : row.chainFamily === 'solana'
        ? (() => { const d = deriveSolanaFromMnemonic(mnemonic, { index: nextIdx }); return { chain: 'solana', family: 'solana', address: d.address, path: d.derivationPath, idx: nextIdx + 1 } })()
        : row.chainFamily === 'tron'
          ? (() => { const d = deriveTronFromMnemonic(mnemonic, { index: nextIdx }); return { chain: 'tron', family: 'tron', address: d.address, path: d.derivationPath, idx: nextIdx + 1 } })()
          : (() => { const d = deriveNextIndexedWallet({ mnemonic, currentPath: row.derivationPath, existingPaths: siblingPaths }); return { chain: row.chain, family: 'evm', address: d.address, path: d.path, idx: d.index + 1 } })()
    const canonicalLabel = formatCanonicalWalletLabel(basePrefix, batchId, derivedSpec.idx)
    const prog = await getStorageBackend('wallets').save([{ id: walletId, label: canonicalLabel, chain: derivedSpec.chain, family: derivedSpec.family, ...(derivedSpec.addressType ? { addressType: derivedSpec.addressType } : {}), address: derivedSpec.address, batchId, tracked: false, type: 'seed', secretType: 'seed', secret: mnemonic, derivationPath: derivedSpec.path }], undefined, { source: 'wallets', actionType: 'manual-save' })
    if (prog.failed > 0 || prog.succeeded === 0) { onToast?.('deleted', prog.failures[0]?.error ?? 'Not saved, retry'); return }
    await addWallet({ id: walletId, label: canonicalLabel, labelPrefix: basePrefix, batchId, index: derivedSpec.idx, batchTag: basePrefix, chain: derivedSpec.chain, chainFamily: derivedSpec.family, ...(derivedSpec.addressType ? { addressType: derivedSpec.addressType } : {}), address: derivedSpec.address, derivationPath: derivedSpec.path, type: 'seed', seedPhrase: mnemonic, skipRemoteSync: true })
    onToast?.('saved', `Derived and saved ${canonicalLabel}`)
  }, [revealSecret, wallets, addWallet, onToast])

  const checkSingleRow = useCallback(async (row: UnifiedWalletRow, bypassCache: boolean = false, targetChain?: string): Promise<RowBalanceState> => {
    const checkChain = normalizeChainSlug(targetChain ?? row.chain, row.chainFamily, row.address), stateKey = `${checkChain}:${row.address.toLowerCase()}`, rowIncludeTokens = row.chainFamily === 'evm' && includeTokens
    const trimmedCustomRpc = customRpcUrl.trim() || undefined, effectiveRpcUrls = trimmedCustomRpc ? { ...rpcUrls, [checkChain]: trimmedCustomRpc } : rpcUrls
    if (isAddressCheckInFlight(checkChain, row.address)) return fetchAddressBalanceQueued({ address: row.address, chain: checkChain, customChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, prevBalance: resolvedBalances[stateKey], bypassCache, includeTokens: rowIncludeTokens })
    setBalances((prev) => ({ ...prev, [stateKey]: { eth: prev[stateKey]?.eth ?? null, usdt: prev[stateKey]?.usdt ?? null, usdc: prev[stateKey]?.usdc ?? null, status: prev[stateKey]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking via hardened queue...', updatedAt: prev[stateKey]?.updatedAt ?? null, isStale: Boolean(prev[stateKey]?.eth), endpointUsed: prev[stateKey]?.endpointUsed ?? null, blockNumber: prev[stateKey]?.blockNumber ?? null } }))
    const rawState = await fetchAddressBalanceQueued({ address: row.address, chain: checkChain, customChains, tokens, rpcUrls: effectiveRpcUrls, customRpcUrl: trimmedCustomRpc, prevBalance: resolvedBalances[stateKey], bypassCache, includeTokens: rowIncludeTokens })
    let syncFailed = false
    if (rawState.snapshot) {
      const synced = await updateAddressBalance({ id: row.walletId ?? row.trackedId, chain: checkChain, address: row.address, label: row.label, balance: rawState.snapshot })
      if (!synced) syncFailed = true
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

  const handleCheckSelected = async (): Promise<void> => {
    if (isRefreshingBatch || isRefreshingWatchlist) return
    const targetRows = filteredAndSortedRows.filter((r) => selectedKeys.has(r.rowKey))
    if (targetRows.length === 0) return
    cancelWatchlistRef.current = false; pausedCheckRef.current = false; setIsCheckPaused(false)
    markWatchlistRefreshStarted(); setCooldownSec(getWatchlistCooldownRemainingSec()); setIsRefreshingBatch(true)
    try {
      const finalProg = await executeManagedPagedCheck({
        rows: targetRows, batchSize: MAX_REFRESH_BATCH, pauseBetweenBatchesSec, customRpcUrl: customRpcUrl.trim() || undefined,
        targetChainOverride: chainFilter !== 'all' ? chainFilter : undefined,
        shouldCancel: () => cancelWatchlistRef.current, isPaused: () => pausedCheckRef.current, checkSingleRow,
        onProgress: (prog) => { setWatchlistSummary(prog); setHourlyQuotaLeft(prog.hourlyQuotaLeft) },
      })
      if (!cancelWatchlistRef.current) onToast?.('checked', `Checked ${finalProg.completed}/${finalProg.total} selected wallet(s)`)
    } finally { setIsRefreshingBatch(false); setIsCheckPaused(false) }
  }

  const handleRefreshWatchlist = async (pagedAll: boolean = true): Promise<void> => {
    if (isRefreshingWatchlist || isRefreshingBatch || trackedRows.length === 0) return
    const startIdx = pagedAll ? 0 : watchlistCursor % trackedRows.length
    const batch = pagedAll ? trackedRows : trackedRows.slice(startIdx)
    cancelWatchlistRef.current = false; pausedCheckRef.current = false; setIsCheckPaused(false)
    markWatchlistRefreshStarted(); setCooldownSec(getWatchlistCooldownRemainingSec()); setIsRefreshingWatchlist(true)
    try {
      const finalProg = await executeManagedPagedCheck({
        rows: batch, batchSize: MAX_REFRESH_BATCH, pauseBetweenBatchesSec, customRpcUrl: customRpcUrl.trim() || undefined,
        shouldCancel: () => cancelWatchlistRef.current, isPaused: () => pausedCheckRef.current, checkSingleRow,
        onProgress: (prog) => { setWatchlistSummary(prog); setHourlyQuotaLeft(prog.hourlyQuotaLeft) },
      })
      if (!pagedAll) setWatchlistCursor((startIdx + finalProg.completed) >= trackedRows.length ? 0 : startIdx + finalProg.completed)
      if (!cancelWatchlistRef.current) onToast?.('checked', `Refreshed ${finalProg.completed}/${finalProg.total} watchlist wallet(s)`)
    } finally { setIsRefreshingWatchlist(false); setIsCheckPaused(false) }
  }

  const handlePauseManagedCheck = useCallback((): void => {
    pausedCheckRef.current = true; setIsCheckPaused(true); setWatchlistSummary((prev) => (prev ? { ...prev, isPaused: true } : null))
  }, [])
  const handleResumeManagedCheck = useCallback((): void => {
    pausedCheckRef.current = false; setIsCheckPaused(false); setWatchlistSummary((prev) => (prev ? { ...prev, isPaused: false } : null))
  }, [])

  const handleCancelManagedCheck = useCallback((): void => {
    cancelWatchlistRef.current = true; pausedCheckRef.current = false; setIsCheckPaused(false)
    setIsRefreshingWatchlist(false); setIsRefreshingBatch(false)
    setWatchlistSummary((prev) => (prev ? { ...prev, cancelled: true, waitingCooldownSec: 0, isPaused: false } : null))
  }, [])

  const handleAddSelectedToList = useCallback(async (listId: string): Promise<void> => {
    const selectedRows = allRows.filter((r) => selectedKeys.has(r.rowKey))
    if (selectedRows.length === 0) return
    const res = await assignAddressesToNamedList({
      listId,
      items: selectedRows.map((r) => ({ id: r.walletId ?? r.trackedId, address: r.address, chain: r.chain, chainFamily: r.chainFamily, label: r.label, existingListIds: r.listIds })),
    })
    for (const r of selectedRows) {
      if (listId === WATCHLIST_LIST_ID && !r.isTracked) toggleTrackedAddress({ address: r.address, chain: r.chain, label: r.label, derivationPath: r.derivationPath, sourceWalletId: r.walletId ?? undefined, isInternalBatch: false })
    }
    setListsTick((t) => t + 1)
    const destName = getNamedLists().find((l) => l.id === listId)?.name ?? listId
    onToast?.('saved', `Added ${res.updatedCount} address(es) to ${destName}`)
  }, [allRows, selectedKeys, toggleTrackedAddress, onToast])

  return (
    <section className="w-full max-w-full overflow-hidden border border-slate-800 bg-slate-900/50 rounded-lg">
      {urlState.loadedFromLink && <div className="p-3 border-b border-slate-800"><LoadedFromLinkBanner visible={urlState.loadedFromLink} appliedParts={urlState.appliedParts} ignoredParts={urlState.ignoredParts} onDismiss={urlState.dismissBanner} /></div>}
      {runIdFilter && (
        <div className="px-4 py-2 border-b border-sky-500/40 bg-sky-950/30 flex items-center justify-between text-xs font-mono text-sky-200">
          <span>Filtered by Run ID: <strong>{runIdFilter}</strong> ({filteredAndSortedRows.length} saved wallet{filteredAndSortedRows.length === 1 ? '' : 's'})</span>
          <button type="button" onClick={() => setRunIdFilter('')} className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /><span>Clear Run Filter</span></button>
        </div>
      )}
      <SheetWalletsBar storageMode={storageMode} onStorageModeChange={setStorageMode} onWalletsLoaded={() => setSheetWallets(getInMemorySheetWallets())} onOpenMigrate={() => setMigrateModalOpen(true)} />
      <SheetMigrationDialog open={migrateModalOpen} wallets={wallets} onClose={() => setMigrateModalOpen(false)} onSuccess={() => setSheetWallets(getInMemorySheetWallets())} />
      <AddWatchAddressDialog open={addDialogOpen} initialTab={addDialogTab} onClose={() => setAddDialogOpen(false)} onSavedToast={(msg) => onToast?.('saved', msg)} />
      <ImportPrivateKeyDialog open={importKeyOpen} initialMode={importKeyMode} onClose={() => setImportKeyOpen(false)} />
      <UploadSecretsDialog open={uploadSecretsOpen} onClose={() => setUploadSecretsOpen(false)} />
      <CopyAddressBackupModal row={copyNoticeRow} onClose={() => setCopyNoticeRowKey(null)} onExportBackup={(bId) => { downloadVaultBackupFile({ wallets, trackedAddresses, customChains, rpcUrls, tokens, encryptedVault: { vaultVerifier, encryptedSecrets } }, bId); markBackupExported(bId); onToast?.('saved', 'Exported encrypted vault backup') }} onToggleVerifiedRestore={setWalletVerifiedRestore} />
      {checkAllChainsRow && <CheckAllChainsPopover address={checkAllChainsRow.address} walletId={checkAllChainsRow.walletId ?? checkAllChainsRow.trackedId} label={checkAllChainsRow.label} onClose={() => setCheckAllChainsRow(null)} onCompleted={() => { setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: customRpcUrl.trim() || undefined })); onToast?.('checked', `Checked all chains for ${checkAllChainsRow.label}`) }} />}
      <WalletDetailDrawer row={detailRow} balancesMap={resolvedBalances} onClose={() => setDetailRow(null)} onToggleTrack={(r) => { toggleTrackedAddress({ address: r.address, chain: r.chain, label: r.label, derivationPath: r.derivationPath, sourceWalletId: r.walletId ?? undefined, isInternalBatch: false, isVaultRecovery: r.isVaultRecovery }) }} />
      <BulkDeleteDialog open={deleteDialogOpen} totalCount={deleteSummary.totalCount} seedCount={deleteSummary.seedCount} keyCount={deleteSummary.keyCount} fundedCount={deleteSummary.fundedCount} progress={deleteProgress} isDeleting={isDeletingChunks} onCancel={() => { if (!isDeletingChunks) { setDeleteDialogOpen(false); setDeleteProgress(null) } }} onConfirm={() => void runChunkedDelete(selectedKeys, false)} onResume={() => { if (deleteProgress?.remainingRowKeys.length) void runChunkedDelete(deleteProgress.remainingRowKeys, true) }} />
      {undoState && <BulkDeleteUndoToast deletedCount={undoState.count} secondsLeft={undoState.secondsLeft} onUndo={() => { const snap = undoState.snapshot; setUndoState(null); void restoreSoftDeletedBulk(snap); onToast?.('saved', `Restored ${undoState.count} wallet(s)`) }} onDismiss={() => setUndoState(null)} />}
      <WatchlistRefreshBar
        viewMode={viewMode} onViewModeChange={(m) => { setViewMode(m); setActiveListId(m === 'watchlist' ? WATCHLIST_LIST_ID : 'all'); if (m === 'watchlist' && statusFilter === 'all') setStatusFilter('tracked'); else if (m === 'all' && statusFilter === 'tracked') setStatusFilter('all'); setActiveReveal(null); setPage(1) }}
        activeListId={activeListId} onSelectList={(id) => { setActiveListId(id); setViewMode(id === WATCHLIST_LIST_ID ? 'watchlist' : 'all'); if (id === WATCHLIST_LIST_ID) setStatusFilter('tracked'); else if (statusFilter === 'tracked') setStatusFilter('all'); setActiveReveal(null); setPage(1) }}
        addressBookCount={listCounts[ADDRESS_BOOK_LIST_ID] ?? 0} listCounts={listCounts} totalWalletsCount={allRows.length} trackedCount={sharedTrackedCount} watchlistCursor={watchlistCursor}
        selectedCount={selectedKeys.size} maxRefreshBatch={MAX_REFRESH_BATCH} isRefreshingBatch={isRefreshingBatch} onCheckSelected={() => void handleCheckSelected()} hourlyQuotaLeft={hourlyQuotaLeft}
        onQuotaConfigChange={() => setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: customRpcUrl.trim() || undefined }))}
        isRefreshingWatchlist={isRefreshingWatchlist} isPaused={isCheckPaused} onPauseWatchlist={handlePauseManagedCheck} onResumeWatchlist={handleResumeManagedCheck}
        pauseBetweenBatchesSec={pauseBetweenBatchesSec} onPauseBetweenBatchesChange={setPauseBetweenBatchesSec} customRpcUrl={customRpcUrl} onCustomRpcUrlChange={(u) => { setCustomRpcUrl(u); setHourlyQuotaLeft(getHourlyChecksRemaining({ customRpcUrl: u.trim() || undefined })) }}
        cooldownSec={cooldownSec} summary={watchlistSummary} onRefreshWatchlist={() => void handleRefreshWatchlist(true)} onRefreshWatchlistPagedAll={() => void handleRefreshWatchlist(true)} onCancelWatchlist={handleCancelManagedCheck}
        batchFilter={batchFilter} batchTotalCount={activeBatchRows.length} batchTrackedCount={activeBatchTrackedCount}
        onTrackBatchSlice={(s, e) => { for (const row of activeBatchRows.slice(s, e)) if (!row.isTracked) toggleTrackedAddress({ address: row.address, chain: row.chain, label: row.label, derivationPath: row.derivationPath, isInternalBatch: true }) }}
        onUntrackBatch={() => { for (const row of activeBatchRows) if (row.isTracked) toggleTrackedAddress({ address: row.address, chain: row.chain, label: row.label, derivationPath: row.derivationPath }) }}
      />
      <VaultListToolbar
        visibleCount={filteredAndSortedRows.length} totalCount={baseRows.length} selectedCount={selectedKeys.size} allMatchingSelected={allMatchingSelected} includeTokens={includeTokens} onToggleIncludeTokens={setIncludeTokens}
        searchQuery={searchQuery} onSearchChange={(q) => { setSearchQuery(q); setPage(1) }} chainFilter={chainFilter} chainOptions={chainOptions} onChainFilterChange={(c) => { setChainFilter(c); setPage(1) }}
        typeFilter={typeFilter} onTypeFilterChange={(t) => { setTypeFilter(t); setPage(1) }} secretStateFilter={secretStateFilter} onSecretStateFilterChange={(s) => { setSecretStateFilter(s); setPage(1) }}
        batchFilter={batchFilter} batchTags={batchTags} onBatchFilterChange={(b) => { setBatchFilter(b); setPage(1) }} statusFilter={statusFilter}
        onStatusFilterChange={(f) => { setStatusFilter(f); if (f === 'tracked') { setViewMode('watchlist'); setActiveListId(WATCHLIST_LIST_ID) } else if (viewMode === 'watchlist') { setViewMode('all'); setActiveListId('all') }; setPage(1) }} sortBy={sortBy} onSortChange={(s) => { setSortBy(s); setPage(1) }} shareUrl={urlState.shareUrl}
        isCheckingPageTypes={isCheckingTypes} onCheckPageTypes={() => void handleCheckPageTypes()}
        onSelectAllMatching={() => setSelectedKeys(new Set(filteredAndSortedRows.map((r) => r.rowKey)))}
        onSelectBatch={() => { const t = batchFilter !== 'all' ? batchFilter : batchTags[0]; if (!t) return; if (batchFilter === 'all') setBatchFilter(t); setSelectedKeys(new Set(baseRows.filter((r) => r.batchTag === t || r.batchId === t).map((r) => r.rowKey))) }}
        onClearSelection={() => setSelectedKeys(new Set())} onCheckSelected={() => void handleCheckSelected()} onCancelCheckSelected={handleCancelManagedCheck}
        isCheckingSelected={isRefreshingBatch} checkSelectedProgress={watchlistSummary} hourlyQuotaLeft={hourlyQuotaLeft}
        onAddSelectedToList={(listId) => void handleAddSelectedToList(listId)} onOpenDeleteSelected={() => { setDeleteProgress(null); setDeleteDialogOpen(true) }}
        onOpenAddAddress={() => { setAddDialogTab('single'); setAddDialogOpen(true) }} onOpenBulkImport={() => { setAddDialogTab('bulk'); setAddDialogOpen(true) }}
        onOpenImportKey={() => { setImportKeyMode('evm'); setImportKeyOpen(true) }} onOpenImportWif={() => { setImportKeyMode('wif'); setImportKeyOpen(true) }} onOpenUploadSecrets={() => setUploadSecretsOpen(true)}
        onOpenGenerateNew={() => onNavigateToCreateImport?.('generate')} onOpenImportSeed={() => onNavigateToCreateImport?.('import')}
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
                  key={row.rowKey} row={row} balance={resolvedBalances[row.rowKey]} chainBalancesMap={resolvedBalances} evmChains={evmChains} selected={selectedKeys.has(row.rowKey)} isRevealed={activeReveal?.rowKey === row.rowKey} revealedSecret={activeReveal?.rowKey === row.rowKey ? activeReveal.secret : null}
                  inDatabase={isWalletSecretInDatabase({ walletId: row.walletId, trackedId: row.trackedId, address: row.address }, secretsStatusMap)}
                  onToggleSelect={(rk) => setSelectedKeys((p) => { const n = new Set(p); if (n.has(rk)) n.delete(rk); else n.add(rk); return n })} onToggleReveal={handleToggleReveal} onHideReveal={() => setActiveReveal(null)} onDeriveNextAddress={handleDeriveNextAddress} onSaveLabel={async (id, lbl) => { await updateWalletLabel(id, lbl); onToast?.('saved', `Updated label to "${lbl}"`) }}
                  onToggleTrack={(r) => { toggleTrackedAddress({ address: r.address, chain: r.chain, label: row.label, derivationPath: r.derivationPath, sourceWalletId: row.walletId ?? undefined, isInternalBatch: false, isVaultRecovery: row.isVaultRecovery }) }}
                  onCheckRow={(r, targetChain) => void checkSingleRow(r, true, targetChain).then(() => onToast?.('checked', `Checked ${r.label} on ${(targetChain ?? r.chain).toUpperCase()}`))} onCheckAllChains={(r) => setCheckAllChainsRow(r)} onDeleteRow={(r) => { setSelectedKeys(new Set([r.rowKey])); setDeleteProgress(null); setDeleteDialogOpen(true) }} onCopyAddressNotice={(r) => setCopyNoticeRowKey(r.rowKey)}
                  onOpenDetail={setDetailRow}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <VaultListPagination page={safePage} totalPages={totalPages} pageSize={PAGE_SIZE} onPrev={() => { setActiveReveal(null); setPage((p) => Math.max(1, p - 1)) }} onNext={() => { setActiveReveal(null); setPage((p) => Math.min(totalPages, p + 1)) }} />
    </section>
  )
}
export default VaultList
