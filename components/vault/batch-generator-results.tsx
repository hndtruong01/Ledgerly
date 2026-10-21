// components/vault/batch-generator-results.tsx — Virtualized 25-row paginated batch results table
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { downloadBatchCsv, downloadBatchTxt } from '@/lib/batch-export'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { BatchResultRow } from '@/components/vault/batch-generator-row'
import { BatchGeneratorToolbar } from '@/components/vault/batch-generator-toolbar'
import { useWalletStore } from '@/store/wallets'

const IDLE_AUTO_CLEAR_MS = 5 * 60 * 1000
const PAGE_SIZE = 25

export interface BatchGeneratorResultsProps {
  items: GeneratedWalletResult[]
  onClear: () => void
}

export const BatchGeneratorResults = ({
  items,
  onClear,
}: BatchGeneratorResultsProps): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)

  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set())
  const [showAllSeeds, setShowAllSeeds] = useState<boolean>(false)
  const [revealedIndices, setRevealedIndices] = useState<Set<number>>(new Set())
  const [copiedId, setCopiedId] = useState<number | 'all' | null>(null)
  const [saveStatus, setSaveStatus] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState<number>(1)

  useEffect(() => {
    let timer = setTimeout(() => onClear(), IDLE_AUTO_CLEAR_MS)
    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(() => onClear(), IDLE_AUTO_CLEAR_MS)
    }
    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'touchstart']
    for (const ev of events) window.addEventListener(ev, resetTimer, { passive: true })
    return () => {
      clearTimeout(timer)
      for (const ev of events) window.removeEventListener(ev, resetTimer)
    }
  }, [onClear])

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)

  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return items.slice(start, start + PAGE_SIZE)
  }, [items, safePage])

  const allSelected = useMemo(
    () => items.length > 0 && selectedIndices.size === items.length,
    [items.length, selectedIndices.size]
  )

  const toggleSelectAll = (): void => {
    if (allSelected) setSelectedIndices(new Set())
    else setSelectedIndices(new Set(items.map((i) => i.index)))
  }

  const toggleRowSelect = useCallback((index: number): void => {
    setSelectedIndices((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const toggleRowReveal = useCallback((index: number): void => {
    setRevealedIndices((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const handleCopyRow = useCallback(async (item: GeneratedWalletResult): Promise<void> => {
    await navigator.clipboard.writeText(`${item.address}\t${item.phrase}`)
    setCopiedId(item.index)
    setTimeout(() => setCopiedId(null), 1500)
  }, [])

  const handleCopyAll = async (): Promise<void> => {
    const text = items.map((i) => `${i.index}\t${i.address}\t${i.phrase}`).join('\n')
    await navigator.clipboard.writeText(text)
    setCopiedId('all')
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleExportCsv = (): void => {
    downloadBatchCsv(items)
  }

  const handleExportTxt = (): void => {
    downloadBatchTxt(items)
  }

  const handleSaveSelected = async (): Promise<void> => {
    const selected = items.filter((i) => selectedIndices.has(i.index))
    if (selected.length === 0) return
    setSaveStatus(`Saving ${selected.length} wallets...`)
    try {
      for (const item of selected) {
        await addWallet({
          label: `Batch Wallet #${item.index}`,
          chain: 'ethereum',
          address: item.address,
          seedPhrase: item.phrase,
        })
      }
      setSaveStatus(`Saved ${selected.length} wallets to vault!`)
      setTimeout(() => setSaveStatus(null), 3000)
    } catch (err: unknown) {
      setSaveStatus(err instanceof Error ? err.message : 'Error saving to vault')
    }
  }

  if (items.length === 0) return <></>

  return (
    <div className="space-y-4 pt-4 border-t border-slate-800">
      <BatchGeneratorToolbar
        totalCount={items.length}
        selectedCount={selectedIndices.size}
        showAllSeeds={showAllSeeds}
        copiedId={copiedId}
        isUnlocked={isUnlocked}
        onToggleShowAllSeeds={() => setShowAllSeeds((p) => !p)}
        onCopyAll={() => void handleCopyAll()}
        onExportCsv={handleExportCsv}
        onExportTxt={handleExportTxt}
        onSaveSelected={() => void handleSaveSelected()}
        onClear={onClear}
      />

      <div className="flex items-center justify-between text-xs text-rose-400 bg-rose-950/30 border border-rose-900/60 rounded px-3 py-2">
        <p className="font-medium">
          Warning: Export files and clipboard copies contain unencrypted plaintext seed phrases.
        </p>
        <span className="text-[11px] text-slate-400 font-mono">Auto-clears in 5m idle</span>
      </div>

      {saveStatus && <p className="text-xs font-mono text-sky-400">{saveStatus}</p>}

      <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950">
        <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
          <table className="w-full text-left text-xs font-mono border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-950 text-slate-400 border-b border-slate-800 shadow-sm">
              <tr>
                <th className="py-2.5 px-3 w-10">
                  <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer" />
                </th>
                <th className="py-2.5 px-3 w-16">Index</th>
                <th className="py-2.5 px-3">Address</th>
                <th className="py-2.5 px-3">Seed Phrase</th>
                <th className="py-2.5 px-3 text-right w-24">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
              {pageItems.map((item) => (
                <BatchResultRow
                  key={item.index}
                  item={item}
                  isSelected={selectedIndices.has(item.index)}
                  isRevealed={showAllSeeds || revealedIndices.has(item.index)}
                  isCopied={copiedId === item.index}
                  onToggleSelect={toggleRowSelect}
                  onToggleReveal={toggleRowReveal}
                  onCopy={handleCopyRow}
                />
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-800 bg-slate-950 text-xs">
          <span className="text-slate-400 font-mono">
            Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, items.length)} of {items.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 disabled:opacity-30 hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-slate-300">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 disabled:opacity-30 hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
