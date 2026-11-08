// components/vault/db-secret-reveal-box.tsx — Ephemeral 15s database secret reveal with masked field, Copy, and in-memory local key comparison
'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, CheckCircle2, Copy, Database, Eye, EyeOff, Loader2, ShieldAlert, XCircle } from 'lucide-react'
import { sheetRevealSecret } from '@/lib/sheets/client'
import { getStorageBackend, readStorageBackendMode } from '@/lib/storage-backend'
import { useWalletStore } from '@/store/wallets'

const REVEAL_DURATION_MS = 15_000
const TICK_INTERVAL_MS = 100

export interface DbSecretRevealBoxProps {
  walletId: string
  label?: string
  onClose: () => void
}

type DbRevealStatus = 'loading' | 'loaded' | 'not-found'
type LocalMatchState = 'matches' | 'mismatch' | 'no-local'

const normalizeSecretValue = (val: string): string => {
  const trimmed = val.trim()
  return /^(0x)?[0-9a-fA-F]{64}$/.test(trimmed) ? trimmed.toLowerCase().replace(/^0x/, '') : trimmed
}

const compareWithLocalInMemory = (walletId: string, remoteSecret: string): LocalMatchState => {
  const localPayload = useWalletStore.getState().revealSecret(walletId)
  if (!localPayload) return 'no-local'
  const rawList = [localPayload.privateKey, localPayload.wif, localPayload.seedPhrase, localPayload.secret]
  const candidates = rawList.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  if (candidates.length === 0) return 'no-local'
  const target = normalizeSecretValue(remoteSecret)
  return candidates.some((c) => normalizeSecretValue(c) === target) ? 'matches' : 'mismatch'
}

export const DbSecretRevealBox = ({
  walletId,
  label = 'Database Secret',
  onClose,
}: DbSecretRevealBoxProps): React.ReactElement => {
  const [status, setStatus] = useState<DbRevealStatus>('loading')
  const [remoteKey, setRemoteKey] = useState<string | null>(null)
  const [matchState, setMatchState] = useState<LocalMatchState>('no-local')
  const [isMasked, setIsMasked] = useState<boolean>(true)
  const [copied, setCopied] = useState<boolean>(false)
  const [remainingMs, setRemainingMs] = useState<number>(REVEAL_DURATION_MS)
  const onCloseRef = useRef<() => void>(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    let active = true
    setStatus('loading'); setRemoteKey(null); setIsMasked(true); setCopied(false); setRemainingMs(REVEAL_DURATION_MS)
    const revealPromise = readStorageBackendMode('wallets') === 'sheet' ? sheetRevealSecret(walletId) : getStorageBackend('wallets').revealSecret(walletId)
    void revealPromise.then((res) => {
      if (!active) return
      const cleanSecret = res?.secret?.trim() ?? ''
      if (!res || !cleanSecret) { setRemoteKey(null); setStatus('not-found'); return }
      setMatchState(compareWithLocalInMemory(walletId, cleanSecret))
      setRemoteKey(cleanSecret)
      setStatus('loaded')
    })
    return () => { active = false; setRemoteKey(null) }
  }, [walletId])

  useEffect(() => {
    if (status !== 'loaded' || !remoteKey) return
    const startedAt = Date.now()
    const interval = window.setInterval(() => {
      const next = Math.max(0, REVEAL_DURATION_MS - (Date.now() - startedAt))
      setRemainingMs(next)
      if (next <= 0) {
        window.clearInterval(interval)
        setRemoteKey(null)
        onCloseRef.current()
      }
    }, TICK_INTERVAL_MS)

    const closeOnHide = (): void => {
      if (document.visibilityState === 'hidden') {
        setRemoteKey(null)
        onCloseRef.current()
      }
    }
    const closeOnUnload = (): void => {
      setRemoteKey(null)
      onCloseRef.current()
    }

    document.addEventListener('visibilitychange', closeOnHide)
    window.addEventListener('pagehide', closeOnUnload)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', closeOnHide)
      window.removeEventListener('pagehide', closeOnUnload)
    }
  }, [status, remoteKey])

  const handleCopy = async (): Promise<void> => {
    if (!remoteKey) return
    try {
      await navigator.clipboard.writeText(remoteKey)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const secondsLeft = Math.max(1, Math.ceil(remainingMs / 1000))
  const progressPct = Math.max(0, Math.min(100, (remainingMs / REVEAL_DURATION_MS) * 100))
  const matchBadgeClass =
    matchState === 'matches'
      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
      : matchState === 'mismatch'
        ? 'bg-rose-950/80 text-rose-300 border-rose-500/40'
        : 'bg-slate-900 text-slate-400 border-slate-700'
  const matchBadgeLabel =
    matchState === 'matches'
      ? 'Matches local key'
      : matchState === 'mismatch'
        ? 'Matches local key: No'
        : 'Matches local key: No local key'

  return (
    <div className="w-full rounded-md border border-sky-500/40 bg-slate-950 p-3 space-y-2 shadow-inner">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
          <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{label}</span>
          {status === 'loaded' && (
            <span className="font-mono text-[11px] text-sky-400/90 tabular-nums">· Auto-hides in {secondsLeft}s</span>
          )}
        </div>

        <div className="inline-flex flex-wrap items-center gap-1.5">
          {status === 'loaded' && (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${matchBadgeClass}`}>
              {matchState === 'matches' ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              ) : matchState === 'mismatch' ? (
                <XCircle className="w-3 h-3 text-rose-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-3 h-3 text-slate-400 shrink-0" />
              )}
              <span>{matchBadgeLabel}</span>
            </span>
          )}
          {status === 'loaded' && remoteKey && (
            <>
              <button
                type="button"
                onClick={() => setIsMasked((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded cursor-pointer"
              >
                {isMasked ? <Eye className="w-3.5 h-3.5 text-sky-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                <span>{isMasked ? 'Unmask' : 'Mask'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setRemoteKey(null)
              onClose()
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
            <span>Hide</span>
          </button>
        </div>
      </div>

      {status === 'loading' && (
        <div className="flex items-center gap-2 text-xs font-mono text-slate-300 py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          <span>Fetching key from database…</span>
        </div>
      )}

      {status === 'not-found' && (
        <div className="px-3 py-2 rounded border border-slate-800 bg-slate-900/90 text-xs font-mono text-slate-400">
          Not in database
        </div>
      )}

      {status === 'loaded' && remoteKey && (
        <>
          <input
            type={isMasked ? 'password' : 'text'}
            readOnly
            value={remoteKey}
            aria-label="Revealed key from database"
            className="w-full font-mono text-xs text-sky-200 bg-slate-900/95 border border-sky-500/30 rounded px-3 py-2 focus:outline-none"
          />
          <div
            role="progressbar"
            aria-label="Database secret reveal countdown"
            aria-valuemin={0}
            aria-valuemax={15}
            aria-valuenow={secondsLeft}
            className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800"
          >
            <div
              className="h-full bg-sky-400 transition-[width] duration-100 ease-linear motion-reduce:transition-none"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </>
      )}
    </div>
  )
}
