// components/vault/batch-activity-log.tsx — Collapsible Wordlist Live Activity Log with ⚙ menu (Effects, Show seeds, Hide now)
'use client'

import { useEffect, useRef, useState } from 'react'
import { Activity, ChevronDown, ChevronRight, Eye, EyeOff, Pause, Play, Settings, ShieldOff, Sparkles, Trash2 } from 'lucide-react'
import { useBatchTicker, type BatchTickerLine } from '@/components/vault/use-batch-ticker'
import type { BatchGeneratorStatus } from '@/components/vault/wordlist-controls-card'
import {
  buildTickerSecretText,
  MASKED_SEED_PLACEHOLDER,
  readStoredBooleanPref,
  STATIC_ADDRESS_PLACEHOLDER,
  STATIC_INDEX_PLACEHOLDER,
  STATIC_SECRET_PLACEHOLDER,
  WORDLIST_LOG_EFFECTS_STORAGE_KEY,
  WORDLIST_LOG_HISTORY_STORAGE_KEY,
  WORDLIST_SHOW_SEEDS_STORAGE_KEY,
  writeStoredBooleanPref,
} from '@/lib/wordlist-ticker'

export { WORDLIST_LOG_EFFECTS_STORAGE_KEY, WORDLIST_LOG_HISTORY_STORAGE_KEY, WORDLIST_SHOW_SEEDS_STORAGE_KEY }
export type BatchActivityLogLine = BatchTickerLine

export interface BatchActivityLogProps {
  status: BatchGeneratorStatus
  lines: BatchActivityLogLine[]
  isLogPaused: boolean
  showSeeds: boolean
  onToggleShowSeeds: () => void
  onHideNow: () => void
  onTogglePauseLog: () => void
  onClearLog: () => void
}

export const BatchActivityLog = ({
  status, lines, isLogPaused, showSeeds, onToggleShowSeeds, onHideNow, onTogglePauseLog, onClearLog,
}: BatchActivityLogProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(false)
  const [gearOpen, setGearOpen] = useState<boolean>(false)
  const [showHistory, setShowHistory] = useState<boolean>(() => readStoredBooleanPref(WORDLIST_LOG_HISTORY_STORAGE_KEY, false))
  const gearRef = useRef<HTMLDivElement | null>(null)
  const isRunning = status === 'Running'

  const { effectsEnabled, isEffectsPaused, isEffectsActive, indexNodeRef, addressNodeRef, secretNodeRef, handleToggleEffects } = useBatchTicker({
    isRunning, isLogPaused, showSeeds, lines, onHideNow,
  })

  useEffect(() => {
    if (!gearOpen) return
    const onOutside = (e: MouseEvent): void => {
      if (gearRef.current && e.target instanceof Node && !gearRef.current.contains(e.target)) setGearOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [gearOpen])

  const initialSample = isRunning ? (lines[0] ?? null) : null
  const initialIndexText = initialSample ? `#${initialSample.index}` : STATIC_INDEX_PLACEHOLDER
  const initialAddressText = initialSample ? initialSample.derivedAddress : STATIC_ADDRESS_PLACEHOLDER
  const initialSecretText = initialSample ? buildTickerSecretText(initialSample.seedPhrase ?? null, showSeeds, true, true) : STATIC_SECRET_PLACEHOLDER

  return (
    <div className="bg-slate-950/70 border border-slate-800 rounded-lg">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((p) => !p)} className="inline-flex items-center gap-2 text-left cursor-pointer">
          {expanded ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
          <Activity className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-200">Live Log</span>
          {lines.length > 0 && <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-900 border border-slate-800 text-slate-300">{lines.length}</span>}
          {effectsEnabled && isEffectsPaused && <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-950/80 border border-amber-500/40 text-amber-300">Paused</span>}
        </button>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={onTogglePauseLog} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded cursor-pointer">
            {isLogPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3 text-amber-400" />}
            <span>{isLogPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button type="button" disabled={lines.length === 0} onClick={onClearLog} className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-300 bg-slate-900 border border-slate-800 disabled:opacity-40 rounded cursor-pointer">
            <Trash2 className="w-3 h-3" /><span>Clear</span>
          </button>
          <div ref={gearRef} className="relative">
            <button type="button" aria-label="Live log settings" aria-expanded={gearOpen} onClick={() => setGearOpen((o) => !o)} className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-300 hover:text-white bg-slate-900 border border-slate-800 rounded cursor-pointer">
              <Settings className="w-3.5 h-3.5" /><span>⚙</span>
            </button>
            {gearOpen && (
              <div className="absolute right-0 mt-1.5 w-60 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2.5 space-y-2 text-xs">
                <button type="button" role="switch" aria-checked={isEffectsActive} onClick={handleToggleEffects} className="w-full flex items-center justify-between px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 text-emerald-400" /><span>Effects</span></span>
                  <span className="font-mono text-[10px] text-slate-300">{!effectsEnabled ? 'OFF' : isEffectsPaused ? 'PAUSED' : 'ON'}</span>
                </button>
                <button type="button" role="switch" aria-checked={showSeeds} onClick={onToggleShowSeeds} className="w-full flex items-center justify-between px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5">{showSeeds ? <Eye className="w-3.5 h-3.5 text-amber-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}<span>Show seeds</span></span>
                  <span className="font-mono text-[10px] text-slate-300">{showSeeds ? 'ON' : 'OFF'}</span>
                </button>
                <button type="button" disabled={!showSeeds} onClick={() => { onHideNow(); setGearOpen(false) }} className="w-full flex items-center justify-between px-2 py-1.5 rounded bg-rose-950/60 border border-rose-500/40 text-rose-200 disabled:opacity-40 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5"><ShieldOff className="w-3.5 h-3.5 text-rose-400" /><span>Hide now</span></span>
                  <kbd className="font-mono text-[10px] text-rose-300">Ctrl+Shift+H</kbd>
                </button>
                <label className="flex items-center justify-between px-2 py-1 text-slate-300 cursor-pointer">
                  <span>Recent samples list</span>
                  <input type="checkbox" checked={showHistory} onChange={(e) => { setShowHistory(e.target.checked); writeStoredBooleanPref(WORDLIST_LOG_HISTORY_STORAGE_KEY, e.target.checked) }} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                </label>
              </div>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-3.5 pt-2 border-t border-slate-800/80 space-y-2.5">
          <div aria-label="Live single-row ticker" className={`px-3 py-2 rounded-md border font-mono text-xs flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 overflow-x-auto ${isRunning && isEffectsActive ? 'bg-emerald-950/25 border-emerald-500/40' : 'bg-slate-950 border-slate-800'}`}>
            <span ref={indexNodeRef} className="text-sky-300 font-semibold tabular-nums shrink-0 min-w-[4rem]">{initialIndexText}</span>
            <span ref={addressNodeRef} className={`font-semibold tracking-tight shrink-0 truncate max-w-full ${isRunning && initialSample ? 'text-emerald-300' : 'text-slate-400'}`}>{initialAddressText}</span>
            <span ref={secretNodeRef} className={`flex-1 min-w-0 w-full sm:w-auto sm:min-w-[12rem] truncate ${isRunning && initialSample && showSeeds ? 'text-amber-200' : 'text-slate-500 select-none'}`}>{initialSecretText}</span>
          </div>

          {showHistory && (
            <div className="rounded-md border border-slate-800 bg-slate-950 overflow-hidden max-h-52 overflow-y-auto divide-y divide-slate-900 font-mono text-xs">
              {lines.length === 0 ? (
                <div className="h-16 flex items-center justify-center text-slate-500 px-3">No samples yet. Press Start to stream live entries.</div>
              ) : (
                lines.map((line, idx) => {
                  const isValid = line.checksumStatus === 'valid', visiblePhrase = showSeeds && line.seedPhrase ? line.seedPhrase : null
                  return (
                    <div key={line.id} className={`h-8 px-3 flex items-center gap-2 overflow-hidden ${idx === 0 ? 'bg-sky-950/25' : ''}`}>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{line.timeText}</span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0 w-10">#{line.index}</span>
                      <span className="shrink-0 text-slate-200">{line.derivedAddress}</span>
                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded shrink-0 ${isValid ? 'bg-emerald-950/70 border border-emerald-600/50 text-emerald-300' : 'bg-rose-950/70 border border-rose-600/50 text-rose-300'}`}>{isValid ? 'Valid' : 'Invalid'}</span>
                      <span className={`flex-1 min-w-0 truncate ${visiblePhrase ? 'text-amber-200' : 'text-slate-600 select-none'}`}>{visiblePhrase ?? MASKED_SEED_PLACEHOLDER}</span>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
