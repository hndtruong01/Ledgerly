// components/vault/batch-target-alert.tsx — Visual alert banner for matched target addresses
'use client'

import React, { useState } from 'react'
import { BellRing, Check, Copy, Save, X } from 'lucide-react'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'

export interface BatchTargetAlertProps {
  matchedItems: GeneratedWalletResult[]
  savedDirectory: Array<{ address: string; label: string }>
  savedIndices: Set<number>
  failedIndices: Set<number>
  onDismiss: () => void
  onSaveMatch: (m: GeneratedWalletResult, labelBase: string) => void
}

export const BatchTargetAlert = ({
  matchedItems,
  savedDirectory,
  savedIndices,
  failedIndices,
  onDismiss,
  onSaveMatch,
}: BatchTargetAlertProps): React.ReactElement | null => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)

  if (matchedItems.length === 0) return null

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-lg border-2 border-emerald-400 bg-emerald-950/80 p-4 shadow-lg space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
          <BellRing className="w-5 h-5 text-emerald-400 animate-bounce shrink-0" />
          <span>TARGET ADDRESS MATCH ALERT! ({matchedItems.length} matched)</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-emerald-200 hover:text-white bg-emerald-900/70 rounded border border-emerald-600/60 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Dismiss</span>
        </button>
      </div>

      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
        {matchedItems.map((m) => {
          const meta = savedDirectory.find(
            (d) => d.address.toLowerCase() === m.address.toLowerCase(),
          )
          const isSaved = savedIndices.has(m.index)
          const isFailed = failedIndices.has(m.index)
          return (
            <div
              key={m.index}
              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-slate-950/90 border border-emerald-500/50 text-xs font-mono"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                    #{m.index}
                  </span>
                  <span className="text-white font-semibold">
                    {meta?.label ?? 'My Target Address'}
                  </span>
                </div>
                <div className="text-sky-300 break-all">{m.address}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`${m.address}\t${m.phrase}`)
                    setCopiedIdx(m.index)
                    setTimeout(() => setCopiedIdx(null), 1500)
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                >
                  {copiedIdx === m.index ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedIdx === m.index
                      ? 'Copied'
                      : m.secretType === 'private-key'
                        ? 'Copy Address + Key'
                        : 'Copy Address + Seed'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isSaved}
                  onClick={() => onSaveMatch(m, meta?.label ?? String(m.index))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded disabled:opacity-50 font-semibold cursor-pointer ${
                    isFailed
                      ? 'bg-rose-500 hover:bg-rose-400 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaved ? 'Saved' : isFailed ? 'Not saved, retry' : 'Save to Wallets'}</span>
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
