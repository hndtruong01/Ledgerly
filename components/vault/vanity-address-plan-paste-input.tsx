// components/vault/vanity-address-plan-paste-input.tsx — Inline pasted 0x address input beside Pick from Wallets
'use client'

import React, { useState } from 'react'
import { Plus } from 'lucide-react'
import { parsePastedEvmAddresses } from '@/lib/vanity-plan/address-input'

export interface VanityAddressPlanPasteInputProps {
  selectedAddresses: readonly string[]
  maxAddresses?: number
  disabled?: boolean
  onAddAddresses: (validAddresses: readonly string[]) => void
}

const buildPasteFeedback = (params: {
  added: number
  invalidTokens: readonly string[]
  duplicateCount: number
  cappedCount: number
  maxAddresses?: number
}): string => {
  const parts: string[] = []
  if (params.added > 0) parts.push(`Added ${params.added}`)
  if (params.duplicateCount > 0) parts.push(`${params.duplicateCount} already in plan`)
  if (params.cappedCount > 0 && params.maxAddresses !== undefined) parts.push(`${params.cappedCount} skipped (${params.maxAddresses} max)`)
  if (params.invalidTokens.length > 0) {
    const sample = params.invalidTokens[0] ?? ''
    const preview = sample.length > 14 ? `${sample.slice(0, 12)}…` : sample
    parts.push(`Invalid 0x: ${preview}`)
  }
  return parts.join(' · ')
}

export const VanityAddressPlanPasteInput = ({
  selectedAddresses,
  maxAddresses,
  disabled = false,
  onAddAddresses,
}: VanityAddressPlanPasteInputProps): React.ReactElement => {
  const [rawText, setRawText] = useState<string>('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const hasLimit = typeof maxAddresses === 'number' && Number.isFinite(maxAddresses)
  const atLimit = hasLimit && selectedAddresses.length >= (maxAddresses ?? 0)

  const handleSubmit = (): void => {
    if (disabled || !rawText.trim()) return
    const result = parsePastedEvmAddresses(rawText, selectedAddresses, maxAddresses)
    if (result.validAddresses.length > 0) {
      onAddAddresses(result.validAddresses)
      setRawText('')
    }
    const msg = buildPasteFeedback({
      added: result.validAddresses.length,
      invalidTokens: result.invalidTokens,
      duplicateCount: result.duplicateCount,
      cappedCount: result.cappedCount,
      maxAddresses,
    })
    setFeedback(msg || null)
  }

  return (
    <div className="flex flex-col items-stretch sm:items-end gap-1 w-full sm:w-auto min-w-0">
      <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
        <input
          type="text"
          value={rawText}
          disabled={disabled}
          onChange={(e) => {
            setRawText(e.target.value)
            if (feedback) setFeedback(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleSubmit()
            }
          }}
          placeholder="Paste 0x address(es)…"
          aria-label="Paste EVM address or comma/space-separated addresses"
          className="flex-1 min-w-0 w-full sm:w-56 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-md focus:outline-none disabled:opacity-40"
        />
        <button
          type="button"
          disabled={disabled || !rawText.trim() || atLimit}
          onClick={handleSubmit}
          title={atLimit ? `Plan limit reached (${maxAddresses} max)` : 'Add pasted 0x address(es) to plan'}
          className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-sky-400" />
          <span>Add</span>
        </button>
      </div>
      {feedback && (
        <p role="status" className="text-[11px] font-mono text-amber-300/90 tabular-nums">
          {feedback}
        </p>
      )}
    </div>
  )
}
