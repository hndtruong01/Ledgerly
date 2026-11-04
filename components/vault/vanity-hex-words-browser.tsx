// components/vault/vanity-hex-words-browser.tsx — Browsable & searchable reference of all 102 valid English hex words (a-f, length 3-8) with odds, 2^160 count, and benchmark ETA
'use client'

import { useMemo, useState } from 'react'
import { BookOpen, Play, Plus, Search } from 'lucide-react'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import { buildHexWordReferenceList, VALID_HEX_DICTIONARY_WORDS } from '@/lib/vanity-hex-words'
import type { HexPlacementMode } from '@/lib/vanity-presets'
import { MAX_VANITY_PATTERNS } from '@/lib/vanity-rules'

interface VanityHexWordsBrowserProps {
  effectiveSpeed: number
  patternCount: number
  disabled: boolean
  onAddHexWord: (word: string, mode: HexPlacementMode) => void
  onStartHexWord: (word: string, mode: HexPlacementMode) => void
}

export const VanityHexWordsBrowser = ({
  effectiveSpeed,
  patternCount,
  disabled,
  onAddHexWord,
  onStartHexWord,
}: VanityHexWordsBrowserProps): React.ReactElement => {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [lengthFilter, setLengthFilter] = useState<number | 'all'>('all')
  const [mode, setMode] = useState<HexPlacementMode>('prefix')
  const [expanded, setExpanded] = useState<boolean>(false)

  const allEntries = useMemo(
    () => buildHexWordReferenceList(effectiveSpeed, mode),
    [effectiveSpeed, mode]
  )

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return allEntries.filter((item) => {
      if (lengthFilter !== 'all' && item.length !== lengthFilter) return false
      if (q && !item.word.includes(q)) return false
      return true
    })
  }, [allEntries, lengthFilter, searchQuery])

  const visibleEntries = expanded || searchQuery.trim().length > 0 || lengthFilter !== 'all'
    ? filteredEntries
    : filteredEntries.slice(0, 24)

  const atCap = patternCount >= MAX_VANITY_PATTERNS

  return (
    <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <h4 className="text-xs font-semibold text-slate-100">
              Quick Patterns — Dictionary Hex Words ({VALID_HEX_DICTIONARY_WORDS.length} words, letters a–f only, length 3–8)
            </h4>
            <p className="text-[11px] text-slate-400">
              Programmatically filtered English dictionary words containing only pure hex letters (a,b,c,d,e,f), sorted by length then alphabetically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 text-[11px] font-mono">
            {(['prefix', 'suffix', 'contains'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2 py-0.5 rounded uppercase cursor-pointer ${
                  mode === m ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 text-[11px] font-mono">
            {(['all', 3, 4, 5, 6, 7] as const).map((len) => (
              <button
                key={String(len)}
                type="button"
                onClick={() => setLengthFilter(len)}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  lengthFilter === len ? 'bg-emerald-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {len === 'all' ? 'All' : `${len}L`}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search hex words (e.g. cafe, facade)..."
              className="w-52 pl-8 pr-2.5 py-1 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-64 overflow-y-auto pr-1">
        {visibleEntries.map((item) => (
          <div
            key={item.word}
            className="flex flex-col justify-between gap-1.5 p-2 rounded border border-slate-800/90 bg-slate-900/80 text-xs font-mono"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-bold text-emerald-300">
                {mode === 'suffix' ? `…${item.word}` : mode === 'contains' ? `*${item.word}*` : `0x${item.word}`}
              </span>
              <span className="text-[10px] text-slate-500">{item.length}c</span>
            </div>
            <div className="text-[10px] text-slate-400 leading-tight space-y-0.5">
              <div><VanityOddsReadout oddsOneIn={item.oddsOneIn} compact /></div>
              <div className="text-sky-300">ETA: {item.etaFormatted}</div>
            </div>
            <div className="flex items-center justify-end gap-1 pt-1 border-t border-slate-800/70">
              <button
                type="button"
                disabled={disabled || atCap}
                onClick={() => onAddHexWord(item.word, mode)}
                title={`Add ${item.word} (${mode}) to patterns`}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] text-emerald-300 bg-slate-950 border border-emerald-600/40 rounded hover:bg-emerald-950/40 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Add</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onStartHexWord(item.word, mode)}
                title={`Start immediately with ${item.word} (${mode})`}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer"
              >
                <Play className="w-2.5 h-2.5" />
                <span>Start</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {filteredEntries.length > visibleEntries.length && (
        <div className="flex items-center justify-between pt-1 text-xs">
          <span className="text-slate-400 font-mono">
            Showing {visibleEntries.length} of {filteredEntries.length} valid hex words
          </span>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="text-sky-300 hover:text-sky-200 font-medium cursor-pointer"
          >
            Show all {filteredEntries.length} hex words
          </button>
        </div>
      )}
      {expanded && filteredEntries.length > 24 && (
        <div className="flex justify-end pt-1 text-xs">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            Collapse list
          </button>
        </div>
      )}
    </div>
  )
}
