// components/vault/automation-settings-panel.tsx — Settings panel for Link Auto-Start permission toggle
'use client'

import React, { useState, useEffect } from 'react'
import { PlayCircle, ShieldAlert, CheckCircle2 } from 'lucide-react'
import { readAllowLinkAutostart, writeAllowLinkAutostart } from '@/lib/autostart-manager'

export const AutomationSettingsPanel = (): React.ReactElement => {
  const [enabled, setEnabled] = useState<boolean>(false)
  const [mounted, setMounted] = useState<boolean>(false)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)

  useEffect(() => {
    setEnabled(readAllowLinkAutostart())
    setMounted(true)
  }, [])

  const handleToggle = (checked: boolean): void => {
    setEnabled(checked)
    writeAllowLinkAutostart(checked)
    setSavedNotice(checked ? 'Link auto-start enabled' : 'Link auto-start disabled')
    setTimeout(() => setSavedNotice(null), 2500)
  }

  if (!mounted) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="h-20 animate-pulse bg-slate-800/40 rounded" />
      </section>
    )
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <PlayCircle className="w-5 h-5 text-indigo-400" />
            <h2 className="text-lg font-semibold text-slate-100">Automation & Link Auto-Start</h2>
          </div>
          <p className="text-sm text-slate-400 max-w-2xl">
            Control whether shared or bookmarked URLs containing <code className="text-xs bg-slate-800 text-slate-300 px-1 py-0.5 rounded">autostart=1</code> can initiate vanity address or wordlist generation. For security, auto-start is disabled by default.
          </p>
        </div>

        <label className="relative inline-flex items-center cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => handleToggle(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
        </label>
      </div>

      <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2 text-slate-400">
          {enabled ? (
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4" /> Allowed: Link autostart and save=1 queries are active
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-400/90 font-medium">
              <ShieldAlert className="w-4 h-4" /> Blocked: Auto-start URLs will display an unblock banner
            </span>
          )}
        </div>
        {savedNotice && (
          <span className="text-emerald-400 animate-in fade-in duration-200">
            {savedNotice}
          </span>
        )}
      </div>
    </section>
  )
}
