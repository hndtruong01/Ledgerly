// components/vault/vanity-pattern-export-box.tsx — Read-only plain-text export panel with Copy and Download .txt actions
'use client'

import React, { useState } from 'react'
import { Check, Copy, Download, X } from 'lucide-react'

interface VanityPatternExportBoxProps {
  exportedText: string
  patternCount: number
  onClose: () => void
}

export const VanityPatternExportBox = ({
  exportedText,
  patternCount,
  onClose,
}: VanityPatternExportBoxProps): React.ReactElement => {
  const [copied, setCopied] = useState<boolean>(false)

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(exportedText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch { /* ignore clipboard errors */ }
  }

  const handleDownload = (): void => {
    const blob = new Blob([exportedText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `vanity-patterns-${patternCount}.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="p-3 rounded-lg border border-slate-700 bg-slate-950/90 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-100 font-mono tabular-nums">
          Exported Patterns ({patternCount})
        </span>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
            <span>{copied ? 'Copied' : 'Copy text'}</span>
          </button>
          <button type="button" onClick={handleDownload} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer">
            <Download className="w-3.5 h-3.5 text-sky-400" /><span>Download .txt</span>
          </button>
          <button type="button" onClick={onClose} aria-label="Close exported text" className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <textarea
        readOnly
        rows={Math.min(8, Math.max(3, patternCount))}
        value={exportedText}
        aria-label="Exported Vanity patterns text"
        className="w-full p-2 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-200"
      />
    </div>
  )
}
