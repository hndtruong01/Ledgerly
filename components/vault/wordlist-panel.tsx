// components/vault/wordlist-panel.tsx — Offline BIP-39 2048-word directory, prefix autocomplete, and checksum checker
'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, Search, ShieldAlert, XCircle } from 'lucide-react'
import {
  checkPhraseOffline,
  getPrefixAutocomplete,
  INDEXED_ENGLISH_WORDLIST,
  type IndexedBip39Word,
  type OfflinePhraseCheckResult,
} from '@/lib/bip39'

export const WordlistPanel = (): React.ReactElement => {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [phraseInput, setPhraseInput] = useState<string>('')

  const autocompleteMatches: IndexedBip39Word[] = useMemo(
    () => getPrefixAutocomplete(searchQuery, 10),
    [searchQuery]
  )

  const filteredWords: readonly IndexedBip39Word[] = useMemo(() => {
    const clean: string = searchQuery.trim().toLowerCase()
    if (!clean) {
      return INDEXED_ENGLISH_WORDLIST
    }
    const numericIndex: number = Number(clean)
    if (
      /^\d+$/.test(clean) &&
      numericIndex >= 0 &&
      numericIndex < INDEXED_ENGLISH_WORDLIST.length
    ) {
      return INDEXED_ENGLISH_WORDLIST.filter(
        (entry) =>
          entry.index === numericIndex || String(entry.index).startsWith(clean)
      )
    }
    return INDEXED_ENGLISH_WORDLIST.filter((entry) =>
      entry.word.includes(clean)
    )
  }, [searchQuery])

  const phraseCheck: OfflinePhraseCheckResult = useMemo(
    () => checkPhraseOffline(phraseInput),
    [phraseInput]
  )

  return (
    <div className="space-y-8">
      <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              Offline BIP-39 Phrase & Checksum Verifier
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              100% air-gapped client-side verification. Pasted phrases are never
              persisted, logged, or transmitted over any network or RPC.
            </p>
          </div>
          {phraseInput && (
            <button
              type="button"
              onClick={() => setPhraseInput('')}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              Clear Input
            </button>
          )}
        </div>

        <textarea
          rows={3}
          value={phraseInput}
          onChange={(e) => setPhraseInput(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder="Paste a 12, 15, 18, 21, or 24-word mnemonic phrase to check unknown words and BIP-39 checksum validity offline..."
          className="w-full p-3 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
        />

        {phraseCheck.wordCount > 0 && (
          <div className="p-4 rounded-md bg-slate-950 border border-slate-800 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono tabular-nums text-slate-300">
                Word Count: <strong>{phraseCheck.wordCount}</strong>
              </span>
              <span className="text-slate-600">·</span>
              {phraseCheck.checksumValid ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Valid BIP-39 Phrase & Checksum</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                  <XCircle className="w-4 h-4" />
                  <span>
                    {!phraseCheck.validWordCount
                      ? 'Invalid word count (must be 12, 15, 18, 21, or 24 words)'
                      : phraseCheck.unknownWords.length > 0
                        ? `${phraseCheck.unknownWords.length} unknown word(s) not in BIP-39 English list`
                        : 'BIP-39 Checksum Mismatch'}
                  </span>
                </span>
              )}
            </div>

            {phraseCheck.unknownWords.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Unknown Words Detected:</span>
                </div>
                <div className="flex flex-wrap gap-2 font-mono">
                  {phraseCheck.unknownWords.map((item) => (
                    <span
                      key={`${item.position}-${item.word}`}
                      className="text-rose-300"
                    >
                      Word #{item.position}: &ldquo;{item.word}&rdquo;
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              English BIP-39 Wordlist Directory (2,048 Words)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Showing{' '}
              <span className="font-mono tabular-nums text-sky-400">
                {filteredWords.length}
              </span>{' '}
              of <span className="font-mono tabular-nums">2048</span> canonical
              words (indices 0000–2047)
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prefix, word, or index (0-2047)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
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

        <div className="max-h-[480px] overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
          {filteredWords.map((entry) => (
            <div
              key={entry.index}
              className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-2 text-xs font-mono"
            >
              <span className="text-slate-500 tabular-nums">
                {String(entry.index).padStart(4, '0')}
              </span>
              <span className="text-slate-200 font-medium">{entry.word}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
