// components/vault/quick-use-vanity-dialog.tsx — Quick Use → Vanity modal dialog with notable trait derivation and selectable char distribution
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, ExternalLink, Sparkles, Wand2, X } from 'lucide-react'
import {
  buildVanityQuickUseUrl,
  computeAddressCharCounts,
  deriveCharCountPattern,
  deriveDefaultCharCountTargets,
  deriveNotableTraitPattern,
} from '@/lib/vanity-quick-use'
import type { VanityCharCountComparator } from '@/lib/vanity-rules'

interface QuickUseVanityDialogProps {
  address: string
  label?: string
  isOpen: boolean
  onClose: () => void
}

export const QuickUseVanityDialog = ({ address, label, isOpen, onClose }: QuickUseVanityDialogProps): React.ReactElement | null => {
  const [comparator, setComparator] = useState<VanityCharCountComparator>('at-least')
  const [showCharPicker, setShowCharPicker] = useState<boolean>(false)
  const notable = useMemo(() => deriveNotableTraitPattern(address), [address])
  const charCounts = useMemo(() => computeAddressCharCounts(address), [address])
  const defaultSelected = useMemo(() => new Set(deriveDefaultCharCountTargets(charCounts).map((c) => c.char)), [charCounts])
  const [selectedChars, setSelectedChars] = useState<Set<string>>(defaultSelected)

  useEffect(() => { setSelectedChars(defaultSelected); setShowCharPicker(!notable) }, [defaultSelected, notable, address])
  useEffect(() => {
    if (!isOpen) return
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const notableUrl = notable ? buildVanityQuickUseUrl(notable.pattern) : null
  const activeCharTargets = charCounts.filter((c) => selectedChars.has(c.char))
  const charPattern = deriveCharCountPattern(activeCharTargets, comparator)
  const charUrl = buildVanityQuickUseUrl(charPattern)
  const toggleChar = (ch: string) => setSelectedChars((prev) => { const n = new Set(prev); if (n.has(ch)) n.delete(ch); else n.add(ch); return n })

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Use in Vanity"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-amber-400/10 text-amber-300 border border-amber-400/20">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Quick Use → Vanity</h3>
              <p className="text-[11px] font-mono text-slate-400 truncate max-w-sm">
                {label ? `${label} · ` : ''}{address.slice(0, 10)}…{address.slice(-6)}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="p-1 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {notable && (
          <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-950/20 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5" /> Notable Trait Detected
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-200 border border-amber-500/40 uppercase">
                {notable.pattern.mode}
              </span>
            </div>
            <div className="text-xs text-slate-200 font-mono bg-slate-950 p-2 rounded border border-slate-800">
              <span className="text-sky-300 font-bold">{notable.label}</span>
              <span className="text-slate-400 text-[11px] block mt-0.5">{notable.trait.description}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link
                href={notableUrl!}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                <span>Open in Vanity</span>
              </Link>
              <a
                href={notableUrl!}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                <span>Open in New Tab</span>
              </a>
            </div>
          </div>
        )}

        <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-200">
              {notable ? 'Or Match Character Distribution' : 'Match Character Distribution'}
            </div>
            {notable && (
              <button
                type="button"
                onClick={() => setShowCharPicker((v) => !v)}
                className="text-[11px] font-mono text-sky-400 hover:underline cursor-pointer"
              >
                {showCharPicker ? 'Hide picker' : 'Customize characters'}
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Picks distinct characters to match using Character-count mode (prompt 284).
          </p>

          {(showCharPicker || !notable) && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                <span>Select hex characters ({activeCharTargets.length} selected):</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setSelectedChars(new Set(charCounts.slice(0, 2).map((c) => c.char)))} className="px-1.5 py-0.5 rounded bg-slate-800 hover:text-white cursor-pointer">Top 2</button>
                  <button type="button" onClick={() => setSelectedChars(new Set(charCounts.slice(0, 3).map((c) => c.char)))} className="px-1.5 py-0.5 rounded bg-slate-800 hover:text-white cursor-pointer">Top 3</button>
                  <button type="button" onClick={() => setSelectedChars(new Set())} className="px-1.5 py-0.5 rounded bg-slate-800 hover:text-white cursor-pointer">Clear</button>
                </div>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-36 overflow-y-auto p-1 bg-slate-900 rounded border border-slate-800">
                {charCounts.map((c) => {
                  const isSel = selectedChars.has(c.char)
                  return (
                    <button
                      key={c.char}
                      type="button"
                      onClick={() => toggleChar(c.char)}
                      className={`flex items-center justify-between px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                        isSel ? 'border-sky-400 bg-sky-950/60 text-sky-200 font-bold' : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <span>{c.char}</span>
                      <span className="text-[10px] opacity-75">{c.count}×</span>
                    </button>
                  )
                })}
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-400 text-[11px]">Match rule:</span>
                <div className="inline-flex rounded border border-slate-700 p-0.5 bg-slate-900 text-[10px] font-mono">
                  <button type="button" onClick={() => setComparator('at-least')} className={`px-2 py-0.5 rounded cursor-pointer ${comparator === 'at-least' ? 'bg-sky-400 text-slate-950 font-bold' : 'text-slate-400'}`}>At Least (≥)</button>
                  <button type="button" onClick={() => setComparator('exact')} className={`px-2 py-0.5 rounded cursor-pointer ${comparator === 'exact' ? 'bg-sky-400 text-slate-950 font-bold' : 'text-slate-400'}`}>Exact (=)</button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                <Link
                  href={charUrl}
                  onClick={onClose}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                    activeCharTargets.length === 0 ? 'bg-slate-700 text-slate-400 pointer-events-none' : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Open in Vanity</span>
                </Link>
                <a
                  href={charUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 cursor-pointer ${
                    activeCharTargets.length === 0 ? 'opacity-40 pointer-events-none' : ''
                  }`}
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  <span>Open in New Tab</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
