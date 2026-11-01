// components/vault/home-dashboard.tsx — Stored-data-only Home dashboard with Overview, Portfolio, Alerts, and Address Book tabs
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Bell, BookmarkCheck, BookOpen, Cloud, CloudOff, Coins, Database, Download, LayoutDashboard, PieChart, Plus, Sparkles, Wallet as WalletIcon, Wand2 } from 'lucide-react'
import { AddWatchAddressDialog } from '@/components/vault/add-watch-address-dialog'
import { AddressBookPanel } from '@/components/vault/address-book-panel'
import { AlertsPanel } from '@/components/vault/alerts-panel'
import { WORDLIST_RUNS_STORAGE_KEY, type WordlistBatchRunSummary } from '@/components/vault/batch-generator-section'
import { HomeDashboardBottomGrid, type RpcEndpointHealthItem, type WordlistBatchGroupItem } from '@/components/vault/home-dashboard-cards'
import { HomeMarketCard } from '@/components/vault/home-market-card'
import { HomePortfolioTab } from '@/components/vault/home-portfolio-tab'
import { buildUnifiedRows } from '@/components/vault/wallet-balance-types'
import { MAX_WATCHLIST_WALLETS } from '@/components/vault/watchlist-refresh-bar'
import { buildBackupJson, getLastBackupDateIso } from '@/lib/backup'
import { getAllRegistryChains, getChainRegistryEntry } from '@/lib/chains/registry'
import { getLatestMarketSnapshot, type MarketApiResponse, subscribeMarketSnapshot } from '@/lib/market-client'
import { computePortfolioValuation } from '@/lib/portfolio'
import { getAllCachedBalancesSnapshot, getAllChains, getChainRpcUrls, getDefaultRpcUrls, isEndpointCoolingDown } from '@/lib/rpc'
import { StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { computeStorageBreakdown } from '@/lib/storage-management'
import { type HomeTabId, type HomeUrlState, parseUrlStateForPage, type ParsedUrlStateResult, useUrlState } from '@/lib/url-state'
import { loadVanityHistory, type VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { LAST_SYNC_STORAGE_KEY, selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const BACKUP_REMINDER_DAYS = 14
type HomeTabKey = HomeTabId

export const HomeDashboard = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const rpcUrls = useWalletStore(selectRpcUrls)
  const tokens = useWalletStore(selectTokens)
  const vaultVerifier = useWalletStore((s) => s.vaultVerifier)
  const encryptedSecrets = useWalletStore((s) => s.encryptedSecrets)
  const syncStatus = useWalletStore((s) => s.syncStatus)

  const [initUrl] = useState(() =>
    parseUrlStateForPage('home', typeof window !== 'undefined' ? window.location.search : '').state
  )
  const [activeTab, setActiveTab] = useState<HomeTabKey>(() => initUrl.tab || 'overview')
  const [addressBookSortParam, setAddressBookSortParam] = useState<string>(() => initUrl.sort || 'createdAt:desc')
  const [prefillAddressBook, setPrefillAddressBook] = useState<{ addr: string; label: string; chain: string }>(() => ({
    addr: initUrl.addr || '',
    label: initUrl.label || '',
    chain: initUrl.chain || 'ethereum',
  }))
  const [addAddressOpen, setAddAddressOpen] = useState<boolean>(false)
  const [lastBackupIso, setLastBackupIso] = useState<string | null>(null)
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null)
  const [wordlistRuns, setWordlistRuns] = useState<WordlistBatchRunSummary[]>([])
  const [vanityRuns, setVanityRuns] = useState<VanityRunHistoryEntry[]>([])
  const [hasLoginSession, setHasLoginSession] = useState<boolean>(true)
  const [marketSnapshot, setMarketSnapshot] = useState<MarketApiResponse | null>(() => getLatestMarketSnapshot())

  const handleInitialUrlLoad = useCallback((parsed: ParsedUrlStateResult<'home'>) => {
    if (parsed.state.tab) setActiveTab(parsed.state.tab)
    if (parsed.state.sort) setAddressBookSortParam(parsed.state.sort)
    if (parsed.state.addr) {
      setPrefillAddressBook({
        addr: parsed.state.addr,
        label: parsed.state.label || '',
        chain: parsed.state.chain || 'ethereum',
      })
    }
  }, [])

  const homeUrlState = useMemo<Partial<HomeUrlState>>(
    () => ({
      tab: activeTab,
      sort: addressBookSortParam,
      ...(activeTab === 'address_book' && prefillAddressBook.addr
        ? { addr: prefillAddressBook.addr, label: prefillAddressBook.label, chain: prefillAddressBook.chain }
        : {}),
    }),
    [activeTab, addressBookSortParam, prefillAddressBook]
  )
  useUrlState('home', homeUrlState, handleInitialUrlLoad)

  useEffect(() => {
    setLastBackupIso(getLastBackupDateIso())
    setVanityRuns(loadVanityHistory().slice(0, 5))
    try {
      setLastSyncIso(window.localStorage.getItem(LAST_SYNC_STORAGE_KEY))
      const rawWl = window.localStorage.getItem(WORDLIST_RUNS_STORAGE_KEY)
      if (rawWl) {
        const parsed: unknown = JSON.parse(rawWl)
        if (Array.isArray(parsed)) setWordlistRuns(parsed.slice(0, 5))
      }
      setHasLoginSession(document.cookie.includes('ledgerly') || window.location.protocol.startsWith('http'))
    } catch {}
    return subscribeMarketSnapshot((snap) => setMarketSnapshot(snap))
  }, [])

  const unifiedRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])

  const myNativeSymbols = useMemo(() => {
    const syms = new Set<string>()
    for (const c of getAllRegistryChains(customChains)) syms.add(c.symbol.toUpperCase())
    for (const r of unifiedRows) syms.add(getChainRegistryEntry(r.chain, customChains).symbol.toUpperCase())
    return Array.from(syms)
  }, [customChains, unifiedRows])

  const countsByType = useMemo(() => {
    let seed = 0, key = 0, watch = 0
    for (const r of unifiedRows) {
      if (r.walletType === 'seed') seed += 1
      else if (r.walletType === 'key') key += 1
      else watch += 1
    }
    return { seed, key, watch, total: unifiedRows.length }
  }, [unifiedRows])

  const storedBalancesSummary = useMemo(() => {
    const cacheMap = new Map(getAllCachedBalancesSnapshot().map((c) => [c.key, c]))
    let fundedCount = 0, totalNative = 0, checkedRowCount = 0
    let latestCheckedAt: string | null = null
    for (const r of unifiedRows) {
      const mem = cacheMap.get(r.rowKey)
      const persisted = wallets.find((w) => w.id === r.walletId)?.balance ?? trackedAddresses.find((t) => t.id === r.trackedId)?.balance ?? null
      const ethStr = mem?.entry.eth ?? persisted?.eth?.formatted ?? null
      const usdtStr = mem?.entry.usdt ?? persisted?.usdt?.formatted ?? null
      const usdcStr = mem?.entry.usdc ?? persisted?.usdc?.formatted ?? null
      const checkedAt = mem?.entry.updatedAt ?? persisted?.checkedAt ?? null
      if (ethStr !== null || usdtStr !== null || usdcStr !== null) {
        checkedRowCount += 1
        const ethVal = parseFloat(ethStr || '0') || 0
        const usdtVal = parseFloat(usdtStr || '0') || 0
        const usdcVal = parseFloat(usdcStr || '0') || 0
        totalNative += ethVal
        if (ethVal > 0 || usdtVal > 0 || usdcVal > 0) fundedCount += 1
        if (checkedAt && (!latestCheckedAt || checkedAt > latestCheckedAt)) latestCheckedAt = checkedAt
      }
    }
    const valuation = computePortfolioValuation({ wallets, trackedAddresses, customChains, market: marketSnapshot })
    const estimatedUsd = valuation.totalUsd > 0 ? valuation.totalUsd : totalNative * 2500
    const estimatedUsdFormatted = `$${estimatedUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    return { fundedCount, totalNative: totalNative.toFixed(4), estimatedUsdFormatted, latestCheckedAt, checkedRowCount }
  }, [unifiedRows, wallets, trackedAddresses, customChains, marketSnapshot])

  const watchlistCount = useMemo(() => unifiedRows.filter((r) => r.isTracked).length, [unifiedRows])
  const storageSummary = useMemo(() => computeStorageBreakdown({ rows: unifiedRows, wallets, trackedAddresses }), [unifiedRows, wallets, trackedAddresses])

  const backupStatus = useMemo(() => {
    if (!lastBackupIso) return { daysSince: null, isOverdue: true, label: 'Never backed up' }
    const days = Math.max(0, Math.floor((Date.now() - new Date(lastBackupIso).getTime()) / (1000 * 60 * 60 * 24)))
    return { daysSince: days, isOverdue: days >= BACKUP_REMINDER_DAYS, label: `${new Date(lastBackupIso).toLocaleDateString()} (${days}d ago)` }
  }, [lastBackupIso])

  const wordlistBatches = useMemo((): WordlistBatchGroupItem[] => {
    const groups = new Map<string, { count: number; latestCreatedAt: string }>()
    for (const r of unifiedRows) {
      const cur = groups.get(r.batchTag)
      if (!cur) groups.set(r.batchTag, { count: 1, latestCreatedAt: r.createdAt })
      else groups.set(r.batchTag, { count: cur.count + 1, latestCreatedAt: r.createdAt > cur.latestCreatedAt ? r.createdAt : cur.latestCreatedAt })
    }
    return Array.from(groups.entries()).map(([tag, info]) => ({ tag, ...info })).sort((a, b) => b.latestCreatedAt.localeCompare(a.latestCreatedAt))
  }, [unifiedRows])

  const rpcHealth = useMemo((): RpcEndpointHealthItem[] => {
    const observedMap = new Map<string, { lastBlock: number | null; latencyMs: number | null; checkedAt: string }>()
    for (const { entry } of getAllCachedBalancesSnapshot()) {
      if (entry.endpointUsed) observedMap.set(entry.endpointUsed.trim().toLowerCase(), { lastBlock: entry.blockNumber, latencyMs: entry.latencyMs, checkedAt: entry.updatedAt })
    }
    for (const w of wallets) {
      if (w.balance?.endpoint) {
        const k = w.balance.endpoint.trim().toLowerCase()
        if (!observedMap.has(k)) observedMap.set(k, { lastBlock: w.balance.blockNumber, latencyMs: null, checkedAt: w.balance.checkedAt })
      }
    }
    const items: RpcEndpointHealthItem[] = []
    for (const chain of getAllChains(customChains)) {
      for (const u of getChainRpcUrls(chain.id, rpcUrls).slice(0, 2)) {
        const obs = observedMap.get(u.trim().toLowerCase())
        items.push({ chain: chain.symbol, endpoint: u, status: isEndpointCoolingDown(u) ? 'Cooling Down' : obs ? 'Healthy' : 'Configured (Idle)', lastBlock: obs?.lastBlock ?? null, latencyMs: obs?.latencyMs ?? null, checkedAt: obs?.checkedAt ?? null })
      }
    }
    return items
  }, [customChains, rpcUrls, wallets])

  const isRpcCustomised = useMemo(() => {
    if (customChains.length > 0) return true
    const defaults = getDefaultRpcUrls()
    return Object.keys(defaults).some((k) => (rpcUrls[k] ?? '').trim() !== (defaults[k] ?? '').trim())
  }, [customChains, rpcUrls])

  const handleQuickExportBackup = (): void => {
    const jsonString = buildBackupJson({ wallets, trackedAddresses, customChains, rpcUrls, tokens, encryptedVault: { vaultVerifier, encryptedSecrets } })
    setLastBackupIso(getLastBackupDateIso())
    const blob = new Blob([jsonString], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = `ledgerly-backup-${new Date().toISOString().slice(0, 10)}.json`; anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <StorageLimitBanner />
      <AddWatchAddressDialog open={addAddressOpen} onClose={() => setAddAddressOpen(false)} />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">Ledgerly Vault Overview</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">Computed strictly from stored local snapshots · Zero automatic balance checks on load · Secrets isolated</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/wordlist" className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"><Sparkles className="w-3.5 h-3.5" /><span>Generate wallets</span></Link>
          <Link href="/vanity" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-violet-200 bg-violet-950/70 hover:bg-violet-900 border border-violet-500/40 rounded-md cursor-pointer"><Wand2 className="w-3.5 h-3.5 text-violet-400" /><span>Vanity</span></Link>
          <button type="button" onClick={() => setAddAddressOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900 border border-sky-500/40 rounded-md cursor-pointer"><Plus className="w-3.5 h-3.5 text-sky-400" /><span>Add address</span></button>
          <button type="button" onClick={handleQuickExportBackup} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 rounded-md cursor-pointer"><Download className="w-3.5 h-3.5 text-emerald-400" /><span>Export backup</span></button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button type="button" onClick={() => setActiveTab('overview')} className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'overview' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}><LayoutDashboard className="w-3.5 h-3.5" /><span>Overview</span></button>
        <button type="button" onClick={() => setActiveTab('portfolio')} className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'portfolio' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}><PieChart className="w-3.5 h-3.5" /><span>Portfolio</span></button>
        <button type="button" onClick={() => setActiveTab('alerts')} className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'alerts' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}><Bell className="w-3.5 h-3.5" /><span>Alerts</span></button>
        <button type="button" onClick={() => setActiveTab('address_book')} className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'address_book' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}><BookOpen className="w-3.5 h-3.5" /><span>Address Book</span></button>
      </div>

      {activeTab === 'portfolio' && <HomePortfolioTab />}
      {activeTab === 'alerts' && <AlertsPanel />}
      {activeTab === 'address_book' && (
        <AddressBookPanel
          initialAddress={prefillAddressBook.addr}
          initialLabel={prefillAddressBook.label}
          initialChain={prefillAddressBook.chain}
          sortParam={addressBookSortParam}
          onSortParamChange={setAddressBookSortParam}
        />
      )}

      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>Wallets by Type</span><WalletIcon className="w-4 h-4 text-sky-400" /></div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100">{countsByType.total}</div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">Seed: {countsByType.seed}</span>
                <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30">Key: {countsByType.key}</span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">Watch: {countsByType.watch}</span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>Last-Known Balances</span><span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">Stale</span></div>
              <div className="space-y-0.5 font-mono tabular-nums">
                <div className="text-xl font-bold text-emerald-300">{storedBalancesSummary.totalNative} ETH</div>
                <div className="text-xs font-semibold text-sky-300">Est. Value: ≈ {storedBalancesSummary.estimatedUsdFormatted} USD</div>
              </div>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
                <div>Funded: <strong className="text-emerald-400">{storedBalancesSummary.fundedCount}</strong> ({storedBalancesSummary.checkedRowCount} checked)</div>
                <div className="truncate">Checked: {storedBalancesSummary.latestCheckedAt ? new Date(storedBalancesSummary.latestCheckedAt).toLocaleTimeString() : 'Never'}</div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>Watchlist Size</span><BookmarkCheck className="w-4 h-4 text-emerald-400" /></div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100">{watchlistCount} <span className="text-sm font-normal text-slate-500">/ {MAX_WATCHLIST_WALLETS}</span></div>
              <div className="text-[11px] text-slate-400"><Link href="/wallets" className="text-sky-400 hover:text-sky-300 underline underline-offset-2">Manage Watchlist →</Link></div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>Last Backup Date</span><Coins className="w-4 h-4 text-amber-400" /></div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-100 truncate">{backupStatus.label}</div>
              {backupStatus.isOverdue ? (
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/50 text-[11px] text-rose-300"><AlertTriangle className="w-3 h-3 shrink-0" /><span>Reminder: &gt;14d since backup</span></div>
              ) : (
                <div className="text-[11px] font-mono text-emerald-400">Backup current (&lt;14 days)</div>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>Storage &amp; DB Size</span><Database className="w-4 h-4 text-sky-400" /></div>
              <div className="flex items-center justify-between gap-1.5 text-sm font-semibold font-mono tabular-nums">
                <span className="text-slate-100">{storageSummary.estimatedSizeFormatted}</span>
                {syncStatus === 'online' ? <span className="inline-flex items-center gap-1 text-xs text-emerald-400"><Cloud className="w-3.5 h-3.5" />Online</span> : <span className="inline-flex items-center gap-1 text-xs text-amber-300"><CloudOff className="w-3.5 h-3.5" />Offline</span>}
              </div>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                Funded: {storedBalancesSummary.fundedCount} · Tracked: {watchlistCount} · Cleanup: <Link href="/settings#storage-management" className="text-amber-300 hover:underline">{storageSummary.cleanupEligibleCount}</Link>
              </div>
              <div className="text-[10px] font-mono text-slate-500 truncate">Limit: {storageSummary.totalCount}/{storageSummary.softLimit} · Sync: {lastSyncIso ? new Date(lastSyncIso).toLocaleTimeString() : 'Local'}</div>
            </div>
          </div>

          <HomeMarketCard myNativeSymbols={myNativeSymbols} />

          <HomeDashboardBottomGrid wordlistBatches={wordlistBatches} wordlistRuns={wordlistRuns} vanityRuns={vanityRuns} rpcHealth={rpcHealth} securityChecklist={{ loginOn: hasLoginSession, vaultOn: vaultVerifier !== null, backupExists: Boolean(lastBackupIso), rpcListCustomised: isRpcCustomised }} />
        </>
      )}
    </main>
  )
}
