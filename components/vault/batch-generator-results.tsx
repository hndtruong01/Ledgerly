// components/vault/batch-generator-results.tsx — Paginated 25-row batch results table with Type column, single-row 15s reveal, and manual balance checks
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { downloadBatchCsv, downloadBatchTxt } from '@/lib/batch-export'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { consumeHourlyChecks, getCachedWalletBalance, getHourlyChecksRemaining } from '@/lib/rpc'
import { BatchResultRow } from '@/components/vault/batch-generator-row'
import { BatchGeneratorToolbar, MAX_GENERATE_CHECK_PER_CLICK } from '@/components/vault/batch-generator-toolbar'
import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'

const IDLE_AUTO_CLEAR_MS = 5 * 60 * 1000
const PAGE_SIZE = 25

export interface BatchGeneratorResultsProps {
  items: GeneratedWalletResult[]
  isGeneratorRunning?: boolean
  labelPrefix?: string
  onClear: () => void
}

export const BatchGeneratorResults = ({
  items, isGeneratorRunning = false, labelPrefix = 'Batch-Wallet-', onClear,
}: BatchGeneratorResultsProps): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set())
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null)
  const [copiedId, setCopiedId] = useState<number | 'all' | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({})
  const [isCheckingBalances, setIsCheckingBalances] = useState<boolean>(false)
  const [hourlyRemaining, setHourlyRemaining] = useState<number>(() => getHourlyChecksRemaining())

  const showToast = useCallback((msg: string): void => setToastMessage(msg), [])

  useEffect(() => {
    if (!toastMessage) return
    const timer = setTimeout(() => setToastMessage(null), 2600)
    return () => clearTimeout(timer)
  }, [toastMessage])

  useEffect(() => {
    if (items.length === 0) return
    let timer = setTimeout(() => onClear(), IDLE_AUTO_CLEAR_MS)
    const resetTimer = (): void => { clearTimeout(timer); timer = setTimeout(() => onClear(), IDLE_AUTO_CLEAR_MS) }
    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'touchstart']
    for (const ev of events) window.addEventListener(ev, resetTimer, { passive: true })
    return () => { clearTimeout(timer); for (const ev of events) window.removeEventListener(ev, resetTimer) }
  }, [items.length, onClear])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const item of items) {
      const addrKey = item.address.toLowerCase()
      if (!next[addrKey]) {
        const cached = getCachedWalletBalance('ethereum', item.address)
        if (cached) {
          next[addrKey] = {
            eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
            status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)',
            updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
            endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
          }
        }
      }
    }
    return next
  }, [items, balances])

  const sortedItems = useMemo(() => [...items].sort((a, b) => {
    const aMatched = a.matchedTarget ? 1 : 0
    const bMatched = b.matchedTarget ? 1 : 0
    if (aMatched !== bMatched) return bMatched - aMatched
    const aFunded = hasPositiveBalance(resolvedBalances[a.address.toLowerCase()]) ? 1 : 0
    const bFunded = hasPositiveBalance(resolvedBalances[b.address.toLowerCase()]) ? 1 : 0
    return aFunded !== bFunded ? bFunded - aFunded : a.index - b.index
  }), [items, resolvedBalances])

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pageItems = useMemo(() => sortedItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [sortedItems, safePage])
  const allSelected = useMemo(() => items.length > 0 && selectedIndices.size === items.length, [items.length, selectedIndices.size])

  const toggleSelectAll = (): void => setSelectedIndices(allSelected ? new Set() : new Set(items.map((i) => i.index)))
  const toggleRowSelect = useCallback((index: number): void => {
    setSelectedIndices((prev) => { const next = new Set(prev); if (next.has(index)) next.delete(index); else next.add(index); return next })
  }, [])
  const toggleRowReveal = useCallback((index: number): void => setRevealedIndex((prev) => (prev === index ? null : index)), [])
  const hideActiveReveal = useCallback((): void => setRevealedIndex(null), [])

  const handleCheckSelectedBalances = async (): Promise<void> => {
    if (isGeneratorRunning || isCheckingBalances) return
    const ticked = items.filter((i) => selectedIndices.has(i.index)).slice(0, MAX_GENERATE_CHECK_PER_CLICK)
    if (ticked.length === 0) return
    const allowedCount = consumeHourlyChecks(ticked.length)
    setHourlyRemaining(getHourlyChecksRemaining())
    if (allowedCount === 0) { showToast('Hourly limit of 60 balance checks reached'); return }
    const batch = ticked.slice(0, allowedCount)
    setIsCheckingBalances(true)
    try {
      await Promise.all(batch.map(async (item) => {
        const addrKey = item.address.toLowerCase()
        setBalances((prev) => ({
          ...prev,
          [addrKey]: {
            eth: prev[addrKey]?.eth ?? null, usdt: prev[addrKey]?.usdt ?? null, usdc: prev[addrKey]?.usdc ?? null,
            status: prev[addrKey]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking public address via hardened RPC queue...',
            updatedAt: prev[addrKey]?.updatedAt ?? null, isStale: Boolean(prev[addrKey]?.eth), endpointUsed: prev[addrKey]?.endpointUsed ?? null, blockNumber: prev[addrKey]?.blockNumber ?? null,
          },
        }))
        const res = await fetchAddressBalanceQueued({ address: item.address, chain: 'ethereum', customChains, tokens, rpcUrls, prevBalance: resolvedBalances[addrKey] })
        setBalances((prev) => ({ ...prev, [addrKey]: res }))
      }))
      setHourlyRemaining(getHourlyChecksRemaining())
      showToast(`Checked ${batch.length} address(es) via hardened RPC queue`)
    } finally { setIsCheckingBalances(false) }
  }

  const handleCopyRow = useCallback(async (item: GeneratedWalletResult): Promise<void> => {
    await navigator.clipboard.writeText(`${item.address}\t${item.phrase}`)
    setCopiedId(item.index); showToast(`Copied wallet #${item.index} to clipboard`); setTimeout(() => setCopiedId(null), 1500)
  }, [showToast])

  const handleCopyAll = async (): Promise<void> => {
    await navigator.clipboard.writeText(items.map((i) => `${i.index}\t${i.secretType === 'private-key' ? 'RawKey' : 'Seed'}\t${i.address}\t${i.phrase}`).join('\n'))
    setCopiedId('all'); showToast(`Copied all ${items.length} wallets to clipboard`); setTimeout(() => setCopiedId(null), 2000)
  }

  const handleSaveSelected = async (): Promise<void> => {
    const selected = items.filter((i) => selectedIndices.has(i.index))
    if (selected.length === 0) return
    const cleanPrefix = labelPrefix.trim() || 'Batch-Wallet-'
    try {
      for (const item of selected) {
        if (item.secretType === 'private-key') {
          await addWallet({ label: `${cleanPrefix}${item.index}`, chain: 'ethereum', address: item.address, derivationPath: 'key/secp256k1', type: 'key', privateKey: item.phrase })
        } else {
          await addWallet({ label: `${cleanPrefix}${item.index}`, chain: 'ethereum', address: item.address, type: 'seed', seedPhrase: item.phrase })
        }
      }
      showToast(`Saved ${selected.length} wallet(s) to vault (untracked by default)`)
    } catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Error saving to vault') }
  }

  if (items.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center">
        <Sparkles className="w-5 h-5 text-sky-400/80 mx-auto mb-2" />
        <p className="text-xs font-semibold text-slate-200">No batch wallets generated yet</p>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">Select your secret type and run mode above, then click <span className="text-sky-400 font-medium">Start</span> to generate offline BIP-39 phrases or raw private keys.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4 pt-4 border-t border-slate-800 relative">
      {toastMessage && (
        <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-md border border-emerald-500/40 bg-slate-950/95 px-3.5 py-2 text-xs font-medium text-emerald-300 shadow-lg">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span>{toastMessage}</span>
        </div>
      )}
      <BatchGeneratorToolbar
        totalCount={items.length} selectedCount={selectedIndices.size} hasActiveReveal={revealedIndex !== null} copiedId={copiedId}
        isUnlocked={isUnlocked} isGeneratorRunning={isGeneratorRunning} isCheckingBalances={isCheckingBalances}
        hourlyRemaining={hourlyRemaining} onCheckSelectedBalances={() => void handleCheckSelectedBalances()}
        onHideActiveReveal={hideActiveReveal} onCopyAll={() => void handleCopyAll()}
        onExportCsv={() => downloadBatchCsv(items)} onExportTxt={() => downloadBatchTxt(items)}
        onSaveSelected={() => void handleSaveSelected()} onClear={() => { setBalances({}); setSelectedIndices(new Set()); setRevealedIndex(null); onClear() }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-400 bg-rose-950/30 border border-rose-900/60 rounded px-3 py-2">
        <p className="font-medium">Warning: Export files and clipboard copies contain unencrypted plaintext secrets. Balance checks send public addresses only.</p>
        <span className="text-[11px] text-slate-400 font-mono">Auto-clears in 5m idle</span>
      </div>
      <div className="border border-slate-800 rounded-lg bg-slate-950">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] table-fixed text-left text-xs font-mono border-collapse">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3 w-10"><input type="checkbox" aria-label="Select all generated wallets" checked={allSelected} onChange={toggleSelectAll} className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer" /></th>
                <th className="py-2.5 px-3 w-20">Index</th><th className="py-2.5 px-2.5 w-24">Type</th><th className="py-2.5 px-3 w-48">Address</th><th className="py-2.5 px-2.5 w-20 text-right">ETH</th><th className="py-2.5 px-2.5 w-20 text-right">USDT</th><th className="py-2.5 px-2.5 w-20 text-right">USDC</th><th className="py-2.5 px-2.5 w-28">Status</th><th className="py-2.5 px-2.5 w-24">Checked</th><th className="py-2.5 px-3 w-44">Masked Secret</th><th className="py-2.5 px-3 w-36 text-right">Show / Copy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
              {pageItems.map((item) => (
                <BatchResultRow
                  key={item.index} item={item} balance={resolvedBalances[item.address.toLowerCase()]}
                  isSelected={selectedIndices.has(item.index)} isRevealed={revealedIndex === item.index}
                  isCopied={copiedId === item.index} onToggleSelect={toggleRowSelect}
                  onToggleReveal={toggleRowReveal} onHideReveal={hideActiveReveal} onCopy={handleCopyRow}
                />
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t border-slate-800 bg-slate-950 rounded-b-lg text-xs">
          <span className="text-slate-400 font-mono tabular-nums">Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, sortedItems.length)} of {sortedItems.length}</span>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Previous page" disabled={safePage <= 1} onClick={() => { setRevealedIndex(null); setCurrentPage((p) => Math.max(1, p - 1)) }} className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 disabled:opacity-30 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
            <span className="font-mono text-slate-300 tabular-nums">Page {safePage} / {totalPages}</span>
            <button type="button" aria-label="Next page" disabled={safePage >= totalPages} onClick={() => { setRevealedIndex(null); setCurrentPage((p) => Math.min(totalPages, p + 1)) }} className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 disabled:opacity-30 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>
    </div>
  )
}
