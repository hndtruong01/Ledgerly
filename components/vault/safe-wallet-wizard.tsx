// components/vault/safe-wallet-wizard.tsx — Master coordinator for the Safe Wallet generation wizard
'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, ShieldCheck } from 'lucide-react'
import {
  doubleDeriveAddress,
  generateMnemonicFromEntropy,
  getChallengeWordIndices,
  mixEntropy,
  performReadinessCheck,
  type ReadinessCheckResult,
} from '@/lib/safe-wallet'
import { SafeWalletChecklist } from '@/components/vault/safe-wallet-checklist'
import { SafeWalletEntropy } from '@/components/vault/safe-wallet-entropy'
import { SafeWalletReveal } from '@/components/vault/safe-wallet-reveal'
import { SafeWalletChallenge } from '@/components/vault/safe-wallet-challenge'
import { SafeWalletComplete } from '@/components/vault/safe-wallet-complete'

export type SafeWalletStep = 'checklist' | 'entropy' | 'reveal' | 'challenge' | 'complete'

const STEP_LABELS: Record<SafeWalletStep, string> = {
  checklist: '1. Readiness', entropy: '2. Entropy', reveal: '3. Reveal', challenge: '4. Verify', complete: '5. Complete',
}
const STEPS_ORDER: SafeWalletStep[] = ['checklist', 'entropy', 'reveal', 'challenge', 'complete']

export const SafeWalletWizard = (): React.ReactElement => {
  const [step, setStep] = useState<SafeWalletStep>('checklist')
  const [readiness, setReadiness] = useState<ReadinessCheckResult>({
    offline: false, extensionsDetected: false, screenShareHint: false, detectedExtensions: [],
  })
  const [checkingReadiness, setCheckingReadiness] = useState<boolean>(true)
  const [wordCount, setWordCount] = useState<12 | 24>(12)
  const [generating, setGenerating] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  // Ephemeral cryptographic state: strictly wiped on leave / unmount
  const [mnemonic, setMnemonic] = useState<string>('')
  const [words, setWords] = useState<string[]>([])
  const [derivedAddress, setDerivedAddress] = useState<string>('')

  const refreshReadiness = useCallback(async () => {
    setCheckingReadiness(true)
    try {
      setReadiness(await performReadinessCheck())
    } finally {
      setCheckingReadiness(false)
    }
  }, [])

  useEffect(() => { void refreshReadiness() }, [refreshReadiness])

  const wipeEphemeralState = useCallback(() => {
    setMnemonic(''); setWords([]); setDerivedAddress(''); setError(null)
  }, [])

  useEffect(() => { return () => { wipeEphemeralState() } }, [wipeEphemeralState])

  const handleGenerate = (userInput: string) => {
    setGenerating(true); setError(null)
    try {
      const mixedEntropy = mixEntropy(userInput, wordCount)
      const generatedPhrase = generateMnemonicFromEntropy(mixedEntropy)
      const derivation = doubleDeriveAddress(generatedPhrase)
      if (!derivation.matches) {
        throw new Error(`Derivation mismatch: viem (${derivation.addressViem}) vs noble (${derivation.addressNoble})`)
      }
      setMnemonic(generatedPhrase)
      setWords(generatedPhrase.split(' '))
      setDerivedAddress(derivation.address)
      setStep('reveal')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed')
    } finally {
      setGenerating(false)
    }
  }

  const challengePositions = getChallengeWordIndices(wordCount)

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-sky-400" />
            <h1 className="text-base sm:text-lg font-bold text-slate-100">Safe Cold Wallet Generator</h1>
          </div>
          <span className="text-xs font-mono text-slate-400">{STEP_LABELS[step]}</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {STEPS_ORDER.map((s, idx) => {
            const currentIdx = STEPS_ORDER.indexOf(step)
            return (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all ${
                  idx === currentIdx ? 'bg-sky-400' : idx < currentIdx ? 'bg-emerald-400' : 'bg-slate-800'
                }`}
              />
            )
          })}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-950/20 text-rose-300 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="p-5 sm:p-7 rounded-2xl bg-slate-900/60 border border-slate-800 shadow-xl">
        {step === 'checklist' && (
          <SafeWalletChecklist
            readiness={readiness} checking={checkingReadiness}
            onRefresh={() => void refreshReadiness()} onProceed={() => setStep('entropy')}
          />
        )}
        {step === 'entropy' && (
          <SafeWalletEntropy
            wordCount={wordCount} onChangeWordCount={setWordCount}
            onGenerate={handleGenerate} onBack={() => setStep('checklist')} generating={generating}
          />
        )}
        {step === 'reveal' && (
          <SafeWalletReveal
            words={words} onCompleteReveal={() => setStep('challenge')}
            onAbort={() => { wipeEphemeralState(); setStep('checklist') }}
          />
        )}
        {step === 'challenge' && (
          <SafeWalletChallenge
            words={words} challengeIndices={challengePositions}
            onVerified={() => setStep('complete')} onRestart={() => { wipeEphemeralState(); setStep('entropy') }}
          />
        )}
        {step === 'complete' && (
          <SafeWalletComplete
            address={derivedAddress} mnemonic={mnemonic}
            onFinishAndWipe={() => { wipeEphemeralState(); setStep('checklist') }}
          />
        )}
      </div>
    </div>
  )
}
