// components/vault/partial-key-recovery-match-card.tsx — Address-only match card with live save state, manual Save/Retry, and 15s ephemeral reveal
'use client'

import React, { useState } from 'react'
import { AlertCircle, Check, CheckCircle2, Copy, RefreshCw, Save } from 'lucide-react'
import { CompactAddressView } from '@/components/vault/compact-address-view'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
import type { RecoveryMatchSaveState } from '@/lib/partial-key-recovery'

export interface PartialKeyMatchItem {
  readonly id: string
  readonly address: string
  readonly shardIndex: number
  readonly index: string
  readonly saveState: RecoveryMatchSaveState
  readonly saveError?: string
}

export interface PartialKeyRecoveryMatchCardProps {
  readonly match: PartialKeyMatchItem
  readonly onResolveSecret: (matchId: string) => string | null
  readonly onSaveMatch?: (matchId: string) => void
}

const STATUS_STYLE: Record<RecoveryMatchSaveState, { text: string; colorClass: string }> = {
  saved: { text: 'Saved to Vault', colorClass: 'text-emerald-300' },
  saving: { text: 'Saving…', colorClass: 'text-sky-300' },
  'not-saved': { text: 'Not saved (in memory only)', colorClass: 'text-amber-300' },
  'not-synced': { text: 'Not synced', colorClass: 'text-rose-400' },
}

export const PartialKeyRecoveryMatchCard = ({
  match,
  onResolveSecret,
  onSaveMatch,
}: PartialKeyRecoveryMatchCardProps): React.ReactElement => {
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const st = STATUS_STYLE[match.saveState]

  const handleCopyAddress = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(match.address)
      setCopiedAddr(true)
      window.setTimeout(() => setCopiedAddr(false), 1500)
    } catch {
      setCopiedAddr(false)
    }
  }

  return (
    <article className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-950/15 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <CompactAddressView address={match.address} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(match.saveState === 'not-saved' || match.saveState === 'not-synced') && onSaveMatch && (
            <button
              type="button"
              onClick={() => onSaveMatch(match.id)}
              className={`min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded border text-xs font-mono cursor-pointer whitespace-nowrap shrink-0 ${
                match.saveState === 'not-synced'
                  ? 'border-rose-500/50 bg-rose-950/40 text-rose-200 hover:bg-rose-900/40'
                  : 'border-sky-500/50 bg-sky-950/40 text-sky-200 hover:bg-sky-900/40'
              }`}
            >
              {match.saveState === 'not-synced' ? <RefreshCw className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              <span>{match.saveState === 'not-synced' ? 'Retry Save' : 'Save to Vault'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyAddress()}
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-700 bg-slate-950 text-xs font-mono text-slate-200 hover:border-emerald-500/50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedAddr ? 'Copied Address' : 'Copy Address'}</span>
          </button>
        </div>
      </div>

      {match.saveError && match.saveState === 'not-synced' && (
        <div role="alert" className="flex items-center gap-1.5 text-xs font-mono text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded px-2.5 py-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{match.saveError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
        <span>
          Shard #{match.shardIndex + 1} · Offset #{match.index} ·{' '}
          <span className={st.colorClass}>{st.text}</span>
        </span>

        <EphemeralSecretReveal
          onResolveSecret={() => onResolveSecret(match.id)}
          buttonLabel="Reveal Key (15s)"
          secretLabel="Ephemeral Private Key"
        />
      </div>
    </article>
  )
}
