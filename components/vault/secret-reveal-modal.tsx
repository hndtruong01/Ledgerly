// components/vault/secret-reveal-modal.tsx — Ephemeral 15-second auto-hiding mnemonic reveal control
'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'

const REVEAL_DURATION_SECONDS = 15

export interface EphemeralSecretRevealProps {
  onResolveSecret: () => string | null
  disabled?: boolean
  buttonLabel?: string
  secretLabel?: string
}

export const EphemeralSecretReveal = ({
  onResolveSecret,
  disabled = false,
  buttonLabel = 'Reveal',
  secretLabel = 'Ephemeral Mnemonic',
}: EphemeralSecretRevealProps): React.ReactElement => {
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number>(0)
  const [copied, setCopied] = useState<boolean>(false)
  const [unavailable, setUnavailable] = useState<boolean>(false)

  useEffect(() => {
    if (!revealedSecret || secondsLeft <= 0) {
      return
    }

    const timerId: ReturnType<typeof setInterval> = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRevealedSecret(null)
          setCopied(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        setRevealedSecret(null)
        setSecondsLeft(0)
        setCopied(false)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(timerId)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [revealedSecret, secondsLeft])

  const handleReveal = (): void => {
    if (revealedSecret) {
      setRevealedSecret(null)
      setSecondsLeft(0)
      setCopied(false)
      return
    }

    const secret: string | null = onResolveSecret()
    if (!secret) {
      setUnavailable(true)
      setTimeout(() => setUnavailable(false), 3000)
      return
    }

    setUnavailable(false)
    setRevealedSecret(secret)
    setSecondsLeft(REVEAL_DURATION_SECONDS)
  }

  const handleCopy = async (): Promise<void> => {
    if (!revealedSecret) {
      return
    }
    try {
      await navigator.clipboard.writeText(revealedSecret)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={handleReveal}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {revealedSecret ? (
            <>
              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
              <span className="tabular-nums font-mono">
                Hide ({secondsLeft}s)
              </span>
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>{buttonLabel}</span>
            </>
          )}
        </button>
      </div>

      {unavailable && (
        <p className="text-xs text-amber-400">
          Secret not in memory (cleared after reload or purge).
        </p>
      )}

      {revealedSecret && (
        <div className="w-full max-w-xl p-3 rounded-md bg-slate-950 border border-amber-500/40 text-left">
          <div className="flex items-center justify-between gap-4 mb-1.5 text-xs text-slate-400">
            <span>
              {secretLabel} · Auto-hides in{' '}
              <strong className="text-amber-400 font-mono tabular-nums">
                {secondsLeft}s
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                void handleCopy()
              }}
              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
          <p className="font-mono text-xs text-amber-200 break-words select-all leading-relaxed">
            {revealedSecret}
          </p>
        </div>
      )}
    </div>
  )
}
