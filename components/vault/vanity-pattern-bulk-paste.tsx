// components/vault/vanity-pattern-bulk-paste.tsx — Multi-line bulk paste box with live valid/invalid preview and 500-cap enforcement
'use client'

import React, { useMemo, useState } from 'react'
import { CheckCircle2, FilePlus2, X, XCircle } from 'lucide-react'
import { parseBulkPatternLines } from '@/lib/vanity-bulk-parser'
import { MAX_VANITY_PATTERNS, type VanityPatternInput } from '@/lib/vanity-rules'

interface VanityPatternBulkPasteProps {
  currentCount: number
  disabled?: boolean
  onAddParsedPatterns: (validPatterns: VanityPatternInput[]) => { addedCount: number; skippedOverCap: number }
  onClose: () => void
}

const SAMPLE_PLACEHOLDER = [
  'prefix:dead #Treasury',
  'suffix:beef:cs #Checksum End',
  'both:cafe..babe #Dual Ends',
  'contains:1337',
  'repeat-start:0x5',
].join('\n')

export const VanityPatternBulkPaste = ({
  currentCount,
  disabled = false,
  onAddParsedPatterns,
  onClose,
}: VanityPatternBulkPasteProps): React.ReactElement => {
  const [text, setText] = useState<string>('')
  const [notice, setNotice] = useState<string | null>(null)
  const parsed = useMemo(() => parseBulkPatternLines(text), [text])
  const remaining = Math.max(0, MAX_VANITY_PATTERNS - currentCount)
  const addableCount = Math.min(parsed.validEntries.length, remaining)
  const cappedCount = Math.max(0, parsed.validEntries.length - addableCount)

  const handleApply = (): void => {
    if (addableCount === 0) return
    const res = onAddParsedPatterns(parsed.validEntries.map((e) => e.pattern))
    setText('')
    setNotice(
      res.skippedOverCap > 0
        ? `Added ${res.addedCount} valid pattern(s); skipped ${res.skippedOverCap} at ${MAX_VANITY_PATTERNS} limit.`
        : `Added ${res.addedCount} valid pattern(s).`
    )
  }

  return (
    <div className="p-3 rounded-lg border border-sky-500/40 bg-slate-950/90 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-100">Bulk Paste Patterns</span>
          <span className="text-[11px] text-slate-400 font-mono">
            One per line: prefix:dead #Label · suffix:beef:cs · both:cafe..babe · contains:1337
          </span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close bulk paste" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-slate-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <textarea
        rows={5}
        value={text}
        disabled={disabled}
        onChange={(e) => { setText(e.target.value); setNotice(null) }}
        placeholder={SAMPLE_PLACEHOLDER}
        aria-label="Bulk paste patterns multi-line input"
        className="w-full p-2.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100 placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
      />

      {parsed.totalNonEmptyLines > 0 && (
        <div className="space-y-1.5 font-mono text-[11px] tabular-nums">
          <div className="flex flex-wrap items-center gap-3 text-slate-300">
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{parsed.validEntries.length} valid</span>
            </span>
            <span className={`inline-flex items-center gap-1 ${parsed.invalidLines.length > 0 ? 'text-rose-300' : 'text-slate-400'}`}>
              <XCircle className="w-3.5 h-3.5" />
              <span>{parsed.invalidLines.length} invalid</span>
            </span>
            <span className="text-slate-400">· Room for {remaining} more (cap {MAX_VANITY_PATTERNS})</span>
            {cappedCount > 0 && <span className="text-amber-300">({cappedCount} over cap will be skipped)</span>}
          </div>

          {parsed.invalidLines.length > 0 && (
            <ul className="max-h-24 overflow-y-auto space-y-0.5 p-2 rounded border border-rose-500/30 bg-rose-950/20 text-rose-200">
              {parsed.invalidLines.slice(0, 8).map((inv) => (
                <li key={inv.lineNumber} className="truncate">
                  Line {inv.lineNumber} ({inv.raw}): {inv.reason}
                </li>
              ))}
              {parsed.invalidLines.length > 8 && (
                <li className="text-rose-300">…and {parsed.invalidLines.length - 8} more invalid line(s)</li>
              )}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-mono text-emerald-300">{notice ?? ''}</span>
        <div className="flex flex-wrap items-center gap-2">
          {text && (
            <button type="button" disabled={disabled} onClick={() => { setText(''); setNotice(null) }} className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer">
              Clear box
            </button>
          )}
          <button
            type="button"
            disabled={disabled || addableCount === 0}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Add {addableCount} valid</span>
          </button>
        </div>
      </div>
    </div>
  )
}
