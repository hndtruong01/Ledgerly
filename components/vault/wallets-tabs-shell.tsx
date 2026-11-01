// components/vault/wallets-tabs-shell.tsx — Wallets page 5-tab container (My Wallets, Create / Import, Batches, Compatibility, Analytics) with URL sync, lazy loading, 150ms crossfade, and action toasts
'use client'

import React, { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { BarChart3, CheckCircle2, Layers, PlusCircle, RefreshCw, SlidersHorizontal, Trash2, WalletCards, X } from 'lucide-react'
import { StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { parseUrlStateForPage, type ParsedUrlStateResult, useUrlState, type WalletsTabId, type WalletsUrlState } from '@/lib/url-state'
import { selectBatches, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const LazyVaultList = lazy(() => import('@/components/vault/vault-list').then((m) => ({ default: m.VaultList })))
const LazyWalletForm = lazy(() => import('@/components/vault/wallet-form').then((m) => ({ default: m.WalletForm })))
const LazyBatchesTab = lazy(() => import('@/components/vault/wallets-batches-tab').then((m) => ({ default: m.WalletsBatchesTab })))
const LazyCompatibilityTab = lazy(() => import('@/components/vault/wallets-compatibility-tab').then((m) => ({ default: m.WalletsCompatibilityTab })))
const LazyAnalyticsTab = lazy(() => import('@/components/vault/wallet-analytics-panel').then((m) => ({ default: m.WalletAnalyticsPanel })))

export interface WalletActionToast {
  id: string
  kind: 'saved' | 'deleted' | 'checked'
  message: string
}

const TAB_ITEMS: Array<{
  id: WalletsTabId
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'my-wallets', label: 'My Wallets', icon: WalletCards },
  { id: 'create-import', label: 'Create / Import', icon: PlusCircle },
  { id: 'batches', label: 'Batches', icon: Layers },
  { id: 'compatibility', label: 'Compatibility', icon: SlidersHorizontal },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
]

export const WalletsTabsShell = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const batches = useWalletStore(selectBatches)

  const [initUrl] = useState(() =>
    parseUrlStateForPage('wallets', typeof window !== 'undefined' ? window.location.search : '').state
  )
  const [activeTab, setActiveTab] = useState<WalletsTabId>(() => initUrl.tab || 'my-wallets')
  const [createMode, setCreateMode] = useState<'generate' | 'import'>('generate')
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>(() => initUrl.batch || 'all')
  const [batchSortParam, setBatchSortParam] = useState<string>(() => initUrl.batchSort || 'createdAt:desc')
  const [toasts, setToasts] = useState<WalletActionToast[]>([])

  const pushToast = useCallback((kind: 'saved' | 'deleted' | 'checked', message: string): void => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3500)
  }, [])

  const handleInitialUrlLoad = useCallback((parsed: ParsedUrlStateResult<'wallets'>) => {
    if (parsed.state.tab) setActiveTab(parsed.state.tab)
    if (parsed.state.batch) setSelectedBatchFilter(parsed.state.batch)
    if (parsed.state.batchSort) setBatchSortParam(parsed.state.batchSort)
  }, [])

  // When on non-My-Wallets tabs, sync tab & batch to URL via shared lib/url-state
  const shellUrlState = useMemo<Partial<WalletsUrlState>>(
    () => ({ tab: activeTab, batch: selectedBatchFilter, batchSort: batchSortParam }),
    [activeTab, selectedBatchFilter, batchSortParam]
  )
  useUrlState('wallets', shellUrlState, handleInitialUrlLoad)

  const totalCount = wallets.length + trackedAddresses.length
  const batchesCount = batches.length

  const handleNavigateToCreateImport = useCallback((mode: 'generate' | 'import'): void => {
    setCreateMode(mode)
    setActiveTab('create-import')
  }, [])

  const handleSelectBatchFromRegistry = useCallback((batchTag: string): void => {
    setSelectedBatchFilter(batchTag)
    setActiveTab('my-wallets')
  }, [])

  return (
    <div className="space-y-5">
      <StorageLimitBanner />
      {/* Tab Navigation Bar */}
      <div
        role="tablist"
        aria-label="Wallets sections"
        className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg border border-slate-800 bg-slate-900/80"
      >
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id
          const badgeCount =
            item.id === 'my-wallets' || item.id === 'analytics'
              ? totalCount
              : item.id === 'batches'
                ? batchesCount
                : null
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(item.id)}
              className={`wallets-btn-press inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                isActive
                  ? 'bg-sky-400 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              {badgeCount !== null && (
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    isActive ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  ({badgeCount})
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Lazy-loaded Active Tab Content with 150ms CSS Crossfade */}
      <div key={activeTab} role="tabpanel" className="wallets-tab-fade">
        <Suspense
          fallback={
            <div className="p-8 rounded-lg border border-slate-800 bg-slate-900/40 text-center text-xs text-slate-400 font-mono">
              Loading {TAB_ITEMS.find((t) => t.id === activeTab)?.label ?? 'tab'}…
            </div>
          }
        >
          {activeTab === 'my-wallets' && (
            <LazyVaultList
              activeTab={activeTab}
              externalBatchFilter={selectedBatchFilter}
              onNavigateToCreateImport={handleNavigateToCreateImport}
              onToast={pushToast}
            />
          )}

          {activeTab === 'create-import' && (
            <LazyWalletForm
              initialMode={createMode}
              onSavedToast={(msg) => pushToast('saved', msg)}
            />
          )}

          {activeTab === 'batches' && (
            <LazyBatchesTab
              activeBatchFilter={selectedBatchFilter}
              onSelectBatchFilter={handleSelectBatchFromRegistry}
              sortParam={batchSortParam}
              onSortParamChange={setBatchSortParam}
              onToast={pushToast}
            />
          )}

          {activeTab === 'compatibility' && <LazyCompatibilityTab />}

          {activeTab === 'analytics' && <LazyAnalyticsTab />}
        </Suspense>
      </div>

      {/* Restrained CSS-only Toast Notifications (saved, deleted, checked) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`wallets-toast-enter pointer-events-auto flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-xl text-xs font-medium ${
                toast.kind === 'deleted'
                  ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
                  : toast.kind === 'checked'
                    ? 'bg-sky-950/95 border-sky-500/50 text-sky-200'
                    : 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {toast.kind === 'deleted' ? (
                  <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : toast.kind === 'checked' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
                <span className="truncate">{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                aria-label="Dismiss notification"
                className="wallets-btn-press p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
