// components/vault/recovery-result-card.tsx — Masked recovered phrase with 15s auto-hide reveal, matched path/index, address type badge, canonical save to wallets, and no-match checklist
'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, Copy, Eye, EyeOff, PlusCircle, ShieldCheck } from 'lucide-react'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { getStorageBackend } from '@/lib/storage-backend'
import { applySourcePrefixToLabel, readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'
import { useWalletStore } from '@/store/wallets'

interface RecoveryResultCardProps {
  phrase: string; recoveredWords: Array<{ index: number; word: string }>
  address: string; matchedPath: string; matchedIndex: number; tested: number; elapsedMs: number
  sourcePrefix?: string; onChangeSourcePrefix?: (val: string) => void
}

const REVEAL_DURATION_SEC = 15

const NO_MATCH_CAUSES: ReadonlyArray<{ title: string; detail: string }> = [
  { title: 'Wrong order', detail: 'Words may be transposed in positions beyond adjacent pairs.' },
  { title: 'Wrong word', detail: 'Another known word slot may contain a typo or substitution.' },
  { title: 'Different path', detail: "Try switching between MetaMask (m/44'/60'/0'/0/{i}), Ledger Live (m/44'/60'/{i}'/0/0), and Legacy (m/44'/60'/0'/{i}) or widening index range (0–20)." },
  { title: 'Passphrase', detail: 'A BIP-39 passphrase (25th word) may have been used during wallet creation.' },
  { title: 'Other chain', detail: 'The address may originate from a non-EVM curve or smart account.' },
]

export const RecoveryNoMatchCard = ({ tested, elapsedMs }: { tested: number; elapsedMs: number }): React.ReactElement => (
  <div className="border border-amber-800/70 bg-amber-950/20 rounded-lg p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-900/50 pb-3">
      <div className="flex items-center gap-2 text-amber-300">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <h3 className="text-sm font-semibold">No Match Found After Searching {tested.toLocaleString()} Candidates ({(elapsedMs / 1000).toFixed(2)}s)</h3>
      </div>
    </div>
    <p className="text-xs text-slate-300 font-medium">Checklist of potential causes to verify:</p>
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
      {NO_MATCH_CAUSES.map((item) => (
        <li key={item.title} className="flex items-start gap-2 p-2.5 rounded border border-slate-800 bg-slate-950/70 text-xs">
          <span className="mt-0.5 w-4 h-4 rounded border border-amber-600/60 bg-amber-950/50 text-amber-300 flex items-center justify-center text-[10px] font-mono shrink-0">?</span>
          <div>
            <span className="font-semibold text-slate-100">{item.title}: </span>
            <span className="text-slate-400">{item.detail}</span>
          </div>
        </li>
      ))}
    </ul>
    <div className="flex items-center gap-2 pt-1 text-xs text-sky-300/90 font-medium">
      <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
      <span>Verify with a trusted offline wallet before funding.</span>
    </div>
  </div>
)

export const RecoveryResultCard = ({
  phrase, recoveredWords, address, matchedPath, matchedIndex, tested, elapsedMs, sourcePrefix: externalPrefix, onChangeSourcePrefix,
}: RecoveryResultCardProps): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const [isRevealed, setIsRevealed] = useState<boolean>(false), [secondsLeft, setSecondsLeft] = useState<number>(0)
  const [copiedType, setCopiedType] = useState<'phrase' | null>(null), [savedSuccess, setSavedSuccess] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false), [saveError, setSaveError] = useState<string | null>(null)
  const [localPrefix, setLocalPrefix] = useState<string>(() => readSourcePrefix('recover'))
  const [walletLabel, setWalletLabel] = useState<string>('Recovered')
  const activePrefix = externalPrefix !== undefined ? externalPrefix : localPrefix

  useEffect(() => {
    if (!isRevealed) return
    const interval = setInterval(() => {
      setSecondsLeft((prev) => { if (prev <= 1) { setIsRevealed(false); return 0 }; return prev - 1 })
    }, 1000)
    const handleVisibility = (): void => { if (document.visibilityState === 'hidden') { setIsRevealed(false); setSecondsLeft(0) } }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', handleVisibility) }
  }, [isRevealed])

  const handleToggleReveal = (): void => {
    if (isRevealed) { setIsRevealed(false); setSecondsLeft(0) } else { setIsRevealed(true); setSecondsLeft(REVEAL_DURATION_SEC) }
  }

  const words = phrase.split(' '), recoveredIndices = new Set(recoveredWords.map((r) => r.index))

  const handleCopyPhrase = async (): Promise<void> => {
    await navigator.clipboard.writeText(phrase); setCopiedType('phrase'); setTimeout(() => setCopiedType(null), 2000)
  }

  const handleSaveToWallets = async (): Promise<void> => {
    if (savedSuccess || isSaving) return
    setIsSaving(true); setSaveError(null)
    try {
      const walletId = crypto.randomUUID(), batchId = address.slice(2, 8).toLowerCase() || 'rec01'
      const prefixed = applySourcePrefixToLabel(walletLabel, activePrefix, 'Recovered').replace(/[-_\s]+$/, '') || 'Recovered'
      const canonicalLabel = formatCanonicalWalletLabel(prefixed, batchId, matchedIndex + 1)
      const prog = await getStorageBackend('recover').save([
        { id: walletId, label: canonicalLabel, chain: 'ethereum', family: 'evm', address, batchId, tracked: false, type: 'seed', secretType: 'seed', secret: phrase, derivationPath: matchedPath, isVaultRecovery: true },
      ], undefined, { source: 'recover', actionType: 'manual-save' })
      if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
      await addWallet({ id: walletId, label: canonicalLabel, labelPrefix: prefixed, batchId, index: matchedIndex + 1, batchTag: prefixed, chain: 'ethereum', address, derivationPath: matchedPath, type: 'seed', seedPhrase: phrase, isVaultRecovery: true, skipRemoteSync: true })
      setSavedSuccess(true)
    } catch (err: unknown) { setSaveError(err instanceof Error ? err.message : 'Not saved, retry') }
    finally { setIsSaving(false) }
  }

  return (
    <div className="border border-emerald-800/80 bg-emerald-950/20 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
        <div className="flex items-center gap-2 text-emerald-400">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <h3 className="text-base font-semibold text-slate-100">Seed Phrase Recovered Successfully</h3>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          Tested {tested.toLocaleString()} candidates in {(elapsedMs / 1000).toFixed(2)}s
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-md bg-slate-950/80 border border-slate-800 text-xs font-mono">
        <div>
          <span className="text-slate-500 block text-[10px]">Matched Address</span>
          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
            <span className="text-sky-400 font-semibold break-all">{address}</span>
            <ActivityTypeBadge chain="ethereum" address={address} />
          </div>
        </div>
        <div>
          <span className="text-slate-500 block text-[10px]">Matched Derivation Path</span>
          <span className="text-emerald-300 font-semibold">{matchedPath}</span>
        </div>
        <div>
          <span className="text-slate-500 block text-[10px]">Matched Address Index</span>
          <span className="text-amber-300 font-semibold">Index #{matchedIndex}</span>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Recovered Mnemonic {isRevealed ? `(Auto-hides in ${secondsLeft}s)` : '(Masked)'}:
          </span>
          <button
            type="button"
            onClick={handleToggleReveal}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded border border-emerald-600/60 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60 transition-colors cursor-pointer"
          >
            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{isRevealed ? `Hide (${secondsLeft}s)` : 'Reveal (15s)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 bg-slate-950/80 border border-slate-800 p-3 rounded-lg">
          {words.map((w, idx) => (
            <div
              key={idx}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs font-mono border ${recoveredIndices.has(idx) ? 'bg-emerald-950/60 border-emerald-500/80 text-emerald-300 font-semibold' : 'bg-slate-900/80 border-slate-800 text-slate-300'}`}
            >
              <span className="text-[10px] text-slate-500 mr-1.5">{idx + 1}.</span>
              <span className="truncate">{isRevealed ? w : '••••••'}</span>
            </div>
          ))}
        </div>
      </div>

      {saveError && <p className="text-xs text-rose-400 font-mono">{saveError}</p>}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-emerald-900/50">
        <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
          <span>Verify with a trusted offline wallet before funding.</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="text" value={activePrefix} onChange={(e) => { const c = writeSourcePrefix('recover', e.target.value); setLocalPrefix(c); onChangeSourcePrefix?.(c) }} placeholder="R- (clear to omit)" title="Source prefix (default R-)" className="w-24 sm:w-20 px-2 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded-md text-slate-100" />
          <input type="text" value={walletLabel} onChange={(e) => setWalletLabel(e.target.value)} placeholder="Recovered" title="Wallet label base" className="w-32 sm:w-28 px-2.5 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded-md text-slate-100" />
          <button type="button" onClick={() => void handleCopyPhrase()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors cursor-pointer">
            {copiedType === 'phrase' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            <span>Copy Full Phrase</span>
          </button>
          <button type="button" onClick={() => void handleSaveToWallets()} disabled={savedSuccess || isSaving} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md transition-colors cursor-pointer">
            {savedSuccess ? <Check className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5" />}
            <span>{savedSuccess ? 'Saved to Wallets' : isSaving ? 'Saving...' : 'Save to Wallets'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
