// components/vault/vanity-search-header.tsx — Top Vanity bar with one Workers slider (Light, Balanced, Max), Storage chip showing Sheet queue, and ⚙ Settings menu
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Cloud, CloudOff, Coins, Database, FileSpreadsheet, Gauge, RefreshCw, RotateCcw, Settings, Sparkles } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import { VanityOddsModeToggle } from '@/components/vault/vanity-odds-display'
import { getFailedSheetActivityCount, getSheetActivityLog, subscribeSheetActivity } from '@/lib/sheets/activity-reconcile'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { readSaveResultsToSheet, subscribeSaveResultsToSheet } from '@/lib/storage-backend/routing'
import { MAX_VANITY_WORKERS, MIN_VANITY_WORKERS } from '@/lib/vanity'
import type { VanitySyncStatus } from '@/lib/vanity-presets'

export interface VanitySearchHeaderProps {
  chainMode: 'evm' | 'base58'; onChangeChainMode: (mode: 'evm' | 'base58') => void
  workerCount: number; onChangeWorkerCount: (count: number) => void
  vanitySyncState: VanitySyncStatus; onSyncMongo: () => void
  status: 'idle' | 'running' | 'stopped' | 'error'; base58Running?: boolean
  bulkProgress: BulkSaveProgress | null; savedCount?: number
  measuredSpeed: number; isBenchmarking: boolean
  onRunBenchmark: () => void; onResetCounters: () => void; onResetNewPattern: () => void
}

const WORKER_PRESETS: ReadonlyArray<{ label: 'Light' | 'Balanced' | 'Max'; count: number }> = [
  { label: 'Light', count: 2 }, { label: 'Balanced', count: 4 }, { label: 'Max', count: MAX_VANITY_WORKERS },
]

export const VanitySearchHeader = ({
  chainMode, onChangeChainMode, workerCount, onChangeWorkerCount,
  vanitySyncState, onSyncMongo, status, base58Running = false, bulkProgress, savedCount = 0,
  measuredSpeed, isBenchmarking, onRunBenchmark, onResetCounters, onResetNewPattern,
}: VanitySearchHeaderProps): React.ReactElement => {
  const isSearchActive = status === 'running' || base58Running
  const [saveToSheet, setSaveToSheet] = useState<boolean>(true)
  const [sheetFailed, setSheetFailed] = useState<number>(0)
  const [sheetTotalCalls, setSheetTotalCalls] = useState<number>(0)
  const [storageOpen, setStorageOpen] = useState<boolean>(false)
  const [gearOpen, setGearOpen] = useState<boolean>(false)
  const storageRef = useRef<HTMLDivElement | null>(null)
  const gearRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setSaveToSheet(readSaveResultsToSheet())
    setSheetFailed(getFailedSheetActivityCount())
    setSheetTotalCalls(getSheetActivityLog().length)
    const unsubRoute = subscribeSaveResultsToSheet(() => setSaveToSheet(readSaveResultsToSheet()))
    const unsubAct = subscribeSheetActivity(() => {
      setSheetFailed(getFailedSheetActivityCount())
      setSheetTotalCalls(getSheetActivityLog().length)
    })
    return () => { unsubRoute(); unsubAct() }
  }, [])

  useEffect(() => {
    if (!storageOpen && !gearOpen) return
    const onOutside = (e: MouseEvent): void => {
      if (storageRef.current && e.target instanceof Node && !storageRef.current.contains(e.target)) setStorageOpen(false)
      if (gearRef.current && e.target instanceof Node && !gearRef.current.contains(e.target)) setGearOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [storageOpen, gearOpen])

  const inFlight = bulkProgress !== null && bulkProgress.processed < bulkProgress.total
  const queueLabel = inFlight ? `Queue ${bulkProgress.processed}/${bulkProgress.total}` : sheetFailed > 0 ? `Queue · ${sheetFailed} err` : savedCount > 0 ? `Queue · ${savedCount} ack` : `Queue idle (${sheetTotalCalls})`

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-lg border border-slate-800 bg-slate-900/75">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
          <button type="button" onClick={() => onChangeChainMode('evm')} className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'evm' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Sparkles className="w-3.5 h-3.5 inline mr-1" />EVM Hex (0x)</button>
          <button type="button" onClick={() => onChangeChainMode('base58')} className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'base58' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Coins className="w-3.5 h-3.5 inline mr-1" />BTC / SOL / TRX / SUI / APT</button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono">
          <span>Workers: <strong className="text-sky-300">{workerCount}</strong></span>
          <input type="range" aria-label="Global worker count slider" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} step={1} value={workerCount} onChange={(e) => onChangeWorkerCount(Number(e.target.value))} className="w-24 accent-sky-400 cursor-pointer" />
          <div role="group" aria-label="Worker presets" className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
            {WORKER_PRESETS.map((p) => (
              <button key={p.label} type="button" onClick={() => onChangeWorkerCount(p.count)} className={`px-2 py-0.5 text-[11px] font-sans rounded cursor-pointer transition-colors ${workerCount === p.count ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>{p.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
        <div ref={storageRef} className="relative">
          <button type="button" onClick={() => setStorageOpen((o) => !o)} aria-expanded={storageOpen} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border cursor-pointer ${saveToSheet ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
            {saveToSheet ? <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" /> : <Database className="w-3.5 h-3.5 text-sky-400" />}
            <span>{saveToSheet ? 'Sheet' : 'MongoDB'}</span>
            <span className="text-slate-500">·</span>
            <span className={sheetFailed > 0 ? 'text-rose-300 font-semibold' : inFlight ? 'text-amber-300' : 'text-slate-300'}>{queueLabel}</span>
          </button>
          {storageOpen && (
            <div className="absolute right-0 mt-1.5 w-80 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-sans font-semibold text-slate-100">Storage &amp; Sheet Queue</span>
                <button type="button" onClick={onSyncMongo} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:text-white cursor-pointer">
                  {vanitySyncState === 'offline' ? <CloudOff className="w-3 h-3" /> : <Cloud className="w-3 h-3 text-emerald-400" />}
                  <RefreshCw className="w-3 h-3" /><span>{vanitySyncState === 'synced' ? 'Synced' : 'Sync'}</span>
                </button>
              </div>
              <SheetRoutingToggle compact />
              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800">
                <span>Confirmed in run: <strong className="text-emerald-300">{savedCount}</strong></span>
                <span>Sheet calls: <strong className="text-slate-200">{sheetTotalCalls}</strong> ({sheetFailed} err)</span>
              </div>
            </div>
          )}
        </div>

        <button type="button" disabled={base58Running} title={base58Running ? 'Stop active Base58 search first' : 'Stop active search and clear patterns, Address plan, counters, logs & on-screen results (keeps saved Vault wallets & presets)'} onClick={onResetNewPattern} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 font-sans font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
          <RotateCcw className="w-3.5 h-3.5" /><span>New Run (Clear)</span>
        </button>

        <span className="inline-flex items-center gap-1.5 text-slate-300">
          {isSearchActive && <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sky-400 motion-safe:animate-pulse" />}
          <span><strong className={isSearchActive ? 'text-sky-400' : 'text-slate-400'}>{isSearchActive ? 'RUNNING' : status.toUpperCase()}</strong></span>
        </span>

        <div ref={gearRef} className="relative">
          <button type="button" onClick={() => setGearOpen((o) => !o)} aria-label="Vanity settings menu" aria-expanded={gearOpen} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white cursor-pointer">
            <Settings className="w-3.5 h-3.5" /><span>⚙</span>
          </button>
          {gearOpen && (
            <div className="absolute right-0 mt-1.5 w-72 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs font-sans">
              <div className="font-semibold text-slate-200 border-b border-slate-800 pb-1.5">Search Preferences</div>
              <VanityOddsModeToggle compact />
              <div className="pt-1 border-t border-slate-800 flex items-center justify-between">
                <span className="text-slate-400 text-[11px]">Speed: <strong className="font-mono text-sky-300">{measuredSpeed.toLocaleString()}/s</strong></span>
                <button type="button" disabled={status === 'running' || isBenchmarking} onClick={onRunBenchmark} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-slate-950 border border-slate-700 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Gauge className="w-3 h-3" /><span>{isBenchmarking ? 'Benchmarking…' : '3s Benchmark'}</span></button>
              </div>
              <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2">
                <button type="button" onClick={() => { onResetCounters(); setGearOpen(false) }} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Reset Counters</span></button>
                <Eip8117ToggleButton compact />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
