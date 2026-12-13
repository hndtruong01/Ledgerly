// components/vault/wordlist-fixed-last-word-control.tsx — Optional cosmetic fixed-last-word control (1-in-16 / 1-in-256 checksum rejection)
'use client'

import { useMemo, useState } from 'react'
import { Info, Lock } from 'lucide-react'
import { INDEXED_ENGLISH_WORDLIST } from '@/lib/bip39'
import {
  DEFAULT_FIXED_LAST_WORD,
  getFixedLastWordRejectionLabel,
  isValidBip39EnglishWord,
  resolveFixedLastWordIndex,
} from '@/lib/bip39-fixed-last-word'
import type { BatchSecretType } from '@/lib/batch-generator-worker'
import type { WordPoolSourceMode } from '@/lib/custom-pool'
import type { WordlistOrderingMode } from '@/lib/wordlist-sequential'
import type { MnemonicWordCount } from '@/types/wallet'

export interface FixedLastWordSetting {
  enabled: boolean
  word: string
}

export interface WordlistFixedLastWordControlProps {
  setting: FixedLastWordSetting
  onChange: (next: FixedLastWordSetting) => void
  onSwitchToRandomSeed: () => void
  wordCount: MnemonicWordCount
  orderingMode: WordlistOrderingMode
  secretType: BatchSecretType
  sourceMode: WordPoolSourceMode
  disabled?: boolean
}

export const WordlistFixedLastWordControl = ({
  setting,
  onChange,
  onSwitchToRandomSeed,
  wordCount,
  orderingMode,
  secretType,
  sourceMode,
  disabled = false,
}: WordlistFixedLastWordControlProps): React.ReactElement => {
  const [filterQuery, setFilterQuery] = useState<string>('')
  const isRandomSeedFull =
    orderingMode === 'random' && secretType === 'seed' && sourceMode === 'full-bip39'
  const rejectionLabel = getFixedLastWordRejectionLabel(wordCount)
  const selectedValid = isValidBip39EnglishWord(setting.word)
  const selectedIndex = resolveFixedLastWordIndex(setting.word)

  const filteredWords = useMemo(() => {
    const clean = filterQuery.trim().toLowerCase()
    if (!clean) return INDEXED_ENGLISH_WORDLIST
    const matches = INDEXED_ENGLISH_WORDLIST.filter(
      (item) => item.word.startsWith(clean) || String(item.index) === clean
    )
    if (selectedValid && !matches.some((item) => item.word === setting.word)) {
      const current = INDEXED_ENGLISH_WORDLIST[selectedIndex]
      return current ? [current, ...matches] : matches
    }
    return matches
  }, [filterQuery, selectedValid, selectedIndex, setting.word])

  const handleToggle = (checked: boolean): void => {
    const nextWord = selectedValid ? setting.word.trim().toLowerCase() : DEFAULT_FIXED_LAST_WORD
    if (checked && !isRandomSeedFull) onSwitchToRandomSeed()
    onChange({ enabled: checked, word: nextWord })
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            disabled={disabled}
            checked={setting.enabled}
            onChange={(e) => handleToggle(e.target.checked)}
            className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-sky-400 cursor-pointer disabled:opacity-50"
          />
          <Lock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Fix last word (word {wordCount})</span>
          <span className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 font-mono text-[11px] text-amber-300">
            {rejectionLabel} rejection rate
          </span>
        </label>

        {setting.enabled && !isRandomSeedFull && (
          <div className="inline-flex items-center gap-2 text-[11px] text-amber-300">
            <span>Paused outside Random · Seed · Full BIP-39</span>
            <button
              type="button"
              disabled={disabled}
              onClick={onSwitchToRandomSeed}
              className="px-2 py-0.5 rounded border border-amber-600/60 bg-amber-950/40 hover:bg-amber-900/50 text-amber-200 cursor-pointer disabled:opacity-40"
            >
              Use Random Seed
            </button>
          </div>
        )}
      </div>

      {setting.enabled && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            aria-label="Filter BIP-39 target word"
            disabled={disabled}
            value={filterQuery}
            onChange={(e) => {
              const q = e.target.value
              setFilterQuery(q)
              const clean = q.trim().toLowerCase()
              if (isValidBip39EnglishWord(clean)) {
                onChange({ enabled: true, word: clean })
              }
            }}
            placeholder="Filter BIP-39 words or index (0–2047)..."
            className="min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50"
          />
          <select
            aria-label="Target last BIP-39 word"
            disabled={disabled}
            value={selectedValid ? setting.word.trim().toLowerCase() : DEFAULT_FIXED_LAST_WORD}
            onChange={(e) => onChange({ enabled: true, word: e.target.value })}
            className="min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer"
          >
            {filteredWords.map((item) => (
              <option key={item.index} value={item.word}>
                #{item.index} — {item.word}
              </option>
            ))}
          </select>
        </div>
      )}

      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-400">
        <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
        <span>
          Cosmetic constraint on word {wordCount} only ({wordCount === 24 ? '1-in-256' : '1-in-16'} rejection rate):
          generator draws random entropy and retries until the checksum word matches. It does not
          target or narrow words 1–{wordCount - 1}, and it is not a search shortcut.
        </span>
      </p>
    </div>
  )
}
