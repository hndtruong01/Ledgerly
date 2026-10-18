// components/vault/wordlist-panel.tsx — Offline BIP-39 phrase generator, phrase inspector, final-word checksum helper, and 10-language virtualized wordlist directory
'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  type Bip39LanguageId,
  buildGeneratedPhraseChips,
  inspectPhraseDetailed,
} from '@/lib/bip39'
import { GeneratePhraseSection } from '@/components/vault/generate-phrase-section'
import { PhraseInspectorSection } from '@/components/vault/phrase-inspector-section'
import { FinalWordHelper } from '@/components/vault/final-word-helper'
import { WordlistDirectorySection } from '@/components/vault/wordlist-directory-section'

const PHRASE_IDLE_CLEAR_MS = 60_000

export const WordlistPanel = (): React.ReactElement => {
  const [selectedLanguage, setSelectedLanguage] =
    useState<Bip39LanguageId>('english')
  const [generatedPhrase, setGeneratedPhrase] = useState<string>('')
  const [phraseInput, setPhraseInput] = useState<string>('')

  useEffect(() => {
    if (!phraseInput.trim()) {
      return
    }
    const timer = setTimeout(() => {
      setPhraseInput('')
    }, PHRASE_IDLE_CLEAR_MS)

    return () => clearTimeout(timer)
  }, [phraseInput])

  const highlightedIndices = useMemo((): ReadonlySet<number> => {
    const indices = new Set<number>()
    for (const chip of buildGeneratedPhraseChips(
      generatedPhrase,
      selectedLanguage
    )) {
      indices.add(chip.index)
    }
    for (const chip of inspectPhraseDetailed(phraseInput, selectedLanguage)
      .chips) {
      if (chip.index !== null) {
        indices.add(chip.index)
      }
    }
    return indices
  }, [generatedPhrase, phraseInput, selectedLanguage])

  return (
    <div className="space-y-8">
      <GeneratePhraseSection
        selectedLanguage={selectedLanguage}
        generatedPhrase={generatedPhrase}
        onUpdateGeneratedPhrase={setGeneratedPhrase}
      />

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

      <WordlistDirectorySection
        selectedLanguage={selectedLanguage}
        onSelectLanguage={setSelectedLanguage}
        highlightedIndices={highlightedIndices}
      />
    </div>
  )
}
