// components/vault/vanity-search-header.tsx — Top Vanity bar with one Workers slider (Light, Balanced, Max), Storage chip showing Sheet queue, and ⚙ Settings menu
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Cloud, CloudOff, Coins, Database, FileSpreadsheet, Gauge, RefreshCw, RotateCcw, Settings, Sparkles } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import { VanityOddsModeToggle } from '@/components/vault/vanity-odds-display'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { getFailedSheetActivityCount, getSheetActivityLog, subscribeSheetActivity } from '@/lib/sheets/activity-reconcile'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { readSaveResultsToSheet, subscribeSaveResultsToSheet } from '@/lib/storage-backend/routing'
import { MAX_VANITY_WORKERS, MIN_VANITY_WORKERS } from '@/lib/vanity'
import { resolvePhoneWorkerCap, type PhoneWorkerCapResult } from '@/lib/vanity-perf-mode'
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
  const [phoneCap, setPhoneCap] = useState<PhoneWorkerCapResult>(() => resolvePhoneWorkerCap(false, 1024, MAX_VANITY_WORKERS, MAX_VANITY_WORKERS))
  const appliedPhoneInitRef = useRef<boolean>(false)
  const workerCountRef = useRef<number>(workerCount)
  const onChangeWorkerCountRef = useRef(onChangeWorkerCount)
  workerCountRef.current = workerCount
  onChangeWorkerCountRef.current = onChangeWorkerCount
  const storageRef = useRef<HTMLDivElement | null>(null)
  const gearRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const updatePhoneCap = (): void => {
      const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
      const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4
      const nextCap = resolvePhoneWorkerCap(coarse, window.innerWidth, cores, MAX_VANITY_WORKERS)
      setPhoneCap(nextCap)
      if (!appliedPhoneInitRef.current) {
        appliedPhoneInitRef.current = true
        if (nextCap.isPhone && workerCountRef.current > nextCap.cap) {
          onChangeWorkerCountRef.current(nextCap.balancedDefault)
        }
      } else if (nextCap.isPhone && workerCountRef.current > nextCap.cap) {
        onChangeWorkerCountRef.current(nextCap.cap)
      }
    }
    updatePhoneCap()
    window.addEventListener('resize', updatePhoneCap)
    return () => window.removeEventListener('resize', updatePhoneCap)
  }, [])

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

  useMobileLayer({
    open: storageOpen || gearOpen,
    onClose: () => { setStorageOpen(false); setGearOpen(false) },
    layerRefs: [storageRef, gearRef],
  })

  const inFlight = bulkProgress !== null && bulkProgress.processed < bulkProgress.total
  const queueLabel = inFlight ? `Queue ${bulkProgress.processed}/${bulkProgress.total}` : sheetFailed > 0 ? `Queue · ${sheetFailed} err` : savedCount > 0 ? `Queue · ${savedCount} ack` : `Queue idle (${sheetTotalCalls})`

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-lg border border-slate-800 bg-slate-900/75">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
        <div className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
          <button type="button" onClick={() => onChangeChainMode('evm')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'evm' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Sparkles className="w-3.5 h-3.5 inline mr-1" />EVM Hex (0x)</button>
          <button type="button" onClick={() => onChangeChainMode('base58')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'base58' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Coins className="w-3.5 h-3.5 inline mr-1" />BTC / SOL / TRX / SUI / APT</button>
        </div>

        <div className="flex flex-col gap-1 max-w-full">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono max-w-full">
            <span>Workers: <strong className="text-sky-300">{workerCount}</strong></span>
            <input type="range" aria-label="Global worker count slider" min={MIN_VANITY_WORKERS} max={phoneCap.cap} step={1} value={Math.min(workerCount, phoneCap.cap)} onChange={(e) => onChangeWorkerCount(Math.min(phoneCap.cap, Number(e.target.value)))} className="w-24 max-w-full accent-sky-400 cursor-pointer" />
            <div role="group" aria-label="Worker presets" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
              {WORKER_PRESETS.map((p) => {
                const targetCount = p.label === 'Max' ? phoneCap.cap : Math.min(p.count, phoneCap.cap)
                return (
                  <button key={p.label} type="button" onClick={() => onChangeWorkerCount(targetCount)} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-[11px] font-sans rounded cursor-pointer transition-colors ${workerCount === targetCount ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>{p.label}</button>
                )
              })}
            </div>
          </div>
          {phoneCap.isCapped && phoneCap.note && (
            <span data-testid="phone-worker-cap-note" className="text-[11px] font-mono text-amber-300">{phoneCap.note}</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums max-w-full">
        <div ref={storageRef} className="relative max-w-full">
          <button type="button" onClick={() => setStorageOpen((o) => !o)} aria-expanded={storageOpen} className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 max-w-full px-2.5 py-1 rounded border cursor-pointer ${saveToSheet ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
            {saveToSheet ? <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
            <span className="shrink-0">{saveToSheet ? 'Sheet' : 'MongoDB'}</span>
            <span className="text-slate-500 shrink-0">·</span>
            <span className={`truncate ${sheetFailed > 0 ? 'text-rose-300 font-semibold' : inFlight ? 'text-amber-300' : 'text-slate-300'}`}>{queueLabel}</span>
          </button>
          {storageOpen && (
            <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-80 max-w-[calc(100vw-1.5rem)] z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <span className="font-sans font-semibold text-slate-100">Storage &amp; Sheet Queue</span>
                <button type="button" onClick={onSyncMongo} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:text-white cursor-pointer shrink-0">
                  {vanitySyncState === 'offline' ? <CloudOff className="w-3 h-3" /> : <Cloud className="w-3 h-3 text-emerald-400" />}
                  <RefreshCw className="w-3 h-3" /><span>{vanitySyncState === 'synced' ? 'Synced' : 'Sync'}</span>
                </button>
              </div>
              <SheetRoutingToggle compact />
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-slate-800">
                <span>Confirmed in run: <strong className="text-emerald-300">{savedCount}</strong></span>
                <span>Sheet calls: <strong className="text-slate-200">{sheetTotalCalls}</strong> ({sheetFailed} err)</span>
              </div>
            </div>
          )}
        </div>

        <button type="button" disabled={base58Running} title={base58Running ? 'Stop active Base58 search first' : 'Stop active search and clear patterns, Address plan, counters, logs & on-screen results (keeps saved Vault wallets & presets)'} onClick={onResetNewPattern} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 font-sans font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" /><span>New Run (Clear)</span>
        </button>

        <span className="inline-flex items-center gap-1.5 text-slate-300">
          {isSearchActive && <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sky-400 motion-safe:animate-pulse" />}
          <span><strong className={isSearchActive ? 'text-sky-400' : 'text-slate-400'}>{isSearchActive ? 'RUNNING' : status.toUpperCase()}</strong></span>
        </span>

        <div ref={gearRef} className="relative">
          <button type="button" onClick={() => setGearOpen((o) => !o)} aria-label="Vanity settings menu" aria-expanded={gearOpen} className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white cursor-pointer">
            <Settings className="w-3.5 h-3.5" /><span>⚙</span>
          </button>
          {gearOpen && (
            <div className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:max-h-[75vh] max-sm:overflow-y-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-72 max-w-[calc(100vw-1.5rem)] z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs font-sans">
              <div className="font-semibold text-slate-200 border-b border-slate-800 pb-1.5">Search Preferences</div>
              <VanityOddsModeToggle compact />
              <div className="pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400 text-[11px]">Speed: <strong className="font-mono text-sky-300">{measuredSpeed.toLocaleString()}/s</strong></span>
                <button type="button" disabled={status === 'running' || isBenchmarking} onClick={onRunBenchmark} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] rounded bg-slate-950 border border-slate-700 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Gauge className="w-3 h-3" /><span>{isBenchmarking ? 'Benchmarking…' : '3s Benchmark'}</span></button>
              </div>
              <div className="pt-1 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={() => { onResetCounters(); setGearOpen(false) }} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] rounded bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3 h-3" /><span>Reset Counters</span></button>
                <Eip8117ToggleButton compact />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
