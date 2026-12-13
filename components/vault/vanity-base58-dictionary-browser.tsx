// components/vault/vanity-base58-dictionary-browser.tsx — Base58 dictionary words browser with length filter and pattern selection
'use client'

import React, { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import {
  BASE58_CHAIN_SPECS,
  BASE58_DICTIONARY_WORDS,
  BECH32_DICTIONARY_WORDS,
  HEX_DICTIONARY_WORDS,
  validateBase58Pattern,
  type Base58PlacementMode,
  type Base58VanityChain,
} from '@/lib/vanity-base58'
import { formatDurationEta } from '@/lib/vanity-rules'

const WORD_LENGTH_OPTIONS: Array<number | 'all'> = ['all', 3, 4, 5, 6]

export interface VanityBase58DictionaryBrowserProps {
  chain: Base58VanityChain
  mode: Base58PlacementMode
  caseSensitive: boolean
  effectiveSpeed: number
  onSelectWord: (word: string) => void
}

export const VanityBase58DictionaryBrowser = ({
  chain,
  mode,
  caseSensitive,
  effectiveSpeed,
  onSelectWord,
}: VanityBase58DictionaryBrowserProps): React.ReactElement => {
  const [wordSearch, setWordSearch] = useState<string>('')
  const [wordLengthFilter, setWordLengthFilter] = useState<number | 'all'>('all')
  const encoding = BASE58_CHAIN_SPECS[chain].encoding

  const filteredWords = useMemo(() => {
    const q = wordSearch.trim().toLowerCase()
    const sourceWords = encoding === 'hex'
      ? HEX_DICTIONARY_WORDS
      : encoding === 'bech32' ? BECH32_DICTIONARY_WORDS : BASE58_DICTIONARY_WORDS
    return sourceWords.filter(
      (w) =>
        (wordLengthFilter === 'all' || w.length === wordLengthFilter) &&
        (!q || w.toLowerCase().includes(q)),
    )
  }, [encoding, wordSearch, wordLengthFilter])

  return (
    <div className="p-3 rounded border border-slate-800 bg-slate-950/90 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={wordSearch}
            onChange={(e) => setWordSearch(e.target.value)}
            placeholder={encoding === 'hex' ? 'Search valid Hex words (0-9, a-f)…' : encoding === 'bech32' ? 'Search valid Bech32 words (no 1, b, i, o)…' : 'Search valid Base58 dictionary words (no 0, O, I, l)…'}
            className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-2.5 py-1 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {WORD_LENGTH_OPTIONS.map((len) => (
            <button
              key={String(len)}
              type="button"
              onClick={() => setWordLengthFilter(len)}
              className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-mono rounded border cursor-pointer ${
                wordLengthFilter === len
                  ? 'border-sky-500 bg-sky-950/60 text-sky-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400'
              }`}
            >
              {len === 'all' ? 'All' : `${len}ch`}
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-44 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 pr-1">
        {filteredWords.slice(0, 120).map((w) => {
          const info = validateBase58Pattern({
            rawPattern: w,
            chain,
            mode,
            caseSensitive,
            effectiveSpeed,
          })
          return (
            <button
              key={w}
              type="button"
              onClick={() => onSelectWord(w)}
              className="flex flex-col items-start justify-center min-h-[44px] sm:min-h-0 p-2 sm:p-1.5 rounded border border-slate-800/80 bg-slate-900/60 hover:border-sky-500/40 text-left cursor-pointer"
            >
              <span className="text-xs font-mono font-semibold text-emerald-300">{w}</span>
              <span className="text-[10px] font-mono text-slate-400">
                1 in {info.oddsOneIn.toLocaleString()} · ~{formatDurationEta(info.expectedSeconds)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
