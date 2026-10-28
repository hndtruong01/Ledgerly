// components/vault/wallet-form.tsx — Generate or import BIP-39 mnemonic, multi-chain compatibility panel, and non-EVM verification gate
'use client'

import { useEffect, useMemo, useState } from 'react'
import { KeyRound, Plus, RefreshCw } from 'lucide-react'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CompatibilityPanel } from '@/components/vault/compatibility-panel'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { generate, getWordCount, normalizeMnemonic, validate } from '@/lib/bip39'
import { saveWalletsChunkedBulk, type BulkSaveProgress } from '@/lib/bulk-sync-client'
import { CHAIN_COMPATIBILITY_SPECS, deriveFirstAddressForCompat, getChainCompatibility } from '@/lib/chains/compatibility'
import { DEFAULT_DERIVATION_PATH, previewDerivation } from '@/lib/derive'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { useWalletStore } from '@/store/wallets'
import type { DerivedWalletPreview, MnemonicWordCount, SupportedChain } from '@/types/wallet'

export const WalletForm = (): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)

  const [mode, setMode] = useState<'generate' | 'import'>('generate')
  const [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [mnemonic, setMnemonic] = useState<string>('')
  const [label, setLabel] = useState<string>('')
  const [chain, setChain] = useState<SupportedChain>('ethereum')
  const [derivationPath, setDerivationPath] = useState<string>(DEFAULT_DERIVATION_PATH)
  const [verifiedNonEvm, setVerifiedNonEvm] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [formMessage, setFormMessage] = useState<{ text: string; isError?: boolean } | null>(null)

  useEffect(() => {
    queueMicrotask(() => setMnemonic(generate(12)))
  }, [])

  const normalizedPhrase = normalizeMnemonic(mnemonic)
  const isMnemonicValid = validate(normalizedPhrase)
  const currentWords = getWordCount(normalizedPhrase)
  const compatSpec = getChainCompatibility(chain)
  const isNonEvm = compatSpec ? !compatSpec.isEvm : false

  const derivation: DerivedWalletPreview = useMemo(() => {
    if (!normalizedPhrase || !isMnemonicValid) {
      return { address: '', derivationPath, isValid: false, error: normalizedPhrase ? 'Invalid BIP-39 mnemonic checksum' : null }
    }
    if (!isNonEvm) {
      return previewDerivation(normalizedPhrase, derivationPath)
    }
    try {
      const derived = deriveFirstAddressForCompat(chain, normalizedPhrase, derivationPath)
      return { address: derived.address, derivationPath: derived.path, isValid: Boolean(derived.address), error: null }
    } catch (err) {
      return { address: '', derivationPath, isValid: false, error: err instanceof Error ? err.message : 'Derivation failed' }
    }
  }, [normalizedPhrase, isMnemonicValid, isNonEvm, chain, derivationPath])

  const handleGenerateNew = (count: MnemonicWordCount = wordCount): void => {
    setWordCount(count); setMnemonic(generate(count)); setVerifiedNonEvm(false); setFormMessage(null)
  }

  const handleModeSwitch = (nextMode: 'generate' | 'import'): void => {
    setMode(nextMode); setVerifiedNonEvm(false); setFormMessage(null)
    if (nextMode === 'generate' && !validate(mnemonic)) setMnemonic(generate(wordCount))
    else if (nextMode === 'import') setMnemonic('')
  }

  const canSave = isMnemonicValid && derivation.isValid && (!isNonEvm || verifiedNonEvm) && !isSaving

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    if (!isUnlocked) { setFormMessage({ text: 'Unlock the vault first to encrypt and save wallets.', isError: true }); return }
    if (!canSave || !derivation.address) {
      setFormMessage({ text: isNonEvm && !verifiedNonEvm ? 'Verify this address in the official wallet before saving.' : (derivation.error ?? 'Valid mnemonic required.'), isError: true })
      return
    }
    const prefix = label.trim().replace(/[-_\s]+$/, '') || (mode === 'import' ? 'Import-Seed' : 'Seed-Vault')
    const batchId = createBatchId()
    const canonicalLabel = formatCanonicalWalletLabel(prefix, batchId, 1)
    const family = inferChainFamily({ chain })
    setIsSaving(true); setBulkProgress(null)
    try {
      const created = await addWallet({
        label: canonicalLabel, labelPrefix: prefix, batchId, index: 1, batchTag: prefix,
        chain, chainFamily: family, address: derivation.address, derivationPath: derivation.derivationPath,
        type: 'seed', seedPhrase: normalizedPhrase, secret: normalizedPhrase, skipRemoteSync: true,
      })
      await saveWalletsChunkedBulk([
        { id: created.id, label: created.label, chain, family, address: derivation.address, batchId, tracked: false, type: 'seed', secretType: 'seed', secret: normalizedPhrase, derivationPath: derivation.derivationPath },
      ], setBulkProgress)
      setLabel(''); setVerifiedNonEvm(false)
      setMnemonic(mode === 'generate' ? generate(wordCount) : '')
      setFormMessage({ text: `Saved ${canonicalLabel} (${chain.toUpperCase()}) · Encrypted locally.` })
      setTimeout(() => setFormMessage(null), 4000)
    } catch (err: unknown) {
      setFormMessage({ text: err instanceof Error ? err.message : 'Failed to save encrypted wallet', isError: true })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <CompatibilityPanel
        chainId={chain}
        onChainChange={(cid, defPath) => { setChain(cid); setDerivationPath(defPath); setVerifiedNonEvm(false) }}
        selectedPath={derivationPath}
        onPathChange={(p) => { setDerivationPath(p); setVerifiedNonEvm(false) }}
        verifiedInOfficialWallet={verifiedNonEvm}
        onVerifiedChange={setVerifiedNonEvm}
        showVerifyGate
      />

      <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6">
        <BulkSaveProgressBar progress={bulkProgress} label="Seed Import/Provision Sync" />
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Provision or Import HD Seed Wallet</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              BIP-39 entropy and multi-chain derivation ({derivationPath}). Non-EVM chains require official wallet verification before saving.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
            <button type="button" onClick={() => handleModeSwitch('generate')} className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${mode === 'generate' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Generate Mnemonic</button>
            <button type="button" onClick={() => handleModeSwitch('import')} className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${mode === 'import' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Import Existing Seed</button>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="wallet-label" className="block text-xs font-medium text-slate-300 mb-1.5">Wallet Label Prefix</label>
              <input id="wallet-label" type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Treasury" className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500" />
            </div>
            <div>
              <label htmlFor="wallet-chain" className="block text-xs font-medium text-slate-300 mb-1.5">Target Network</label>
              <select
                id="wallet-chain" value={chain}
                onChange={(e) => {
                  const nextChain = e.target.value
                  const nextSpec = getChainCompatibility(nextChain)
                  setChain(nextChain)
                  if (nextSpec) setDerivationPath(nextSpec.defaultPath)
                  setVerifiedNonEvm(false)
                }}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
              >
                {CHAIN_COMPATIBILITY_SPECS.map((c) => <option key={c.chainId} value={c.chainId}>{c.name} ({c.symbol})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="wallet-path" className="block text-xs font-medium text-slate-300 mb-1.5">Derivation Path</label>
              <input id="wallet-path" type="text" value={derivationPath} onChange={(e) => setDerivationPath(e.target.value)} placeholder="m/44'/60'/0'/0/0" className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500" />
            </div>
          </div>

          {mode === 'generate' ? (
            <div className="p-4 rounded-md bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                  <span>Generated BIP-39 Entropy ({wordCount} words)</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">Checksum Valid</span>
                </div>
                <p className="text-xs text-slate-500">Mnemonic is masked by default. Use the 15-second Reveal action to inspect before or after saving.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => handleGenerateNew(12)} className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${wordCount === 12 ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'}`}>12 Words</button>
                <button type="button" onClick={() => handleGenerateNew(24)} className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${wordCount === 24 ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'}`}>24 Words</button>
                <button type="button" onClick={() => handleGenerateNew(wordCount)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /><span>Roll Entropy</span></button>
                <EphemeralSecretReveal onResolveSecret={() => normalizedPhrase || null} buttonLabel="Reveal Draft (15s)" />
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="import-mnemonic" className="text-xs font-medium text-slate-300">Import BIP-39 Seed Phrase (Masked Input)</label>
                <span className="text-xs text-slate-400 font-mono tabular-nums">{currentWords} words · {normalizedPhrase.length === 0 ? 'Awaiting input' : isMnemonicValid ? 'Valid BIP-39 checksum' : 'Invalid mnemonic checksum'}</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 items-start">
                <input id="import-mnemonic" type="password" autoComplete="off" spellCheck={false} value={mnemonic} onChange={(e) => setMnemonic(e.target.value)} placeholder="Enter 12, 15, 18, 21, or 24 space-separated English BIP-39 words..." className="flex-1 w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500" />
                <EphemeralSecretReveal onResolveSecret={() => normalizedPhrase || null} disabled={!normalizedPhrase} buttonLabel="Reveal Input (15s)" />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800">
            <div className="space-y-0.5">
              <span className="text-xs text-slate-400 block">Derived Public {compatSpec?.name ?? chain} Address</span>
              {derivation.isValid ? (
                <p className="font-mono text-sm text-sky-400 tabular-nums select-all break-all">{derivation.address}</p>
              ) : (
                <p className="text-xs text-rose-400">{derivation.error ?? 'Invalid mnemonic or derivation path'}</p>
              )}
            </div>
            <div className="flex items-center gap-3">
              {formMessage && <span className={`text-xs ${formMessage.isError ? 'text-rose-400' : 'text-emerald-400'}`}>{formMessage.text}</span>}
              <button type="submit" disabled={!canSave} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer">
                <Plus className="w-4 h-4" /><span>{isSaving ? 'Encrypting...' : 'Save Wallet'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  )
}
