// components/vault/generated-phrase-derive-step.tsx — Ephemeral wallet address derivation and canonical "<prefix>-<batchId>-<index>" vault save step
'use client'

import { useState } from 'react'
import { ArrowRight, Check, Copy, KeyRound, Save } from 'lucide-react'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { DEFAULT_PATH_TEMPLATE, derive, resolvePathFromTemplate } from '@/lib/derive'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { getStorageBackend } from '@/lib/storage-backend'
import { applySourcePrefixToLabel, readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { useWalletStore } from '@/store/wallets'

export interface GeneratedPhraseDeriveStepProps { generatedPhrase: string; onActivity: () => void }

export const GeneratedPhraseDeriveStep = ({ generatedPhrase, onActivity }: GeneratedPhraseDeriveStepProps): React.ReactElement => {
  const isUnlocked = useWalletStore((state) => state.isUnlocked), addWallet = useWalletStore((state) => state.addWallet)

  const [pathTemplate, setPathTemplate] = useState<string>(DEFAULT_PATH_TEMPLATE)
  const [indexInput, setIndexInput] = useState<number>(0)
  const [derivedAddress, setDerivedAddress] = useState<string | null>(null)
  const [resolvedPath, setResolvedPath] = useState<string | null>(null)
  const [deriveError, setDeriveError] = useState<string | null>(null)
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const [sourcePrefix, setSourcePrefix] = useState<string>(() => readSourcePrefix('wordlist'))
  const [walletLabel, setWalletLabel] = useState<string>('Wordlist')
  const [selectedChain, setSelectedChain] = useState<string>('ethereum')
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false)

  const runDeriveForIndex = (targetIndex: number): void => {
    onActivity(); setDeriveError(null); setSavedSuccess(false)
    try {
      const safeIndex = Math.max(0, Math.floor(targetIndex))
      const fullPath = resolvePathFromTemplate(pathTemplate, safeIndex)
      const addr = derive(generatedPhrase, fullPath)
      setIndexInput(safeIndex); setResolvedPath(fullPath); setDerivedAddress(addr)
    } catch (err: unknown) {
      setDerivedAddress(null); setResolvedPath(null)
      setDeriveError(err instanceof Error ? err.message : 'Failed to derive EVM address')
    }
  }

  const handleCopyAddress = async (): Promise<void> => {
    if (!derivedAddress) return
    onActivity()
    try {
      await navigator.clipboard.writeText(derivedAddress)
      setCopiedAddr(true); setTimeout(() => setCopiedAddr(false), 2000)
    } catch { setCopiedAddr(false) }
  }

  const handleSaveToVault = async (): Promise<void> => {
    onActivity()
    if (!derivedAddress || !resolvedPath) return
    const prefixed = applySourcePrefixToLabel(walletLabel, sourcePrefix, 'Wordlist')
    const cleanPrefix = prefixed.trim().replace(/[-_\s]+$/, '') || 'Wordlist'
    if (!generatedPhrase.trim()) { setDeriveError('Refusing to save: Secret seed phrase is missing (never saving a Watch record).'); return }
    if (!isUnlocked) { setDeriveError('Vault must be unlocked to encrypt and save this wallet.'); return }
    setDeriveError(null); setIsSaving(true)
    try {
      const walletId = crypto.randomUUID(), batchId = createBatchId(), family = inferChainFamily({ chain: selectedChain })
      const canonicalLabel = formatCanonicalWalletLabel(cleanPrefix, batchId, indexInput + 1)
      const prog = await getStorageBackend('derive').save([
        { id: walletId, label: canonicalLabel, chain: selectedChain, family, address: derivedAddress, batchId, tracked: false, type: 'seed', secretType: 'seed', secret: generatedPhrase, derivationPath: resolvedPath },
      ], undefined, { source: 'derive', actionType: 'manual-save' })
      if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
      await addWallet({
        id: walletId, label: canonicalLabel, labelPrefix: cleanPrefix, batchId, index: indexInput + 1, batchTag: cleanPrefix,
        chain: selectedChain, chainFamily: family, address: derivedAddress, derivationPath: resolvedPath,
        type: 'seed', seedPhrase: generatedPhrase, skipRemoteSync: true,
      })
      setSavedSuccess(true)
    } catch (err: unknown) {
      setDeriveError(err instanceof Error ? err.message : 'Not saved, retry')
    } finally { setIsSaving(false) }
  }

  return (
    <div className="pt-4 border-t border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">Generate Wallet Address (Client-Side BIP-44 Derivation)</h3>
          <p className="text-xs text-slate-400">Phrase and derivation path never leave your browser. Cleared on Clear or 60s idle timeout.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div className="sm:col-span-2 space-y-1">
          <label className="block text-xs text-slate-400">Derivation Path Template</label>
          <input type="text" value={pathTemplate} onChange={(e) => { onActivity(); setPathTemplate(e.target.value) }} placeholder="m/44'/60'/0'/0/{index}" className="w-full px-3 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500" />
        </div>
        <div className="space-y-1">
          <label className="block text-xs text-slate-400">Index</label>
          <input type="number" min={0} value={indexInput} onChange={(e) => { onActivity(); setIndexInput(Math.max(0, Number(e.target.value) || 0)) }} className="w-full px-3 py-1.5 text-base sm:text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={() => runDeriveForIndex(indexInput)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 rounded-md hover:bg-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0">
          <KeyRound className="w-3.5 h-3.5" /><span>Generate wallet address</span>
        </button>
        <button type="button" onClick={() => runDeriveForIndex(derivedAddress !== null ? indexInput + 1 : indexInput)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0">
          <ArrowRight className="w-3.5 h-3.5 text-sky-400" /><span>Derive next index</span>
        </button>
      </div>

      {deriveError && <p className="text-xs text-rose-400 font-medium">{deriveError}</p>}

      {derivedAddress && resolvedPath && (
        <div className="p-4 rounded-md bg-slate-950 border border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs text-slate-400 font-mono tabular-nums">Path: <strong className="text-sky-400">{resolvedPath}</strong> (Index #{indexInput})</p>
              <code className="block font-mono text-sm text-emerald-300 break-all">{derivedAddress}</code>
            </div>
            <button type="button" onClick={() => void handleCopyAddress()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0">
              {copiedAddr ? <><Check className="w-3.5 h-3.5 text-emerald-400" /><span className="text-emerald-400">Copied</span></> : <><Copy className="w-3.5 h-3.5" /><span>Copy</span></>}
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-3 border-t border-slate-800/80">
            <div className="w-28 space-y-1">
              <label className="block text-xs text-slate-400">Source Prefix</label>
              <input type="text" value={sourcePrefix} onChange={(e) => { onActivity(); setSourcePrefix(writeSourcePrefix('wordlist', e.target.value)); setSavedSuccess(false) }} placeholder="W-" className="w-full px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500" />
            </div>
            <div className="flex-1 min-w-[160px] space-y-1">
              <label className="block text-xs text-slate-400">Wallet Label</label>
              <input type="text" value={walletLabel} onChange={(e) => { onActivity(); setWalletLabel(e.target.value); setSavedSuccess(false) }} placeholder="e.g. Primary-Account" className="w-full px-3 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500" />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-slate-400">Chain</label>
              <select value={selectedChain} onChange={(e) => { onActivity(); setSelectedChain(e.target.value) }} className="px-3 py-1.5 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded-md text-slate-100">
                {SUPPORTED_CHAINS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <button type="button" disabled={!isUnlocked || isSaving || savedSuccess} onClick={() => void handleSaveToVault()} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-md hover:bg-emerald-300 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0">
              <Save className="w-3.5 h-3.5" /><span>{savedSuccess ? 'Saved to Vault' : isSaving ? 'Encrypting...' : 'Save to vault'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
