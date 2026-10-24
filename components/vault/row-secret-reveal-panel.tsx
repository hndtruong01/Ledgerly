// components/vault/row-secret-reveal-panel.tsx — Row-attached full-width secret reveal panel with Copy and 15s countdown bar
'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, EyeOff, ShieldAlert } from 'lucide-react'

const REVEAL_DURATION_MS = 15_000
const TICK_INTERVAL_MS = 100

export interface RowSecretRevealPanelProps {
  colSpan: number
  secret: string
  label?: string
  onClose: () => void
}

export const RowSecretRevealPanel = ({
  colSpan,
  secret,
  label = 'Revealed Secret (In-Memory Only)',
  onClose,
}: RowSecretRevealPanelProps): React.ReactElement => {
  const [remainingMs, setRemainingMs] = useState<number>(REVEAL_DURATION_MS)
  const [copied, setCopied] = useState<boolean>(false)
  const onCloseRef = useRef<() => void>(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const startedAt = Date.now()
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt
      const next = Math.max(0, REVEAL_DURATION_MS - elapsed)
      setRemainingMs(next)
      if (next <= 0) {
        clearInterval(interval)
        onCloseRef.current()
      }
    }, TICK_INTERVAL_MS)

    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        onCloseRef.current()
      }
    }
    const handlePageHide = (): void => {
      onCloseRef.current()
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', handlePageHide)

    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [secret])

  const handleCopySecret = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const secondsLeft = Math.max(1, Math.ceil(remainingMs / 1000))
  const progressPct = Math.max(0, Math.min(100, (remainingMs / REVEAL_DURATION_MS) * 100))

  return (
    <tr className="bg-slate-950/95 border-b border-amber-500/30">
      <td colSpan={colSpan} className="p-3 w-full max-w-full">
        <div className="w-full max-w-full rounded-md border border-amber-500/40 bg-slate-950 p-3 space-y-2 shadow-inner">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{label}</span>
              <span className="font-mono text-[11px] text-amber-400/90 tabular-nums">
                · Auto-hides in {secondsLeft}s
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopySecret()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Hide</span>
              </button>
            </div>
          </div>

          <div className="w-full max-w-full font-mono text-xs text-amber-200 bg-slate-900/95 border border-amber-500/30 rounded px-3 py-2 select-all [overflow-wrap:anywhere] break-all">
            {secret}
          </div>

          <div
            role="progressbar"
            aria-label="Secret reveal countdown"
            aria-valuemin={0}
            aria-valuemax={15}
            aria-valuenow={secondsLeft}
            className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800"
          >
            <div
              className="h-full bg-amber-400 transition-[width] duration-100 ease-linear motion-reduce:transition-none"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </td>
    </tr>
  )
}
