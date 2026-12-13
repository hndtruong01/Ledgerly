// components/ui/url-state-bar.tsx — Shared "Loaded from link" banner and Copy link button with >1500 char warning
'use client'

import { useState } from 'react'
import { AlertTriangle, Check, Link2, Timer, X } from 'lucide-react'
import { writeAllowLinkAutostart } from '@/lib/autostart-manager'
import { saveAutomationSettingsRemote } from '@/lib/settings-sync'

interface LoadedFromLinkBannerProps {
  visible: boolean
  appliedParts: string[]
  ignoredParts: string[]
  onDismiss: () => void
}

export const LoadedFromLinkBanner = ({
  visible,
  appliedParts,
  ignoredParts,
  onDismiss,
}: LoadedFromLinkBannerProps): React.ReactElement | null => {
  if (!visible || (appliedParts.length === 0 && ignoredParts.length === 0)) return null

  return (
    <div className="p-3 rounded-lg border border-sky-500/40 bg-sky-950/25 flex items-start justify-between gap-3 text-xs">
      <div className="space-y-1">
        <div className="font-semibold text-sky-300 flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Loaded from link</span>
        </div>
        {appliedParts.length > 0 && (
          <p className="text-slate-300">
            <span className="text-slate-400 font-medium">Applied: </span>
            <code className="font-mono text-emerald-300">{appliedParts.join(', ')}</code>
          </p>
        )}
        {ignoredParts.length > 0 && (
          <p className="text-amber-200">
            <span className="text-amber-400 font-medium">Ignored / Clamped: </span>
            <code className="font-mono text-amber-300">{ignoredParts.join(', ')}</code>
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss loaded from link banner"
        onClick={onDismiss}
        className="p-1 text-slate-400 hover:text-slate-200 rounded hover:bg-slate-800 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

interface CopyLinkButtonProps {
  shareUrl: string
  label?: string
  showAutostartCopy?: boolean
}

export const CopyLinkButton = ({
  shareUrl,
  label = 'Copy link',
  showAutostartCopy = false,
}: CopyLinkButtonProps): React.ReactElement => {
  const [copied, setCopied] = useState<boolean>(false)
  const [copiedAuto, setCopiedAuto] = useState<boolean>(false)
  const [autoDelay, setAutoDelay] = useState<number>(3)
  const isTooLong = shareUrl.length > 1500

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const handleCopyAutostart = async (): Promise<void> => {
    try {
      writeAllowLinkAutostart(true)
      void saveAutomationSettingsRemote({ allowLinkAutostart: true })
      const sep = shareUrl.includes('?') ? '&' : '?'
      const urlWithAuto = `${shareUrl}${sep}autostart=1&delay=${autoDelay}`
      await navigator.clipboard.writeText(urlWithAuto)
      setCopiedAuto(true)
      setTimeout(() => setCopiedAuto(false), 1800)
    } catch {
      setCopiedAuto(false)
    }
  }

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <button
        type="button"
        onClick={() => void handleCopy()}
        title={shareUrl}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-400" />
        ) : (
          <Link2 className="w-3.5 h-3.5 text-sky-400" />
        )}
        <span>{copied ? 'Copied link!' : label}</span>
      </button>

      {showAutostartCopy && (
        <div className="inline-flex items-center rounded-md border border-emerald-700/60 bg-emerald-950/30 overflow-hidden">
          <button
            type="button"
            onClick={() => void handleCopyAutostart()}
            title="Copy link that auto-starts after countdown without confirmation"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-900/40 transition-colors cursor-pointer"
          >
            {copiedAuto ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Timer className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{copiedAuto ? 'Copied Auto-Start!' : `Copy Auto-Start (${autoDelay}s)`}</span>
          </button>
          <select
            aria-label="Auto-start countdown delay in seconds"
            value={autoDelay}
            onChange={(e) => setAutoDelay(Number(e.target.value) || 3)}
            className="px-1.5 py-1.5 text-base sm:text-[11px] font-mono bg-slate-950/90 border-l border-emerald-700/50 text-emerald-200 focus:outline-none cursor-pointer"
          >
            {[1, 3, 5, 10, 30].map((s) => (
              <option key={s} value={s}>{s}s</option>
            ))}
          </select>
        </div>
      )}

      {isTooLong && (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-500/40 bg-amber-950/30 text-[11px] text-amber-300">
          <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
          <span>Warning: Link length ({shareUrl.length} chars) exceeds 1500 characters</span>
        </span>
      )}
    </div>
  )
}
