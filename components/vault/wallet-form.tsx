// components/vault/wallet-form.tsx — Generate or import BIP-39 / TON Native mnemonic, multi-chain compatibility panel, and non-EVM verification gate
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
import { checkTonNativeSeedVersion, generateTonMnemonic, type TonMnemonicSchemeOption } from '@/lib/chains/ton'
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
  const [tonScheme, setTonScheme] = useState<TonMnemonicSchemeOption>('auto')
  const [verifiedNonEvm, setVerifiedNonEvm] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [formMessage, setFormMessage] = useState<{ text: string; isError?: boolean } | null>(null)

  useEffect(() => {
    queueMicrotask(() => setMnemonic(generate(12)))
  }, [])

  const normalizedPhrase = normalizeMnemonic(mnemonic)
  const currentWords = getWordCount(normalizedPhrase)
  const compatSpec = getChainCompatibility(chain)
  const isNonEvm = compatSpec ? !compatSpec.isEvm : false
  const isBip39Valid = validate(normalizedPhrase)
  const isTonNativeValid = chain === 'ton' && checkTonNativeSeedVersion(normalizedPhrase).isValid
  const isMnemonicValid = chain === 'ton' ? (isBip39Valid || isTonNativeValid) : isBip39Valid

  const compatDetails = useMemo(() => {
    if (!normalizedPhrase || !isMnemonicValid || !isNonEvm) return null
    try {
      return deriveFirstAddressForCompat(chain, normalizedPhrase, derivationPath, tonScheme)
    } catch {
      return null
    }
  }, [normalizedPhrase, isMnemonicValid, isNonEvm, chain, derivationPath, tonScheme])

  const derivation: DerivedWalletPreview = useMemo(() => {
    if (!normalizedPhrase || !isMnemonicValid) {
      return { address: '', derivationPath, isValid: false, error: normalizedPhrase ? (chain === 'ton' ? 'Invalid TON Native seed version or BIP-39 checksum' : 'Invalid BIP-39 mnemonic checksum') : null }
    }
    if (!isNonEvm) return previewDerivation(normalizedPhrase, derivationPath)
    try {
      const derived = deriveFirstAddressForCompat(chain, normalizedPhrase, derivationPath, tonScheme)
      return { address: derived.address, derivationPath: derived.path, isValid: Boolean(derived.address), error: null }
    } catch (err) {
      return { address: '', derivationPath, isValid: false, error: err instanceof Error ? err.message : 'Derivation failed' }
    }
  }, [normalizedPhrase, isMnemonicValid, isNonEvm, chain, derivationPath, tonScheme])

  const rollPhrase = (count: MnemonicWordCount, targetChain = chain, targetScheme = tonScheme): string => {
    if (targetChain === 'ton' && (targetScheme === 'ton-native' || derivationPath.includes('ton-native'))) {
      return generateTonMnemonic(count, 'ton-native')
    }
    if (targetChain === 'ton' && targetScheme === 'ton-bip39') {
      return generateTonMnemonic(count, 'ton-bip39')
    }
    return generate(count)
  }

  const handleGenerateNew = (count: MnemonicWordCount = wordCount, nextScheme = tonScheme): void => {
    setWordCount(count); setMnemonic(rollPhrase(count, chain, nextScheme)); setVerifiedNonEvm(false); setFormMessage(null)
  }

  const handleModeSwitch = (nextMode: 'generate' | 'import'): void => {
    setMode(nextMode); setVerifiedNonEvm(false); setFormMessage(null)
    if (nextMode === 'generate' && !isMnemonicValid) setMnemonic(rollPhrase(wordCount))
    else if (nextMode === 'import') setMnemonic('')
  }

  const canSave = isMnemonicValid && derivation.isValid && (!isNonEvm || verifiedNonEvm) && !isSaving
  const revealPayload = compatDetails?.privateKeyExport ? `${normalizedPhrase}\nNative Key: ${compatDetails.privateKeyExport}` : normalizedPhrase

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    if (!isUnlocked) { setFormMessage({ text: 'Unlock the vault first to encrypt and save wallets.', isError: true }); return }
    if (!canSave || !derivation.address) {
      setFormMessage({ text: isNonEvm && !verifiedNonEvm ? 'Verify this address in the official wallet before saving.' : (derivation.error ?? 'Valid mnemonic required.'), isError: true })
      return
    }
    const prefix = label.trim().replace(/[-_\s]+$/, '') || (mode === 'import' ? 'Import-Seed' : 'Seed-Vault')
    const batchId = createBatchId(), canonicalLabel = formatCanonicalWalletLabel(prefix, batchId, 1), family = inferChainFamily({ chain })
    setIsSaving(true); setBulkProgress(null)
    try {
      const created = await addWallet({
        label: canonicalLabel, labelPrefix: prefix, batchId, index: 1, batchTag: prefix,
        chain, chainFamily: family, address: derivation.address, derivationPath: derivation.derivationPath,
        type: 'seed', seedPhrase: normalizedPhrase, privateKey: compatDetails?.privateKeyExport, secret: normalizedPhrase, skipRemoteSync: true,
      })
      await saveWalletsChunkedBulk([
        { id: created.id, label: created.label, chain, family, address: derivation.address, batchId, tracked: false, type: 'seed', secretType: 'seed', secret: normalizedPhrase, derivationPath: derivation.derivationPath },
      ], setBulkProgress)
      setLabel(''); setVerifiedNonEvm(false)
      setMnemonic(mode === 'generate' ? rollPhrase(wordCount) : '')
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
        onPathChange={(p) => {
          setDerivationPath(p); setVerifiedNonEvm(false)
          if (chain === 'ton') {
            const nextSch = p.includes('ton-native') ? 'ton-native' : 'ton-bip39'
            setTonScheme(nextSch)
            if (mode === 'generate') setMnemonic(rollPhrase(wordCount, 'ton', nextSch))
          }
        }}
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
              BIP-39 / TON Native entropy and multi-chain derivation ({derivation.derivationPath || derivationPath}). Non-EVM chains require official wallet verification before saving.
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
                  const nextChain = e.target.value, nextSpec = getChainCompatibility(nextChain)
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
              {chain === 'ton' ? (
                <>
                  <label htmlFor="ton-scheme" className="block text-xs font-medium text-slate-300 mb-1.5">TON Mnemonic Scheme</label>
                  <select
                    id="ton-scheme"
                    value={tonScheme}
                    onChange={(e) => {
                      const next = e.target.value as TonMnemonicSchemeOption
                      setTonScheme(next); setVerifiedNonEvm(false)
                      setDerivationPath(next === 'ton-native' ? 'ton-native/pbkdf2-sha512/v4r2' : "m/44'/607'/0'")
                      if (mode === 'generate' && next !== 'auto') handleGenerateNew(wordCount, next)
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
                  >
                    <option value="auto">Auto-detect (TON Native vs BIP-39)</option>
                    <option value="ton-native">Native TON (Tonkeeper · PBKDF2-SHA512)</option>
                    <option value="ton-bip39">BIP-39 / Telegram Wallet (m/44&apos;/607&apos;/0&apos;)</option>
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor="wallet-path" className="block text-xs font-medium text-slate-300 mb-1.5">Derivation Path</label>
                  <input id="wallet-path" type="text" value={derivationPath} onChange={(e) => setDerivationPath(e.target.value)} placeholder="m/44'/60'/0'/0/0" className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500" />
                </>
              )}
            </div>
          </div>

          {mode === 'generate' ? (
            <div className="p-4 rounded-md bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
                  <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                  <span>Generated {chain === 'ton' && compatDetails?.schemeLabel ? compatDetails.schemeLabel : `BIP-39 Entropy (${wordCount} words)`}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">{isTonNativeValid ? 'TON Seed Version Byte 0 Valid' : 'Checksum Valid'}</span>
                </div>
                <p className="text-xs text-slate-500">Mnemonic and native key are masked by default. Use the 15-second Reveal action to inspect before or after saving.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => handleGenerateNew(12)} className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${wordCount === 12 ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'}`}>12 Words</button>
                <button type="button" onClick={() => handleGenerateNew(24)} className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${wordCount === 24 ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'}`}>24 Words</button>
                <button type="button" onClick={() => handleGenerateNew(wordCount)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /><span>Roll Entropy</span></button>
                <EphemeralSecretReveal onResolveSecret={() => revealPayload || null} buttonLabel="Reveal Draft (15s)" />
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="import-mnemonic" className="text-xs font-medium text-slate-300">Import Seed Phrase (Masked Input · 12 or 24 words)</label>
                <span className="text-xs text-slate-400 font-mono tabular-nums">{currentWords} words · {normalizedPhrase.length === 0 ? 'Awaiting input' : isTonNativeValid ? 'Valid TON Native seed (byte 0)' : isBip39Valid ? 'Valid BIP-39 checksum' : 'Invalid checksum / seed version'}</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 items-start">
                <input id="import-mnemonic" type="password" autoComplete="off" spellCheck={false} value={mnemonic} onChange={(e) => setMnemonic(e.target.value)} placeholder="Enter 12 or 24 space-separated English mnemonic words..." className="flex-1 w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500" />
                <EphemeralSecretReveal onResolveSecret={() => revealPayload || null} disabled={!normalizedPhrase} buttonLabel="Reveal Input (15s)" />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-400">Derived Public {compatSpec?.name ?? chain} Address</span>
                {compatDetails?.schemeLabel && (
                  <span className="px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-sky-500/15 text-sky-300 border border-sky-500/40">
                    Active Scheme: {compatDetails.schemeLabel}
                  </span>
                )}
              </div>
              {derivation.isValid ? (
                <div className="space-y-0.5 font-mono text-xs tabular-nums">
                  <p className="text-sm text-sky-400 select-all break-all">{derivation.address}</p>
                  {compatDetails?.nonBounceableAddress && (
                    <p className="text-[11px] text-emerald-300 select-all break-all">
                      Non-Bounceable (UQ): {compatDetails.nonBounceableAddress} · Raw: {compatDetails.rawAddress}
                    </p>
                  )}
                </div>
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
