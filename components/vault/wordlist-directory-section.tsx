// components/vault/wordlist-directory-section.tsx — Multi-language virtualized BIP-39 directory with highlighted phrase words, first-letter filter, 4-letter prefix, click-to-copy, and TXT/CSV export
'use client'

import { useMemo, useState } from 'react'
import { Check, Copy, Download, Search } from 'lucide-react'
import {
  BIP39_LANGUAGES,
  type Bip39LanguageId,
  buildWordlistExportContent,
  getIndexedWordlist,
  getPrefixAutocomplete,
  type IndexedBip39Word,
} from '@/lib/bip39'

const COLUMNS_PER_ROW = 4
const ROW_HEIGHT_PX = 58
const VIEWPORT_HEIGHT_PX = 464

export interface WordlistDirectorySectionProps {
  selectedLanguage: Bip39LanguageId
  onSelectLanguage: (lang: Bip39LanguageId) => void
  highlightedIndices?: ReadonlySet<number>
}

export const WordlistDirectorySection = ({
  selectedLanguage,
  onSelectLanguage,
  highlightedIndices,
}: WordlistDirectorySectionProps): React.ReactElement => {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [letterFilter, setLetterFilter] = useState<string>('ALL')
  const [scrollTop, setScrollTop] = useState<number>(0)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  const languageWords: readonly IndexedBip39Word[] = useMemo(
    () => getIndexedWordlist(selectedLanguage),
    [selectedLanguage]
  )

  const availableLetters: string[] = useMemo(() => {
    const set = new Set<string>()
    for (const item of languageWords) {
      if (item.firstLetter) set.add(item.firstLetter)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [languageWords])

  const autocompleteMatches: IndexedBip39Word[] = useMemo(
    () => getPrefixAutocomplete(searchQuery, 10, selectedLanguage),
    [searchQuery, selectedLanguage]
  )

  const filteredWords: readonly IndexedBip39Word[] = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase()
    return languageWords.filter((entry) => {
      if (letterFilter !== 'ALL' && entry.firstLetter !== letterFilter) {
        return false
      }
      if (!clean) return true
      if (/^\d+$/.test(clean)) {
        return (
          entry.index === Number(clean) ||
          String(entry.index).startsWith(clean)
        )
      }
      return entry.word.includes(clean) || entry.prefix4.includes(clean)
    })
  }, [languageWords, letterFilter, searchQuery])

  const totalRows = Math.ceil(filteredWords.length / COLUMNS_PER_ROW)
  const totalHeightPx = totalRows * ROW_HEIGHT_PX
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - 2)
  const visibleRowCount = Math.ceil(VIEWPORT_HEIGHT_PX / ROW_HEIGHT_PX) + 5
  const endRow = Math.min(totalRows, startRow + visibleRowCount)
  const visibleSlice = filteredWords.slice(
    startRow * COLUMNS_PER_ROW,
    endRow * COLUMNS_PER_ROW
  )
  const topSpacerPx = startRow * ROW_HEIGHT_PX
  const bottomSpacerPx = Math.max(0, (totalRows - endRow) * ROW_HEIGHT_PX)

  const handleCopyWord = async (entry: IndexedBip39Word): Promise<void> => {
    try {
      await navigator.clipboard.writeText(entry.word)
      setCopiedIndex(entry.index)
      setTimeout(() => setCopiedIndex(null), 1500)
    } catch {
      setCopiedIndex(null)
    }
  }

  const handleExport = (format: 'txt' | 'csv'): void => {
    const content = buildWordlistExportContent(filteredWords, format)
    const mime =
      format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8'
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `bip39-${selectedLanguage}-${filteredWords.length}.${format}`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  const highlightCount = highlightedIndices?.size ?? 0

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Multi-Language BIP-39 Wordlist Directory (2,048 Words)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Showing{' '}
            <span className="font-mono tabular-nums text-sky-400">
              {filteredWords.length}
            </span>{' '}
            of <span className="font-mono tabular-nums">2048</span> canonical
            words · Click any word card to copy
            {highlightCount > 0 && (
              <span className="text-emerald-400 font-mono tabular-nums">
                {' '}
                · {highlightCount} active phrase word(s) highlighted
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select BIP-39 Wordlist Language"
            value={selectedLanguage}
            onChange={(e) => {
              onSelectLanguage(e.target.value as Bip39LanguageId)
              setLetterFilter('ALL')
              setScrollTop(0)
            }}
            className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
          >
            {BIP39_LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setScrollTop(0)
              }}
              placeholder="Search prefix, word, or index..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <button
            type="button"
            onClick={() => handleExport('txt')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Export TXT</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => {
            setLetterFilter('ALL')
            setScrollTop(0)
          }}
          className={`px-2.5 py-1 rounded font-mono text-xs cursor-pointer whitespace-nowrap shrink-0 ${
            letterFilter === 'ALL'
              ? 'bg-sky-400 text-slate-950 font-semibold'
              : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          All
        </button>
        {availableLetters.slice(0, 36).map((letter) => (
          <button
            key={letter}
            type="button"
            onClick={() => {
              setLetterFilter(letter)
              setScrollTop(0)
            }}
            className={`px-2.5 py-1 rounded font-mono text-xs cursor-pointer whitespace-nowrap shrink-0 ${
              letterFilter === letter
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            {letter}
          </button>
        ))}
      </div>

      {autocompleteMatches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Prefix Autocomplete:</span>
          {autocompleteMatches.map((entry) => (
            <button
              key={entry.index}
              type="button"
              onClick={() => setSearchQuery(entry.word)}
              className="px-2.5 py-1 font-mono text-xs bg-slate-950 border border-slate-800 rounded hover:border-sky-500 text-slate-200 cursor-pointer"
            >
              <span className="text-slate-500 tabular-nums mr-1">
                #{entry.index}
              </span>
              <span>{entry.word}</span>
            </button>
          ))}
        </div>
      )}

      <div
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{ height: `${VIEWPORT_HEIGHT_PX}px` }}
        className="overflow-y-auto pr-1 border border-slate-800/70 rounded-md bg-slate-950/60 p-2"
      >
        <div style={{ height: `${totalHeightPx}px`, position: 'relative' }}>
          <div style={{ height: `${topSpacerPx}px` }} />
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
            {visibleSlice.map((entry) => {
              const isCopied = copiedIndex === entry.index
              const isHighlighted =
                highlightedIndices?.has(entry.index) ?? false
              return (
                <button
                  key={entry.index}
                  type="button"
                  onClick={() => void handleCopyWord(entry)}
                  className={`h-[50px] px-3 py-1.5 rounded border flex flex-col justify-between text-left font-mono text-xs transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-emerald-950/35 border-emerald-400 text-emerald-100'
                      : 'bg-slate-950 border-slate-800/90 hover:border-sky-500/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-slate-500 tabular-nums">
                      #{String(entry.index).padStart(4, '0')}
                    </span>
                    <span className="text-slate-100 font-semibold truncate">
                      {entry.word}
                    </span>
                    <span className="text-sky-400/90 text-[11px]">
                      [{entry.prefix4}]
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 w-full text-[10px] text-slate-500 tabular-nums">
                    <span>{entry.binary11}</span>
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      {isCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
          <div style={{ height: `${bottomSpacerPx}px` }} />
        </div>
      </div>
    </section>
  )
}
