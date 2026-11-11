// components/vault/sheet-routing-toggle.tsx — Global toggle "Save Vanity/Wordlist results to Sheet" (default ON) with direct Google Sheet link
'use client'

import React, { useEffect, useState } from 'react'
import { Database, ExternalLink, FileSpreadsheet } from 'lucide-react'
import { SheetErrorToastHost } from '@/components/vault/sheet-activity-reconcile-panel'
import { loadAutomationSettings, saveAutomationSettingsRemote } from '@/lib/settings-sync'
import { checkSheetPingStatus, getInMemorySheetSyncState } from '@/lib/sheets/wallets-sync'
import {
  readSaveResultsToSheet,
  subscribeSaveResultsToSheet,
} from '@/lib/storage-backend/routing'

export interface SheetRoutingToggleProps {
  compact?: boolean
  disabled?: boolean
}

export const SheetRoutingToggle = ({
  compact = false,
  disabled = false,
}: SheetRoutingToggleProps): React.ReactElement => {
  const [saveToSheet, setSaveToSheet] = useState<boolean>(true)
  const [mounted, setMounted] = useState<boolean>(false)
  const [overviewUrl, setOverviewUrl] = useState<string | null>(() => getInMemorySheetSyncState().overviewUrl)
  const [todayUrl, setTodayUrl] = useState<string | null>(null)
  const [todayDate, setTodayDate] = useState<string | null>(null)

  useEffect(() => {
    setSaveToSheet(readSaveResultsToSheet())
    setMounted(true)
    void loadAutomationSettings().then((s) => setSaveToSheet(s.saveResultsToSheet))
    void checkSheetPingStatus().then((res) => {
      if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
      if (res.todayUrl) setTodayUrl(res.todayUrl)
      if (res.todayDate) setTodayDate(res.todayDate)
    })
    return subscribeSaveResultsToSheet(() => setSaveToSheet(readSaveResultsToSheet()))
  }, [])

  const handleToggle = (checked: boolean): void => {
    if (disabled) return
    setSaveToSheet(checked)
    void saveAutomationSettingsRemote({ saveResultsToSheet: checked })
  }

  const primaryUrl = todayUrl ?? overviewUrl
  const primaryLabel = todayDate && primaryUrl === todayUrl ? `Sheet (${todayDate})` : 'Open Google Sheet'
  const showSeparateOverview = Boolean(overviewUrl && todayUrl && overviewUrl !== todayUrl)

  if (compact) {
    return (
      <div className="inline-flex flex-wrap items-center gap-2">
        <SheetErrorToastHost />
        <label
          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border text-xs font-mono select-none ${
            disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
          } ${saveToSheet ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300' : 'border-slate-700 bg-slate-900 text-slate-300'}`}
          title="When ON, Vanity and Wordlist results save to Google Sheets. When OFF, they fall back to MongoDB. Import, Recover, Manual, Derive, and Safe wallet always save to MongoDB."
        >
          <input type="checkbox" checked={mounted ? saveToSheet : true} disabled={disabled} onChange={(e) => handleToggle(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-emerald-500" />
          {saveToSheet ? <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          <span>Save Vanity/Wordlist results to Sheet</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-950/80 text-[10px] font-semibold">{saveToSheet ? 'ON (Sheet)' : 'OFF (MongoDB)'}</span>
        </label>
        {primaryUrl && (
          <a href={primaryUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50 hover:text-sky-100 text-xs font-mono" title="Open today's / latest Google Sheet storing Vanity & Wordlist data">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{primaryLabel}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        )}
        {showSeparateOverview && overviewUrl && (
          <a href={overviewUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white text-xs font-mono" title="Open Overview Google Sheet">
            <span>Overview</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        )}
      </div>
    )
  }

  return (
    <div className="pt-4 border-t border-slate-800/80 flex items-start justify-between gap-4">
      <SheetErrorToastHost />
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">Save Vanity/Wordlist results to Sheet</h3>
          <span className={`px-2 py-0.5 rounded text-[11px] font-mono ${saveToSheet ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300' : 'bg-slate-800 text-slate-300'}`}>
            {saveToSheet ? 'ON → Sheet' : 'OFF → MongoDB'}
          </span>
          {primaryUrl && (
            <a href={primaryUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-300 hover:text-sky-100 text-[11px] font-mono">
              <span>{primaryLabel}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {showSeparateOverview && overviewUrl && (
            <a href={overviewUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white text-[11px] font-mono">
              <span>Overview</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        <p className="text-xs text-slate-400 max-w-2xl">
          Fixed routing rule: <strong>Vanity</strong> and <strong>Wordlist</strong> save to Google Sheets when enabled (or fall back to MongoDB when OFF).{' '}
          <strong>Import</strong>, <strong>Recover</strong>, <strong>Manual</strong>, <strong>Derive</strong>, and <strong>Safe wallet</strong> always save to MongoDB. Keys stay in RAM until the store confirms, with Retry.
        </p>
      </div>
      <label className="relative inline-flex items-center justify-center min-h-[44px] min-w-[44px] cursor-pointer select-none shrink-0">
        <input type="checkbox" aria-label="Save Vanity/Wordlist results to Sheet" checked={mounted ? saveToSheet : true} disabled={disabled} onChange={(e) => handleToggle(e.target.checked)} className="sr-only peer" />
        <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
      </label>
    </div>
  )
}
