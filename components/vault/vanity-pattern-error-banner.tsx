// components/vault/vanity-pattern-error-banner.tsx — Single summary error banner linking directly to the first invalid pattern row
'use client'

import React from 'react'
import { AlertCircle, ArrowUpRight } from 'lucide-react'

interface VanityPatternErrorBannerProps {
  invalidCount: number
  firstInvalidIndex: number | null
  firstInvalidMessage: string | null
  globalError?: string | null
  onJumpToFirstInvalid: () => void
}

export const VanityPatternErrorBanner = ({
  invalidCount,
  firstInvalidIndex,
  firstInvalidMessage,
  globalError,
  onJumpToFirstInvalid,
}: VanityPatternErrorBannerProps): React.ReactElement | null => {
  if (invalidCount === 0 && !globalError) return null

  const summary = invalidCount > 0
    ? `${invalidCount} invalid pattern row${invalidCount === 1 ? '' : 's'} — ${firstInvalidMessage ?? `fix row #${(firstInvalidIndex ?? 0) + 1}`}`
    : globalError

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-rose-500/50 bg-rose-950/30 text-xs text-rose-200"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
        <span className="truncate font-mono">{summary}</span>
      </div>
      {firstInvalidIndex !== null && (
        <button
          type="button"
          onClick={onJumpToFirstInvalid}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-400/60 bg-rose-950/70 text-rose-100 hover:bg-rose-900/70 font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Jump to row #{firstInvalidIndex + 1}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}
