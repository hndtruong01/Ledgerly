// app/wordlist/page.tsx — Offline BIP-39 2048-word reference and mnemonic phrase checksum verifier page
import { WordlistPanel } from '@/components/vault/wordlist-panel'

const WordlistPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          BIP-39 Wordlist & Offline Phrase Inspector
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Search all 2,048 English BIP-39 words with index and prefix
          autocomplete, or verify mnemonic word membership and checksum validity
          entirely offline without storage or network activity.
        </p>
      </div>

      <WordlistPanel />
    </main>
  )
}

export default WordlistPage
