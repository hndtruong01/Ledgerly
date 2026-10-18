// components/vault/generate-phrase-section.tsx — Ephemeral offline BIP-39 phrase generator with 12/24 word selector, numbered chips, address derivation, and 60s idle auto-clear
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, Copy, Sparkles, Trash2 } from 'lucide-react'
import {
  type Bip39LanguageId,
  buildGeneratedPhraseChips,
  generate,
  type GeneratedPhraseChip,
  validate,
} from '@/lib/bip39'
import type { MnemonicWordCount } from '@/types/wallet'
import { GeneratedPhraseDeriveStep } from '@/components/vault/generated-phrase-derive-step'

const IDLE_AUTO_CLEAR_SECONDS = 60

export interface GeneratePhraseSectionProps {
  selectedLanguage: Bip39LanguageId
  generatedPhrase: string
  onUpdateGeneratedPhrase: (phrase: string) => void
}

export const GeneratePhraseSection = ({
  selectedLanguage,
  generatedPhrase,
  onUpdateGeneratedPhrase,
}: GeneratePhraseSectionProps): React.ReactElement => {
  const [wordCountOption, setWordCountOption] = useState<MnemonicWordCount>(12)
  const [copied, setCopied] = useState<boolean>(false)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(
    IDLE_AUTO_CLEAR_SECONDS
  )

  const chips: GeneratedPhraseChip[] = useMemo(
    () => buildGeneratedPhraseChips(generatedPhrase, selectedLanguage),
    [generatedPhrase, selectedLanguage]
  )

  const resetIdleTimer = useCallback((): void => {
    setSecondsRemaining(IDLE_AUTO_CLEAR_SECONDS)
  }, [])

  useEffect(() => {
    if (!generatedPhrase.trim()) {
      return
    }
    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          onUpdateGeneratedPhrase('')
          setCopied(false)
          return IDLE_AUTO_CLEAR_SECONDS
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [generatedPhrase, onUpdateGeneratedPhrase])

  const handleGenerate = (count: MnemonicWordCount = wordCountOption): void => {
    setWordCountOption(count)
    const freshPhrase = generate(count, selectedLanguage)
    if (!validate(freshPhrase, selectedLanguage)) {
      return
    }
    onUpdateGeneratedPhrase(freshPhrase)
    setCopied(false)
    setSecondsRemaining(IDLE_AUTO_CLEAR_SECONDS)
  }

  const handleCopy = async (): Promise<void> => {
    if (!generatedPhrase) return
    try {
      await navigator.clipboard.writeText(generatedPhrase)
      setCopied(true)
      setSecondsRemaining(IDLE_AUTO_CLEAR_SECONDS)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const handleClear = (): void => {
    onUpdateGeneratedPhrase('')
    setCopied(false)
    setSecondsRemaining(IDLE_AUTO_CLEAR_SECONDS)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Generate Phrase (Offline CSPRNG)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Generates a checksum-valid BIP-39 mnemonic via @scure/bip39
            (crypto.getRandomValues only). Never stored or sent.{' '}
            <span className="text-slate-300 font-medium">
              For real wallets, use the{' '}
              <Link
                href="/wallets"
                className="text-sky-400 underline hover:text-sky-300"
              >
                Wallets page
              </Link>
              .
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Mnemonic word count selector"
            className="inline-flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-md"
          >
            <button
              type="button"
              onClick={() => setWordCountOption(12)}
              className={`px-3 py-1 text-xs font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                wordCountOption === 12
                  ? 'bg-slate-800 text-sky-400 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              12 words
            </button>
            <button
              type="button"
              onClick={() => setWordCountOption(24)}
              className={`px-3 py-1 text-xs font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                wordCountOption === 24
                  ? 'bg-slate-800 text-sky-400 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              24 words
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleGenerate(wordCountOption)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 rounded-md hover:bg-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Select</span>
          </button>

          {generatedPhrase && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Clear</span>
              </button>
            </>
          )}
        </div>
      </div>

      {chips.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <span>
              Generated {chips.length} words · Highlighted in directory below
            </span>
            <span className="text-amber-400">
              Auto-clears in {secondsRemaining}s idle
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {chips.map((chip) => (
              <div
                key={`${chip.position}-${chip.word}`}
                className="p-2.5 rounded-md bg-slate-950 border border-sky-500/40 font-mono text-xs flex flex-col justify-between gap-1"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-slate-500 tabular-nums">
                    #{String(chip.position).padStart(2, '0')}
                  </span>
                  <span className="text-slate-100 font-semibold truncate">
                    {chip.word}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-sky-400/90 tabular-nums">
                  <span>Idx #{String(chip.index).padStart(4, '0')}</span>
                  <span className="text-slate-500">{chip.binary11}</span>
                </div>
              </div>
            ))}
          </div>

          <GeneratedPhraseDeriveStep
            key={generatedPhrase}
            generatedPhrase={generatedPhrase}
            onActivity={resetIdleTimer}
          />
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Choose 12 words or 24 words and click Select to generate an ephemeral
          BIP-39 phrase, highlight its indices in the wordlist directory, and
          derive EVM addresses.
        </p>
      )}
    </section>
  )
}
