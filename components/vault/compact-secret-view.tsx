// components/vault/compact-secret-view.tsx — In-place shortened secret display with 15-second auto-hide reveal toggle and copy
'use client'

import React, { useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'

export interface CompactSecretViewProps {
  secret: string
  secretType?: 'private-key' | 'seed' | 'key'
  isRevealed?: boolean
  onToggleReveal?: () => void
  onHide?: () => void
  autoHideSeconds?: number
  className?: string
}

export const formatShortenedSecret = (secret: string, isRawKey: boolean): { head: string; tail: string } => {
  if (isRawKey || secret.startsWith('0x')) {
    const clean = secret.startsWith('0x') ? secret.slice(2) : secret
    return { head: `0x${clean.slice(0, 4)}`, tail: clean.slice(-4) }
  }
  const words = secret.trim().split(/\s+/)
  if (words.length > 2) {
    return { head: words[0], tail: words[words.length - 1] }
  }
  return { head: secret.slice(0, 4), tail: secret.slice(-4) }
}

export const CompactSecretView = ({
  secret,
  secretType = 'key',
  isRevealed: controlledRevealed,
  onToggleReveal: controlledToggleReveal,
  onHide,
  autoHideSeconds = 15,
  className = '',
}: CompactSecretViewProps): React.ReactElement => {
  const [internalRevealed, setInternalRevealed] = useState<boolean>(false)
  const [secondsLeft, setSecondsLeft] = useState<number>(autoHideSeconds)
  const [copied, setCopied] = useState<boolean>(false)

  const isControlled = typeof controlledRevealed === 'boolean'
  const isRevealed = isControlled ? controlledRevealed : internalRevealed
  const isRawKey = secretType === 'key' || secretType === 'private-key' || secret.startsWith('0x')
  const shortened = formatShortenedSecret(secret, isRawKey)

  useEffect(() => {
    if (!isRevealed) {
      setSecondsLeft(autoHideSeconds)
      return
    }
    setSecondsLeft(autoHideSeconds)
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval)
          if (isControlled) onHide?.()
          else setInternalRevealed(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [isRevealed, autoHideSeconds, isControlled, onHide])

  const handleToggle = (): void => {
    if (isControlled) {
      controlledToggleReveal?.()
    } else {
      setInternalRevealed((p) => !p)
    }
  }

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className={`inline-flex items-center gap-1.5 max-w-full font-mono text-xs ${className}`}>
      {isRevealed ? (
        <span
          title="Click to copy full secret (auto-hides in 15s)"
          className="text-amber-300 text-[11px] font-semibold break-all select-all bg-amber-950/40 px-1 py-0.5 rounded border border-amber-500/40"
        >
          {secret}
        </span>
      ) : (
        <span className="text-amber-300/80 text-[11px] select-all">
          <span>{shortened.head}</span>
          <span className="text-slate-500 select-none">…</span>
          <span>{shortened.tail}</span>
        </span>
      )}

      {isRevealed && (
        <span className="text-[10px] text-amber-400 font-mono tabular-nums shrink-0">
          ({secondsLeft}s)
        </span>
      )}

      <button
        type="button"
        onClick={handleToggle}
        title={isRevealed ? 'Hide secret' : `Reveal secret (${autoHideSeconds}s)`}
        className={`p-1 text-[10px] rounded border shrink-0 cursor-pointer transition-colors ${
          isRevealed
            ? 'bg-amber-950/80 border-amber-500/60 text-amber-200'
            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-amber-300 hover:bg-slate-800'
        }`}
      >
        {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
      </button>

      <button
        type="button"
        onClick={() => void handleCopy()}
        title="Copy secret"
        className="p-1 text-[10px] text-amber-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 shrink-0 cursor-pointer"
      >
        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      </button>
    </div>
  )
}
