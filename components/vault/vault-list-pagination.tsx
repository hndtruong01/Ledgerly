// components/vault/vault-list-pagination.tsx — Bottom pagination controls for vault list table
'use client'

import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export interface VaultListPaginationProps {
  page: number
  totalPages: number
  pageSize: number
  onPrev: () => void
  onNext: () => void
}

export const VaultListPagination = ({
  page,
  totalPages,
  pageSize,
  onPrev,
  onNext,
}: VaultListPaginationProps): React.ReactElement => (
  <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-800 bg-slate-950/60 text-xs text-slate-400">
    <span>
      Page <span className="font-mono text-slate-200">{page}</span> of{' '}
      <span className="font-mono text-slate-200">{totalPages}</span> ({pageSize}/page)
    </span>
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={page <= 1}
        onClick={onPrev}
        className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        <span>Prev</span>
      </button>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={onNext}
        className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-slate-900 border border-slate-800 rounded text-slate-200 disabled:opacity-40 cursor-pointer"
      >
        <span>Next</span>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
)
