// components/vault/vanity-pattern-pagination.tsx — Address-plan-style 25/page pagination footer for Vanity pattern rows
'use client'

import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { PATTERNS_PER_PAGE } from '@/lib/vanity-pattern-list-helpers'

interface VanityPatternPaginationProps {
  currentPage: number
  totalPages: number
  startIndex: number
  visibleCount: number
  filteredCount: number
  onPageChange: (nextPage: number) => void
}

export const VanityPatternPagination = ({
  currentPage, totalPages, startIndex, visibleCount, filteredCount, onPageChange,
}: VanityPatternPaginationProps): React.ReactElement | null => {
  if (filteredCount <= PATTERNS_PER_PAGE && totalPages <= 1) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-800 bg-slate-900/70 text-[11px] font-mono tabular-nums">
      <span className="text-slate-400">
        Showing {startIndex + 1}–{startIndex + visibleCount} of {filteredCount} ({PATTERNS_PER_PAGE}/page)
      </span>
      <div className="flex items-center gap-1.5">
        <button type="button" disabled={currentPage <= 1} onClick={() => onPageChange(Math.max(1, currentPage - 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap">
          <ChevronLeft className="w-3 h-3" /><span>Prev</span>
        </button>
        <span className="text-sky-300 px-1.5">Page {currentPage}/{totalPages}</span>
        <button type="button" disabled={currentPage >= totalPages} onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap">
          <span>Next</span><ChevronRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  )
}
