// components/vault/wordlist-panel.tsx — Three-tab offline BIP-39 workbench (Generate, Inspect, Directory) with URL tab synchronization
'use client'

import { useEffect, useMemo, useState } from 'react'
import { BookOpen, Layers, SearchCheck } from 'lucide-react'
import {
  type Bip39LanguageId,
  inspectPhraseDetailed,
} from '@/lib/bip39'
import { parseUrlStateForPage } from '@/lib/url-state'
import { BatchGeneratorSection } from '@/components/vault/batch-generator-section'
import { PhraseInspectorSection } from '@/components/vault/phrase-inspector-section'
import { FinalWordHelper } from '@/components/vault/final-word-helper'
import { WordlistDirectorySection } from '@/components/vault/wordlist-directory-section'

export type WordlistTabId = 'generate' | 'inspect' | 'directory'

const PHRASE_IDLE_CLEAR_MS = 60_000

const inMemoryTabState: { current: WordlistTabId } = { current: 'generate' }

const TABS: ReadonlyArray<{
  id: WordlistTabId
  label: string
  shortHint: string
  Icon: typeof Layers
}> = [
  {
    id: 'generate',
    label: 'Generate',
    shortHint: 'Batch offline phrase & address generator',
    Icon: Layers,
  },
  {
    id: 'inspect',
    label: 'Inspect',
    shortHint: 'Checksum & final-word calculator',
    Icon: SearchCheck,
  },
  {
    id: 'directory',
    label: 'Directory',
    shortHint: '2,048-word multi-language reference',
    Icon: BookOpen,
  },
]

export const WordlistPanel = (): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<WordlistTabId>(() => {
    if (typeof window !== 'undefined' && window.location.search) {
      const parsed = parseUrlStateForPage('wordlist', window.location.search)
      inMemoryTabState.current = parsed.state.tab
      return parsed.state.tab
    }
    return inMemoryTabState.current
  })
  const [selectedLanguage, setSelectedLanguage] = useState<Bip39LanguageId>('english')
  const [phraseInput, setPhraseInput] = useState<string>('')

  useEffect(() => {
    inMemoryTabState.current = activeTab
  }, [activeTab])

  const handleSelectTab = (tab: WordlistTabId): void => {
    setActiveTab(tab)
  }

  useEffect(() => {
    if (!phraseInput.trim()) return
    const timer = setTimeout(() => {
      setPhraseInput('')
    }, PHRASE_IDLE_CLEAR_MS)

    return () => clearTimeout(timer)
  }, [phraseInput])

  const highlightedIndices = useMemo((): ReadonlySet<number> => {
    const indices = new Set<number>()
    for (const chip of inspectPhraseDetailed(phraseInput, selectedLanguage).chips) {
      if (chip.index !== null) {
        indices.add(chip.index)
      }
    }
    return indices
  }, [phraseInput, selectedLanguage])

  return (
    <div className="space-y-6 min-w-0">
      <div className="sticky top-0 z-20 -mx-1 px-1 py-2 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div
          role="tablist"
          aria-label="Wordlist and Phrase Tools Tabs"
          className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-1.5 bg-slate-900/80 p-1.5 rounded-lg border border-slate-800 w-full sm:w-fit"
        >
          {TABS.map(({ id, label, shortHint, Icon }) => {
            const isSelected = activeTab === id
            return (
              <button
                key={id}
                role="tab"
                type="button"
                id={`tab-${id}`}
                title={shortHint}
                aria-selected={isSelected}
                aria-controls={`panel-${id}`}
                onClick={() => handleSelectTab(id)}
                className={`wallets-btn-press inline-flex items-center justify-center gap-2 px-2.5 sm:px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 ${
                  isSelected
                    ? 'bg-sky-400 text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div
        id="panel-generate"
        role="tabpanel"
        aria-labelledby="tab-generate"
        className={
          activeTab === 'generate'
            ? 'wordlist-tab-slide-fade space-y-6 focus-visible:outline-none'
            : 'hidden'
        }
      >
        <BatchGeneratorSection activeTab={activeTab} onTabChange={handleSelectTab} />
      </div>

      {activeTab === 'inspect' && (
        <div
          id="panel-inspect"
          role="tabpanel"
          aria-labelledby="tab-inspect"
          className="wordlist-tab-slide-fade space-y-6 focus-visible:outline-none"
        >
          {!phraseInput.trim() && (
            <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/40 px-4 py-3 text-xs text-slate-400">
              <span className="font-medium text-slate-300">No phrase entered yet:</span>{' '}
              Paste a 12–24 word mnemonic below to inspect 11-bit indices and checksum bits, or compute valid final checksum words.
            </div>
          )}

          <PhraseInspectorSection
            phraseInput={phraseInput}
            onChangePhrase={setPhraseInput}
            selectedLanguage={selectedLanguage}
            onDetectedLanguage={setSelectedLanguage}
          />

          <FinalWordHelper
            selectedLanguage={selectedLanguage}
            onInspectCompletedPhrase={setPhraseInput}
          />
        </div>
      )}

      {activeTab === 'directory' && (
        <div
          id="panel-directory"
          role="tabpanel"
          aria-labelledby="tab-directory"
          className="wordlist-tab-slide-fade space-y-6 focus-visible:outline-none"
        >
          <WordlistDirectorySection
            selectedLanguage={selectedLanguage}
            onSelectLanguage={setSelectedLanguage}
            highlightedIndices={highlightedIndices}
          />
        </div>
      )}
    </div>
  )
}
