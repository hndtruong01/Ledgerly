// components/vault/wordlist-directory-section.tsx — Multi-language virtualized BIP-39 directory with loading skeleton, empty state, and copy toast
'use client'

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Check, CheckCircle2, Copy, Download, Search, SearchX } from 'lucide-react'
import { BIP39_LANGUAGES, type Bip39LanguageId, buildWordlistExportContent, getIndexedWordlist, getPrefixAutocomplete, type IndexedBip39Word } from '@/lib/bip39'

const COLUMNS_PER_ROW = 4
const ROW_HEIGHT_PX = 58
const VIEWPORT_HEIGHT_PX = 464
const FOCUS_RING = 'transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70'

export interface WordlistDirectorySectionProps {
  selectedLanguage: Bip39LanguageId
  onSelectLanguage: (lang: Bip39LanguageId) => void
  highlightedIndices?: ReadonlySet<number>
}

export const WordlistDirectorySection = ({ selectedLanguage, onSelectLanguage, highlightedIndices }: WordlistDirectorySectionProps): React.ReactElement => {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [letterFilter, setLetterFilter] = useState<string>('ALL')
  const [scrollTop, setScrollTop] = useState<number>(0)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [toastWord, setToastWord] = useState<string | null>(null)
  const [isLoadingLang, setIsLoadingLang] = useState<boolean>(false)

  const deferredLang = useDeferredValue(selectedLanguage)
  const isDirectoryLoading = isLoadingLang || deferredLang !== selectedLanguage

  useEffect(() => {
    if (!toastWord) return
    const timer = setTimeout(() => setToastWord(null), 2200)
    return () => clearTimeout(timer)
  }, [toastWord])

  const languageWords = useMemo(() => getIndexedWordlist(deferredLang), [deferredLang])
  const availableLetters = useMemo(() => {
    const set = new Set<string>()
    for (const item of languageWords) if (item.firstLetter) set.add(item.firstLetter)
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [languageWords])

  const autocompleteMatches = useMemo(() => getPrefixAutocomplete(searchQuery, 10, deferredLang), [searchQuery, deferredLang])
  const filteredWords = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase()
    return languageWords.filter((entry) => {
      if (letterFilter !== 'ALL' && entry.firstLetter !== letterFilter) return false
      if (!clean) return true
      if (/^\d+$/.test(clean)) return entry.index === Number(clean) || String(entry.index).startsWith(clean)
      return entry.word.includes(clean) || entry.prefix4.includes(clean)
    })
  }, [languageWords, letterFilter, searchQuery])

  const totalRows = Math.ceil(filteredWords.length / COLUMNS_PER_ROW)
  const totalHeightPx = totalRows * ROW_HEIGHT_PX
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - 2)
  const endRow = Math.min(totalRows, startRow + Math.ceil(VIEWPORT_HEIGHT_PX / ROW_HEIGHT_PX) + 5)
  const visibleSlice = filteredWords.slice(startRow * COLUMNS_PER_ROW, endRow * COLUMNS_PER_ROW)
  const topSpacerPx = startRow * ROW_HEIGHT_PX
  const bottomSpacerPx = Math.max(0, (totalRows - endRow) * ROW_HEIGHT_PX)

  const handleCopyWord = async (entry: IndexedBip39Word): Promise<void> => {
    try {
      await navigator.clipboard.writeText(entry.word)
      setCopiedIndex(entry.index)
      setToastWord(`Copied "${entry.word}" (#${entry.index}) to clipboard`)
      setTimeout(() => setCopiedIndex(null), 1500)
    } catch {
      setCopiedIndex(null)
    }
  }

  const handleExport = (format: 'txt' | 'csv'): void => {
    const content = buildWordlistExportContent(filteredWords, format)
    const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8'
    const url = URL.createObjectURL(new Blob([content], { type: mime }))
    const anchor = Object.assign(document.createElement('a'), { href: url, download: `bip39-${selectedLanguage}-${filteredWords.length}.${format}` })
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  const highlightCount = highlightedIndices?.size ?? 0

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-4 sm:p-6 space-y-5 relative">
      {toastWord && (
        <div role="status" aria-live="polite" className="fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 inline-flex items-center gap-2 rounded-md border border-emerald-500/40 bg-slate-950/95 px-3.5 py-2.5 text-xs font-medium text-emerald-300 shadow-lg max-w-[calc(100vw-1.5rem)]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span className="break-words">{toastWord}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Multi-Language BIP-39 Wordlist Directory (2,048 Words)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Showing <span className="font-mono tabular-nums text-sky-400">{filteredWords.length}</span> of{' '}
            <span className="font-mono tabular-nums">2048</span> canonical words · Click any word card to copy
            {highlightCount > 0 && <span className="text-emerald-400 font-mono tabular-nums"> · {highlightCount} active phrase word(s) highlighted</span>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Select BIP-39 Wordlist Language"
            value={selectedLanguage}
            onChange={(e) => { setIsLoadingLang(true); onSelectLanguage(e.target.value as Bip39LanguageId); setLetterFilter('ALL'); setScrollTop(0); setTimeout(() => setIsLoadingLang(false), 140) }}
            className={`w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 ${FOCUS_RING}`}
          >
            {BIP39_LANGUAGES.map((lang) => <option key={lang.id} value={lang.id}>{lang.label}</option>)}
          </select>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setScrollTop(0) }} placeholder="Search prefix, word, or index..." className={`w-full min-h-[44px] sm:min-h-0 pl-8 pr-3 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 ${FOCUS_RING}`} />
          </div>

          <button type="button" onClick={() => handleExport('txt')} className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING}`}>
            <Download className="w-3.5 h-3.5 text-sky-400" /><span>Export TXT</span>
          </button>
          <button type="button" onClick={() => handleExport('csv')} className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING}`}>
            <Download className="w-3.5 h-3.5 text-emerald-400" /><span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        {['ALL', ...availableLetters.slice(0, 36)].map((letter) => (
          <button key={letter} type="button" onClick={() => { setLetterFilter(letter); setScrollTop(0) }} className={`min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center px-2.5 py-1 rounded font-mono text-xs cursor-pointer whitespace-nowrap shrink-0 ${FOCUS_RING} ${letterFilter === letter ? 'bg-sky-400 text-slate-950 font-semibold' : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'}`}>
            {letter === 'ALL' ? 'All' : letter}
          </button>
        ))}
      </div>

      {autocompleteMatches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Prefix Autocomplete:</span>
          {autocompleteMatches.map((entry) => (
            <button key={entry.index} type="button" onClick={() => setSearchQuery(entry.word)} className={`min-h-[44px] sm:min-h-0 inline-flex items-center px-2.5 py-1 font-mono text-xs bg-slate-950 border border-slate-800 rounded hover:border-sky-500 text-slate-200 cursor-pointer ${FOCUS_RING}`}>
              <span className="text-slate-500 tabular-nums mr-1">#{entry.index}</span><span>{entry.word}</span>
            </button>
          ))}
        </div>
      )}

      <div onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} style={{ height: `${VIEWPORT_HEIGHT_PX}px` }} className="overflow-y-auto pr-1 border border-slate-800/70 rounded-md bg-slate-950/60 p-2">
        {isDirectoryLoading ? (
          <div aria-busy="true" aria-label="Loading wordlist directory" className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 p-1">
            {Array.from({ length: 16 }).map((_, idx) => (
              <div key={idx} className="h-[50px] rounded border border-slate-800/80 bg-slate-900/70 p-2 animate-pulse motion-reduce:animate-none flex flex-col justify-between">
                <div className="h-3 w-2/3 rounded bg-slate-800" /><div className="h-2.5 w-1/2 rounded bg-slate-800/70" />
              </div>
            ))}
          </div>
        ) : filteredWords.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6">
            <SearchX className="w-6 h-6 text-slate-500 mb-2" />
            <p className="text-xs font-semibold text-slate-200">No matching BIP-39 words found</p>
            <p className="mt-1 text-xs text-slate-400 max-w-sm">Try a different 4-letter prefix, word index (0–2047), or reset the active search and letter filters.</p>
            <button type="button" onClick={() => { setSearchQuery(''); setLetterFilter('ALL'); setScrollTop(0) }} className={`mt-3 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${FOCUS_RING}`}>Reset filters</button>
          </div>
        ) : (
          <div style={{ height: `${totalHeightPx}px`, position: 'relative' }}>
            <div style={{ height: `${topSpacerPx}px` }} />
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
              {visibleSlice.map((entry) => {
                const isCopied = copiedIndex === entry.index
                const isHighlighted = highlightedIndices?.has(entry.index) ?? false
                return (
                  <button key={entry.index} type="button" onClick={() => void handleCopyWord(entry)} className={`h-[50px] px-3 py-1.5 rounded border flex flex-col justify-between text-left font-mono text-xs cursor-pointer ${FOCUS_RING} ${isHighlighted ? 'bg-emerald-950/35 border-emerald-400 text-emerald-100' : 'bg-slate-950 border-slate-800/90 hover:border-sky-500/70'}`}>
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-slate-500 tabular-nums">#{String(entry.index).padStart(4, '0')}</span>
                      <span className="text-slate-100 font-semibold truncate">{entry.word}</span>
                      <span className="text-sky-400/90 text-[11px]">[{entry.prefix4}]</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 w-full text-[10px] text-slate-500 tabular-nums">
                      <span>{entry.binary11}</span>
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        {isCopied ? <><Check className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Copied</span></> : <><Copy className="w-2.5 h-2.5" /><span>Copy</span></>}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
            <div style={{ height: `${bottomSpacerPx}px` }} />
          </div>
        )}
      </div>
    </section>
  )
}

