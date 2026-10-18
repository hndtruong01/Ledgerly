// components/vault/wordlist-panel.tsx — Offline BIP-39 phrase inspector, final-word checksum helper, and 10-language virtualized wordlist directory
'use client'

import { useEffect, useState } from 'react'
import type { Bip39LanguageId } from '@/lib/bip39'
import { PhraseInspectorSection } from '@/components/vault/phrase-inspector-section'
import { FinalWordHelper } from '@/components/vault/final-word-helper'
import { WordlistDirectorySection } from '@/components/vault/wordlist-directory-section'

const PHRASE_IDLE_CLEAR_MS = 60_000

export const WordlistPanel = (): React.ReactElement => {
  const [selectedLanguage, setSelectedLanguage] =
    useState<Bip39LanguageId>('english')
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

  return (
    <div className="space-y-8">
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
      />
    </div>
  )
}
