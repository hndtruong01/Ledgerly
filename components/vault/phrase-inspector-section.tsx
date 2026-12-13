// components/vault/phrase-inspector-section.tsx — Offline BIP-39 phrase inspector with word chips, 11-bit binary, edit-distance suggestions, and entropy/checksum stats
'use client'

import { useEffect, useMemo } from 'react'
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react'
import {
  type Bip39LanguageId,
  getLanguageOption,
  inspectPhraseDetailed,
  type PhraseChipStatus,
} from '@/lib/bip39'

export interface PhraseInspectorSectionProps {
  phraseInput: string
  onChangePhrase: (next: string) => void
  selectedLanguage: Bip39LanguageId
  onDetectedLanguage: (lang: Bip39LanguageId) => void
}

const CHIP_STYLES: Record<PhraseChipStatus, string> = {
  valid: 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200',
  duplicate: 'border-amber-500/50 bg-amber-950/25 text-amber-200',
  unknown: 'border-rose-500/50 bg-rose-950/30 text-rose-200',
}

export const PhraseInspectorSection = ({
  phraseInput,
  onChangePhrase,
  selectedLanguage,
  onDetectedLanguage,
}: PhraseInspectorSectionProps): React.ReactElement => {
  const inspection = useMemo(
    () => inspectPhraseDetailed(phraseInput, selectedLanguage),
    [phraseInput, selectedLanguage]
  )

  useEffect(() => {
    if (
      inspection.wordCount > 0 &&
      inspection.detectedLanguage !== selectedLanguage
    ) {
      onDetectedLanguage(inspection.detectedLanguage)
    }
  }, [
    inspection.wordCount,
    inspection.detectedLanguage,
    selectedLanguage,
    onDetectedLanguage,
  ])

  const handleReplaceWord = (position: number, replacement: string): void => {
    const words = phraseInput
      .trim()
      .split(/[\u3000\s]+/)
      .filter(Boolean)
    if (position >= 1 && position <= words.length) {
      words[position - 1] = replacement
      onChangePhrase(words.join(' '))
    }
  }

  const detectedLangLabel = getLanguageOption(inspection.detectedLanguage).label

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Offline BIP-39 Phrase & Checksum Inspector
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect word positions, 11-bit indices, duplicate/unknown status,
            entropy bits, and checksum validity offline. Nothing is stored or
            sent.
          </p>
        </div>
        {phraseInput && (
          <button
            type="button"
            onClick={() => onChangePhrase('')}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            Clear Phrase
          </button>
        )}
      </div>

      <textarea
        rows={3}
        value={phraseInput}
        onChange={(e) => onChangePhrase(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        placeholder="Paste a 12, 15, 18, 21, or 24-word mnemonic phrase in any of the 10 BIP-39 languages..."
        className="w-full p-3 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
      />

      {inspection.wordCount > 0 && (
        <div className="space-y-5">
          <div className="p-4 rounded-md bg-slate-950 border border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs font-mono tabular-nums">
            <div>
              <p className="text-slate-400 font-sans">Word Count</p>
              <p
                className={`text-sm font-semibold mt-0.5 ${
                  inspection.validWordCount
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {inspection.wordCount} (
                {inspection.validWordCount ? 'Valid' : 'Invalid'})
              </p>
            </div>
            <div>
              <p className="text-slate-400 font-sans">Entropy Bits</p>
              <p className="text-sm font-semibold text-slate-100 mt-0.5">
                {inspection.entropyBits} bits
              </p>
            </div>
            <div>
              <p className="text-slate-400 font-sans">Checksum Bits</p>
              <p className="text-sm font-semibold text-slate-100 mt-0.5">
                {inspection.checksumBits} bits
              </p>
            </div>
            <div>
              <p className="text-slate-400 font-sans">Detected Language</p>
              <p className="text-sm font-semibold text-sky-400 mt-0.5 font-sans">
                {detectedLangLabel}
              </p>
            </div>
            <div>
              <p className="text-slate-400 font-sans">Overall Checksum</p>
              <div className="mt-0.5 flex items-center gap-1.5 font-sans font-semibold text-sm">
                {inspection.checksumValid ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Valid</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <XCircle className="w-4 h-4" />
                    <span>Invalid</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Word Breakdown (Position · Word · Index · 11-Bit Binary)
              </span>
              <span>
                <span className="text-emerald-400">Valid</span> ·{' '}
                <span className="text-amber-400">
                  Duplicate ({inspection.duplicateCount})
                </span>{' '}
                ·{' '}
                <span className="text-rose-400">
                  Unknown ({inspection.unknownWords.length})
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {inspection.chips.map((chip) => (
                <div
                  key={`${chip.position}-${chip.word}`}
                  className={`p-2.5 rounded-md border font-mono text-xs space-y-1 ${CHIP_STYLES[chip.status]}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 tabular-nums">
                      #{String(chip.position).padStart(2, '0')}
                    </span>
                    <span className="font-semibold text-sm">{chip.word}</span>
                    <span className="text-[11px] uppercase tracking-wide opacity-80">
                      {chip.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] opacity-85 tabular-nums">
                    <span>
                      Idx:{' '}
                      {chip.index !== null
                        ? String(chip.index).padStart(4, '0')
                        : 'N/A'}
                    </span>
                    <span>{chip.binary11 ?? '-----------'}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {inspection.unknownWords.length > 0 && (
            <div className="p-4 rounded-md bg-slate-950 border border-rose-500/40 space-y-3 text-xs">
              <div className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                <ShieldAlert className="w-4 h-4" />
                <span>
                  Unknown Words — Nearest Prefix & Edit-Distance-1 Suggestions
                </span>
              </div>
              <div className="space-y-2.5">
                {inspection.unknownWords.map((u) => (
                  <div
                    key={`${u.position}-${u.word}`}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="font-mono text-rose-300">
                      Word #{u.position} &ldquo;{u.word}&rdquo; →
                    </span>
                    {u.suggestions.length > 0 ? (
                      u.suggestions.map((sug) => (
                        <button
                          key={sug.index}
                          type="button"
                          onClick={() =>
                            handleReplaceWord(u.position, sug.word)
                          }
                          className="px-2 py-1 font-mono text-xs bg-slate-900 border border-slate-700 rounded hover:border-sky-400 text-slate-200 cursor-pointer"
                          title={`Replace word #${u.position} with ${sug.word}`}
                        >
                          {sug.word}{' '}
                          <span className="text-slate-500">
                            (#{String(sug.index).padStart(4, '0')})
                          </span>
                        </button>
                      ))
                    ) : (
                      <span className="text-slate-500">
                        No close prefix or edit-distance-1 matches found
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
