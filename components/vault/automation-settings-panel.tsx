// components/vault/automation-settings-panel.tsx — Settings panel for Link Auto-Start toggle and Results Rolling Buffer Cap (100–20,000, default 10,000, 300MB RAM guard)
'use client'

import React, { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Cpu, PlayCircle, ShieldAlert, Timer } from 'lucide-react'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import {
  BASE_MEMORY_GUARD_MB,
  clampAutostartDelay,
  clampRollingBufferCap,
  computeMemoryGuardThresholdMb,
  DEFAULT_AUTOSTART_DELAY_SECONDS,
  DEFAULT_ROLLING_BUFFER_CAP,
  MAX_AUTOSTART_DELAY_SECONDS,
  MAX_ROLLING_BUFFER_CAP,
  MIN_AUTOSTART_DELAY_SECONDS,
  MIN_ROLLING_BUFFER_CAP,
  readAllowLinkAutostart,
  readAutostartDelay,
  readCurrentHeapUsageMb,
  readRollingBufferCap,
  readStoredPref,
  ROLLING_BUFFER_WARN_SEEN_KEY,
  ROLLING_BUFFER_WARN_THRESHOLD,
  writeStoredPref,
} from '@/lib/autostart-manager'
import { loadAutomationSettings, saveAutomationSettingsRemote } from '@/lib/settings-sync'

const AUTOSTART_DELAY_PRESETS = [3, 5, 10, 30] as const

export const AutomationSettingsPanel = (): React.ReactElement => {
  const [enabled, setEnabled] = useState<boolean>(false)
  const [delaySeconds, setDelaySeconds] = useState<number>(DEFAULT_AUTOSTART_DELAY_SECONDS)
  const [bufferCap, setBufferCap] = useState<number>(DEFAULT_ROLLING_BUFFER_CAP)
  const [pendingHighCap, setPendingHighCap] = useState<number | null>(null)
  const [heapMb, setHeapMb] = useState<number | null>(null)
  const [mounted, setMounted] = useState<boolean>(false)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)

  useEffect(() => {
    setEnabled(readAllowLinkAutostart())
    setDelaySeconds(readAutostartDelay())
    setBufferCap(readRollingBufferCap())
    setHeapMb(readCurrentHeapUsageMb())
    setMounted(true)
    void loadAutomationSettings().then((s) => {
      setEnabled(s.allowLinkAutostart)
      setDelaySeconds(s.autostartDelaySeconds)
      setBufferCap(s.rollingBufferCap)
    })
    const timer = window.setInterval(() => setHeapMb(readCurrentHeapUsageMb()), 3000)
    return () => window.clearInterval(timer)
  }, [])

  const showSaved = (msg: string): void => {
    setSavedNotice(msg)
    setTimeout(() => setSavedNotice(null), 2500)
  }

  const handleToggle = (checked: boolean): void => {
    setEnabled(checked)
    void saveAutomationSettingsRemote({ allowLinkAutostart: checked })
    showSaved(checked ? 'Link auto-start enabled (saved to DB)' : 'Link auto-start disabled (saved to DB)')
  }

  const handleDelayChange = (rawVal: number): void => {
    const clamped = clampAutostartDelay(rawVal)
    setDelaySeconds(clamped)
    void saveAutomationSettingsRemote({ autostartDelaySeconds: clamped })
    showSaved(`Default auto-start delay set to ${clamped}s (saved to DB)`)
  }

  const commitBufferCap = (val: number): void => {
    setBufferCap(val)
    setPendingHighCap(null)
    void saveAutomationSettingsRemote({ rollingBufferCap: val })
    showSaved(`Rolling buffer cap set to ${val.toLocaleString()} rows (saved to DB)`)
  }

  const handleBufferCapChange = (rawVal: number): void => {
    const clamped = clampRollingBufferCap(rawVal)
    const warnSeen = readStoredPref(ROLLING_BUFFER_WARN_SEEN_KEY, false)
    if (clamped > ROLLING_BUFFER_WARN_THRESHOLD && !warnSeen) {
      setPendingHighCap(clamped)
      return
    }
    commitBufferCap(clamped)
  }

  if (!mounted) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="h-24 animate-pulse bg-slate-800/40 rounded" />
      </section>
    )
  }

  const guardThresholdMb = computeMemoryGuardThresholdMb(bufferCap)

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <PlayCircle className="w-5 h-5 text-indigo-400 shrink-0" />
            <h2 className="text-base sm:text-lg font-semibold text-slate-100">Automation &amp; Link Auto-Start</h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Control whether shared or bookmarked URLs containing <code className="text-xs bg-slate-800 text-slate-300 px-1 py-0.5 rounded">autostart=1</code> automatically initiate vanity address or wordlist generation after the countdown toast delay.
          </p>
        </div>

        <label className="relative inline-flex items-center justify-center min-h-[44px] min-w-[44px] cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            aria-label="Enable link auto-start"
            checked={enabled}
            onChange={(e) => handleToggle(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
        </label>
      </div>

      <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-indigo-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100">
              Default Auto-Start Delay ({MIN_AUTOSTART_DELAY_SECONDS}s – {MAX_AUTOSTART_DELAY_SECONDS}s)
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Countdown duration when an <code className="text-xs bg-slate-800 text-slate-300 px-1 py-0.5 rounded">autostart=1</code> link omits <code className="text-xs bg-slate-800 text-slate-300 px-1 py-0.5 rounded">delay</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
            {AUTOSTART_DELAY_PRESETS.map((presetSec) => (
              <button
                key={presetSec}
                type="button"
                onClick={() => handleDelayChange(presetSec)}
                className={`px-2 py-1 text-xs font-mono rounded cursor-pointer transition-colors ${delaySeconds === presetSec ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                {presetSec}s
              </button>
            ))}
          </div>
          <input
            type="number"
            min={MIN_AUTOSTART_DELAY_SECONDS}
            max={MAX_AUTOSTART_DELAY_SECONDS}
            value={delaySeconds}
            onChange={(e) => handleDelayChange(Number(e.target.value))}
            aria-label="Default link auto-start delay seconds"
            className="w-24 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-700 rounded-md text-slate-100 tabular-nums"
          />
        </div>
      </div>

      <SheetRoutingToggle />

      {/* Results Rolling Buffer Cap (Prompt 257: 100 to 20,000, default 10,000, proportional 300MB RAM guard) */}
      <div className="pt-4 border-t border-slate-800/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100">
                Results Rolling Buffer Cap ({MIN_ROLLING_BUFFER_CAP.toLocaleString()} – {MAX_ROLLING_BUFFER_CAP.toLocaleString()})
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Maximum in-memory rows retained by Wordlist &amp; Vanity generators before older unticked rows roll off.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 tabular-nums">
              Heap: <strong className="text-sky-300">{heapMb !== null ? `${heapMb} MB` : 'N/A'}</strong> · Guard:{' '}
              <strong className="text-amber-300">{guardThresholdMb} MB</strong> (of {BASE_MEMORY_GUARD_MB} MB base)
            </span>

            <input
              type="number"
              min={MIN_ROLLING_BUFFER_CAP}
              max={MAX_ROLLING_BUFFER_CAP}
              step={100}
              value={bufferCap}
              onChange={(e) => handleBufferCapChange(Number(e.target.value))}
              aria-label="Results rolling buffer cap"
              className="w-28 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-700 rounded-md text-slate-100"
            />
          </div>
        </div>

        {pendingHighCap !== null && (
          <div
            role="alertdialog"
            aria-label="High rolling buffer cap warning"
            className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-amber-500/50 bg-amber-950/30 text-xs text-amber-200"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Higher values increase crash risk on low-memory devices.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  writeStoredPref(ROLLING_BUFFER_WARN_SEEN_KEY, true)
                  commitBufferCap(pendingHighCap)
                }}
                className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-semibold cursor-pointer"
              >
                Confirm ({pendingHighCap.toLocaleString()})
              </button>
              <button
                type="button"
                onClick={() => setPendingHighCap(null)}
                className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-400">
          {enabled ? (
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> Allowed: Link autostart starts automatically after cancellable countdown toast
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-400/90 font-medium">
              <ShieldAlert className="w-4 h-4 shrink-0" /> Blocked: Auto-start URLs display a blocked banner with a link to Settings
            </span>
          )}
        </div>
        {savedNotice && <span className="text-emerald-400 font-mono">{savedNotice}</span>}
      </div>
    </section>
  )
}
