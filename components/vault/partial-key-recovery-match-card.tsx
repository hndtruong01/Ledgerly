// components/vault/partial-key-recovery-match-card.tsx — Address-only match card (key never shown inline, 15s ephemeral reveal only)
'use client'

import React, { useState } from 'react'
import { Check, CheckCircle2, Copy } from 'lucide-react'
import { CompactAddressView } from '@/components/vault/compact-address-view'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'

export interface PartialKeyMatchItem {
  readonly id: string
  readonly address: string
  readonly shardIndex: number
  readonly index: string
  readonly saveState: 'saving' | 'saved' | 'local-only'
}

export interface PartialKeyRecoveryMatchCardProps {
  match: PartialKeyMatchItem
  onResolveSecret: (matchId: string) => string | null
}

export const PartialKeyRecoveryMatchCard = ({
  match,
  onResolveSecret,
}: PartialKeyRecoveryMatchCardProps): React.ReactElement => {
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)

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

        <button
          type="button"
          onClick={() => void handleCopyAddress()}
          className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-700 bg-slate-950 text-xs font-mono text-slate-200 hover:border-emerald-500/50 cursor-pointer whitespace-nowrap"
        >
          {copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedAddr ? 'Copied Address' : 'Copy Address'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
        <span>
          Shard #{match.shardIndex + 1} · Index {match.index} ·{' '}
          <span className={match.saveState === 'saved' ? 'text-emerald-300' : 'text-amber-300'}>
            {match.saveState === 'saved' ? 'Saved via secure vault' : match.saveState === 'saving' ? 'Saving…' : 'In memory only'}
          </span>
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
