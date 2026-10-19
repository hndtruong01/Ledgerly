// components/vault/batch-generator-results.tsx — Memory-only batch results table with masking, copy, export, and save
'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Download, Eye, EyeOff, PlusCircle, Trash2 } from 'lucide-react'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { useWalletStore } from '@/store/wallets'

const IDLE_AUTO_CLEAR_MS = 5 * 60 * 1000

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

  const allSelected = useMemo(
    () => items.length > 0 && selectedIndices.size === items.length,
    [items.length, selectedIndices.size]
  )

  const toggleSelectAll = (): void => {
    if (allSelected) setSelectedIndices(new Set())
    else setSelectedIndices(new Set(items.map((i) => i.index)))
  }

  const toggleRowSelect = (index: number): void => {
    setSelectedIndices((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const toggleRowReveal = (index: number): void => {
    setRevealedIndices((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const handleCopyRow = async (item: GeneratedWalletResult): Promise<void> => {
    await navigator.clipboard.writeText(`${item.address}\t${item.phrase}`)
    setCopiedId(item.index)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const handleCopyAll = async (): Promise<void> => {
    const text = items.map((i) => `${i.index}\t${i.address}\t${i.phrase}`).join('\n')
    await navigator.clipboard.writeText(text)
    setCopiedId('all')
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleExportCsv = (): void => {
    const header = 'Index,Address,SeedPhrase\n'
    const rows = items.map((i) => `${i.index},"${i.address}","${i.phrase}"`).join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `batch-wallets-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportTxt = (): void => {
    const lines = items.map((i) => `#${i.index}\nAddress: ${i.address}\nSeed: ${i.phrase}\n`).join('\n')
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `batch-wallets-${Date.now()}.txt`
    a.click()
    URL.revokeObjectURL(url)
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
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-950 border border-slate-800 rounded-lg">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-200">
            {items.length} Wallets Generated ({selectedIndices.size} selected)
          </span>
          <button
            type="button"
            onClick={() => setShowAllSeeds((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
          >
            {showAllSeeds ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 text-sky-400" />}
            <span>{showAllSeeds ? 'Mask All Seeds' : 'Show All Seeds'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyAll()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
          >
            {copiedId === 'all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedId === 'all' ? 'Copied All' : 'Copy All'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3 h-3 text-sky-400" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportTxt}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3 h-3 text-sky-400" />
            <span>TXT</span>
          </button>
          <button
            type="button"
            disabled={selectedIndices.size === 0 || !isUnlocked}
            onClick={() => void handleSaveSelected()}
            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Save Selected ({selectedIndices.size})</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-400 hover:text-rose-300 border border-rose-900/50 bg-rose-950/20 rounded cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-rose-400 bg-rose-950/30 border border-rose-900/60 rounded px-3 py-2">
        <p className="font-medium">
          Warning: Export files and clipboard copies contain unencrypted plaintext seed phrases. Store securely or delete after use.
        </p>
        <span className="text-[11px] text-slate-400 font-mono">Memory-only · Auto-clears in 5m idle</span>
      </div>

      {saveStatus && <p className="text-xs font-mono text-sky-400">{saveStatus}</p>}

      <div className="overflow-x-auto border border-slate-800 rounded-lg max-h-[500px]">
        <table className="w-full text-left text-xs font-mono border-collapse">
          <thead className="sticky top-0 bg-slate-950 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2.5 px-3 w-10">
                <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="rounded border-slate-700 bg-slate-900 text-sky-500" />
              </th>
              <th className="py-2.5 px-3 w-16">Index</th>
              <th className="py-2.5 px-3">Address</th>
              <th className="py-2.5 px-3">Seed Phrase</th>
              <th className="py-2.5 px-3 text-right w-24">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
            {items.map((item) => {
              const isRevealed = showAllSeeds || revealedIndices.has(item.index)
              const isSelected = selectedIndices.has(item.index)
              return (
                <tr key={item.index} className={`hover:bg-slate-800/40 ${isSelected ? 'bg-sky-950/20' : ''}`}>
                  <td className="py-2.5 px-3">
                    <input type="checkbox" checked={isSelected} onChange={() => toggleRowSelect(item.index)} className="rounded border-slate-700 bg-slate-900 text-sky-500" />
                  </td>
                  <td className="py-2.5 px-3 text-slate-400 font-mono tabular-nums">#{item.index}</td>
                  <td className="py-2.5 px-3 text-sky-400 select-all font-mono">{item.address}</td>
                  <td className="py-2.5 px-3 text-slate-300 font-mono">
                    <div className="flex items-center gap-2">
                      <span className={isRevealed ? 'text-amber-200 select-all' : 'text-slate-600 select-none'}>
                        {isRevealed ? item.phrase : item.phrase.split(' ').map(() => '••••').join(' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleRowReveal(item.index)}
                        className="text-slate-500 hover:text-slate-300 cursor-pointer p-0.5"
                        title={isRevealed ? 'Mask seed' : 'Reveal seed'}
                      >
                        {isRevealed ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 text-slate-400" />}
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleCopyRow(item)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
                    >
                      {copiedId === item.index ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === item.index ? 'Copied' : 'Copy'}</span>
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
