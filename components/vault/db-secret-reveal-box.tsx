// components/vault/db-secret-reveal-box.tsx — Origin-aware secret box (MongoDB or Sheet) displaying full monospace wrapped key/seed with Copy and origin badge
'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Database, FileSpreadsheet, Loader2 } from 'lucide-react'
import { getCachedBatchSecret, storeBatchSecretInMemory } from '@/lib/secret-batch-client'
import { resolveWalletStorageOrigin, revealRemoteSecretByOrigin } from '@/lib/sheets/wallet-origin'
import { readStorageBackendMode } from '@/lib/storage-backend'
import type { WalletStorageOrigin } from '@/types/wallet'

export interface DbSecretRevealBoxProps {
  walletId: string
  address?: string
  storageOrigin?: WalletStorageOrigin
  label?: string
  onClose?: () => void
}

type DbRevealStatus = 'loading' | 'loaded' | 'not-found'

export const DbSecretRevealBox = ({
  walletId,
  address,
  storageOrigin,
  label = 'Stored Secret',
  onClose,
}: DbSecretRevealBoxProps): React.ReactElement => {
  const [status, setStatus] = useState<DbRevealStatus>('loading')
  const [remoteKey, setRemoteKey] = useState<string | null>(null)
  const [resolvedOrigin, setResolvedOrigin] = useState<WalletStorageOrigin | undefined>(() =>
    resolveWalletStorageOrigin({ walletId, address, storageOrigin }),
  )
  const [copied, setCopied] = useState<boolean>(false)

  useEffect(() => {
    let active = true
    const knownOrigin = resolveWalletStorageOrigin({ walletId, address, storageOrigin })
    setResolvedOrigin(knownOrigin)
    setCopied(false)

    const cached = getCachedBatchSecret(walletId, address)
    if (cached && (!knownOrigin || cached.origin === knownOrigin)) {
      setRemoteKey(cached.secret)
      if (cached.origin) setResolvedOrigin(cached.origin)
      setStatus('loaded')
      return () => {
        active = false
      }
    }

    setStatus('loading')
    setRemoteKey(null)
    void revealRemoteSecretByOrigin({
      walletId,
      address,
      storageOrigin: knownOrigin,
      activeMode: readStorageBackendMode('wallets'),
    }).then((res) => {
      if (!active) return
      const cleanSecret = res?.response.secret.trim() ?? ''
      if (!res || !cleanSecret) {
        setRemoteKey(null)
        setStatus('not-found')
        return
      }
      storeBatchSecretInMemory(
        { walletId: res.response.walletId, type: res.response.type, secret: cleanSecret, origin: res.origin },
        address,
      )
      setResolvedOrigin(res.origin)
      setRemoteKey(cleanSecret)
      setStatus('loaded')
    })
    return () => {
      active = false
      setRemoteKey(null)
    }
  }, [walletId, address, storageOrigin])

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

  return (
    <div className="w-full rounded-md border border-slate-800 bg-slate-950 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <span>{label}</span>
          {resolvedOrigin === 'sheet' ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-950/70 text-emerald-300 border border-emerald-500/40">
              <FileSpreadsheet className="w-2.5 h-2.5 text-emerald-400" />
              <span>In Sheet</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-950/70 text-emerald-300 border border-emerald-500/40">
              <Database className="w-2.5 h-2.5 text-emerald-400" />
              <span>In database</span>
            </span>
          )}
        </div>
        <div className="inline-flex items-center gap-1.5">
          {status === 'loaded' && remoteKey && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-0.5 text-[11px] font-medium text-slate-300 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
      </div>
      {status === 'loading' && (
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400 py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          <span>Loading secret…</span>
        </div>
      )}
      {status === 'not-found' && (
        <div className="px-2.5 py-1.5 rounded border border-slate-800 bg-slate-900/90 text-xs font-mono text-slate-400">
          No secret stored
        </div>
      )}
      {status === 'loaded' && remoteKey && (
        <div className="font-mono text-xs text-amber-200 break-all whitespace-pre-wrap bg-slate-900/95 border border-slate-800 rounded px-2.5 py-2">
          {remoteKey}
        </div>
      )}
    </div>
  )
}
