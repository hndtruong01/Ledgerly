// components/layout/header-version-popover.tsx — Compact header version tag with visibility/manual update detection, amber Update badge, and unsafe-reload confirmation
'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, Check, Copy, RefreshCw, RotateCw } from 'lucide-react'
import { useUpdateDetection } from '@/hooks/use-update-detection'
import { getRuntimeGuardServerSnapshot, getRuntimeGuardSnapshot, subscribeRuntimeGuard } from '@/lib/app-runtime-guard'
import { formatBuildTimeVietnam, formatVersionCopyText, formatVersionTagLabel } from '@/lib/app-version'
import { evaluateReloadSafety } from '@/lib/update-detection'

export const HeaderVersionPopover = (): React.ReactElement => {
  const { localInfo, comparison, hasUpdate, checking, statusMessage, checkNow } = useUpdateDetection()
  const guard = useSyncExternalStore(subscribeRuntimeGuard, getRuntimeGuardSnapshot, getRuntimeGuardServerSnapshot)
  const safety = evaluateReloadSafety(guard)

  const [open, setOpen] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)
  const [confirmingReload, setConfirmingReload] = useState<boolean>(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!open) { setConfirmingReload(false); return }
    const onOutside = (e: MouseEvent): void => {
      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) setOpen(false)
    }
    const onEscape = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onOutside)
    window.addEventListener('keydown', onEscape)
    return () => { document.removeEventListener('mousedown', onOutside); window.removeEventListener('keydown', onEscape) }
  }, [open])

  useEffect(() => () => { if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current) }, [])

  const tagLabel = formatVersionTagLabel(localInfo)
  const vnBuildTime = formatBuildTimeVietnam(localInfo.buildTime)

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(formatVersionCopyText(localInfo))
      setCopied(true)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
    } catch { setCopied(false) }
  }

  const handleReloadClick = (): void => {
    if (safety.needsConfirmation) { setConfirmingReload(true); return }
    window.location.reload()
  }

  return (
    <div ref={containerRef} className="relative min-w-0 shrink">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={hasUpdate ? `Update available for ${tagLabel}` : `Build version ${tagLabel}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-mono rounded-md border transition-colors max-w-[78px] sm:max-w-none truncate whitespace-nowrap cursor-pointer ${
          hasUpdate
            ? 'border-amber-500/60 bg-amber-950/50 text-amber-200 hover:bg-amber-900/60'
            : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-slate-100'
        }`}
      >
        {hasUpdate && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />}
        <span className="truncate">{hasUpdate ? 'Update' : tagLabel}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Build version details"
          className="wallets-popover-enter absolute left-0 mt-1.5 w-76 max-w-[calc(100vw-1.5rem)] rounded-lg border border-slate-700 bg-slate-900 p-3.5 shadow-2xl z-50 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div>
              <div className="font-semibold text-slate-100">Build Version</div>
              <div className="font-mono text-[11px] text-sky-300">v{localInfo.version}</div>
            </div>
            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0">
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {hasUpdate && comparison.bannerText && (
            <div className="p-2.5 rounded-md border border-amber-500/50 bg-amber-950/35 space-y-2">
              <div className="text-[11px] font-medium text-amber-200">{comparison.bannerText}</div>
              {confirmingReload && safety.warningMessage ? (
                <div className="space-y-2 rounded border border-rose-500/40 bg-rose-950/40 p-2">
                  <p className="text-[11px] text-rose-200 flex items-start gap-1.5 leading-snug">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{safety.warningMessage}</span>
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setConfirmingReload(false)} className="flex-1 py-1 rounded border border-slate-700 bg-slate-950 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer">
                      Cancel
                    </button>
                    <button type="button" onClick={() => window.location.reload()} className="flex-1 py-1 rounded bg-rose-500 text-slate-950 font-semibold text-[11px] hover:bg-rose-400 cursor-pointer">
                      Reload anyway
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={handleReloadClick} className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold text-xs hover:bg-amber-300 cursor-pointer">
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Reload</span>
                </button>
              )}
            </div>
          )}

          <dl className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Version</dt><dd className="font-mono text-slate-200">v{localInfo.version}</dd></div>
            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Short SHA</dt><dd className="font-mono text-slate-200">{localInfo.sha}</dd></div>
            <div className="flex items-center justify-between gap-2"><dt className="text-slate-400">Build time (VN)</dt><dd className="font-mono text-slate-200 text-right">{vnBuildTime}</dd></div>
          </dl>

          <div className="pt-1 border-t border-slate-800 space-y-1.5">
            <button type="button" disabled={checking} onClick={() => void checkNow()} className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-950 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer">
              <RefreshCw className={`w-3 h-3 text-sky-400 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Checking...' : 'Check for updates'}</span>
            </button>
            {statusMessage && <p className="text-[11px] text-slate-400 text-center">{statusMessage}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
