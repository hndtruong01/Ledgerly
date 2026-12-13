// components/vault/import-private-key-dialog.tsx — Modal dialog to import an EVM 64-hex secp256k1 private key or Bitcoin WIF key with canonical "<prefix>-<batchId>-<index>" label
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Plus, ShieldCheck, X } from 'lucide-react'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { addressFromPrivateKeyBytes, BITCOIN_ADDRESS_TYPE_LABELS, type BitcoinAddressType, decodeWif } from '@/lib/btc'
import { getStorageBackend, type BulkSaveProgress } from '@/lib/storage-backend'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { deriveAddressFromPrivateKey, isValidSecp256k1Scalar } from '@/lib/secp256k1-key'
import { applySourcePrefixToLabel, parseTagsInput, readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'
import { selectCustomChains, selectWallets, useWalletStore } from '@/store/wallets'

export type ImportKeyDialogMode = 'evm' | 'wif'

interface ImportPrivateKeyDialogProps {
  open: boolean
  initialMode?: ImportKeyDialogMode
  onClose: () => void
}

const BTC_ADDRESS_TYPES: ReadonlyArray<BitcoinAddressType> = ['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh']

export const ImportPrivateKeyDialog = ({
  open,
  initialMode = 'evm',
  onClose,
}: ImportPrivateKeyDialogProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const customChains = useWalletStore(selectCustomChains)
  const addWallet = useWalletStore((s) => s.addWallet)

  const [mode, setMode] = useState<ImportKeyDialogMode>(initialMode)
  const [privateKeyInput, setPrivateKeyInput] = useState<string>('')
  const [showKey, setShowKey] = useState<boolean>(false)
  const [sourcePrefix, setSourcePrefix] = useState<string>(() => readSourcePrefix('import'))
  const [label, setLabel] = useState<string>('')
  const [tagsInput, setTagsInput] = useState<string>('')
  const [batchTag, setBatchTag] = useState<string>('Import-Key')
  const [chain, setChain] = useState<string>('ethereum')
  const [btcAddressType, setBtcAddressType] = useState<BitcoinAddressType>('p2wpkh')
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    if (open) {
      setMode(initialMode)
      setSourcePrefix(readSourcePrefix('import'))
      setBatchTag(initialMode === 'wif' ? 'Import-WIF' : 'Import-Key')
    }
  }, [open, initialMode])

  const allChains = useMemo(() => [...SUPPORTED_CHAINS, ...customChains], [customChains])

  const validation = useMemo((): { valid: boolean; canonicalSecret: string; derivedAddress: string; isDuplicate: boolean; error: string | null } => {
    const trimmed = privateKeyInput.trim()
    if (!trimmed) return { valid: false, canonicalSecret: '', derivedAddress: '', isDuplicate: false, error: null }

    if (mode === 'wif') {
      try {
        const privBytes = decodeWif(trimmed)
        const derived = addressFromPrivateKeyBytes(privBytes, btcAddressType)
        const isDuplicate = wallets.some((w) => w.chain.toLowerCase() === 'bitcoin' && w.address.toLowerCase() === derived.address.toLowerCase())
        if (isDuplicate) {
          return { valid: false, canonicalSecret: derived.wif, derivedAddress: derived.address, isDuplicate: true, error: `Duplicate rejected: ${derived.address.slice(0, 12)}… already exists on Bitcoin.` }
        }
        return { valid: true, canonicalSecret: derived.wif, derivedAddress: derived.address, isDuplicate: false, error: null }
      } catch (err: unknown) {
        return {
          valid: false,
          canonicalSecret: '',
          derivedAddress: '',
          isDuplicate: false,
          error: err instanceof Error ? `Invalid WIF key: ${err.message}` : 'Invalid Bitcoin WIF key (Base58Check checksum failed)',
        }
      }
    }

    const cleanHex = trimmed.replace(/^0x/i, '').toLowerCase()
    if (!/^[0-9a-f]*$/.test(cleanHex)) return { valid: false, canonicalSecret: cleanHex, derivedAddress: '', isDuplicate: false, error: 'Private key may only contain hexadecimal characters (0–9, a–f).' }
    if (cleanHex.length !== 64) return { valid: false, canonicalSecret: cleanHex, derivedAddress: '', isDuplicate: false, error: `Expected 64 hex characters (currently ${cleanHex.length}/64).` }
    if (!isValidSecp256k1Scalar(cleanHex)) return { valid: false, canonicalSecret: cleanHex, derivedAddress: '', isDuplicate: false, error: 'Scalar is outside valid secp256k1 range [1, n - 1].' }
    try {
      const derivedAddress = deriveAddressFromPrivateKey(cleanHex)
      const isDuplicate = wallets.some((w) => w.chain.toLowerCase() === chain.toLowerCase() && w.address.toLowerCase() === derivedAddress.toLowerCase())
      if (isDuplicate) return { valid: false, canonicalSecret: cleanHex, derivedAddress, isDuplicate: true, error: `Duplicate rejected: ${derivedAddress.slice(0, 10)}… already exists on ${chain}.` }
      return { valid: true, canonicalSecret: `0x${cleanHex}`, derivedAddress, isDuplicate: false, error: null }
    } catch (err: unknown) {
      return { valid: false, canonicalSecret: cleanHex, derivedAddress: '', isDuplicate: false, error: err instanceof Error ? err.message : 'Invalid private key' }
    }
  }, [privateKeyInput, mode, btcAddressType, wallets, chain])

  if (!open) return null

  const handleClose = (): void => {
    setPrivateKeyInput(''); setShowKey(false); setLabel(''); setTagsInput(''); setFeedback(null); setBulkProgress(null); onClose()
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    if (!validation.valid || !validation.derivedAddress || !validation.canonicalSecret || isSaving) {
      setFeedback({ type: 'err', text: `Refusing to save: a valid ${mode === 'wif' ? 'Bitcoin WIF key' : '64-hex private key'} is required (never saving a Watch record).` })
      return
    }
    setIsSaving(true); setFeedback(null); setBulkProgress(null)
    try {
      const defaultTag = mode === 'wif' ? 'Import-WIF' : 'Import-Key'
      const rawBase = label.trim() || batchTag.trim() || defaultTag
      const prefix = applySourcePrefixToLabel(rawBase, sourcePrefix, defaultTag).replace(/[-_\s]+$/, '') || defaultTag
      const parsedTags = parseTagsInput(tagsInput), walletId = crypto.randomUUID(), batchId = createBatchId()
      const canonicalLabel = formatCanonicalWalletLabel(prefix, batchId, 1)
      if (mode === 'wif') {
        const prog = await getStorageBackend('import').save([
          { id: walletId, label: canonicalLabel, chain: 'bitcoin', family: 'bitcoin', address: validation.derivedAddress, batchId, tracked: false, type: 'key', secretType: 'wif', secret: validation.canonicalSecret, addressType: btcAddressType, derivationPath: `wif/${btcAddressType}`, ...(parsedTags.length > 0 ? { tags: parsedTags } : {}) },
        ], setBulkProgress, { source: 'import', actionType: 'manual-save' })
        if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
        await addWallet({
          id: walletId, label: canonicalLabel, labelPrefix: prefix, batchId, index: 1, batchTag: prefix,
          chain: 'bitcoin', chainFamily: 'bitcoin', addressType: btcAddressType,
          address: validation.derivedAddress, derivationPath: `wif/${btcAddressType}`,
          type: 'key', wif: validation.canonicalSecret, ...(parsedTags.length > 0 ? { tags: parsedTags } : {}), skipRemoteSync: true,
        })
      } else {
        const prog = await getStorageBackend('import').save([
          { id: walletId, label: canonicalLabel, chain, family: 'evm', address: validation.derivedAddress, batchId, tracked: false, type: 'key', secretType: 'key', secret: validation.canonicalSecret, derivationPath: 'key/secp256k1', ...(parsedTags.length > 0 ? { tags: parsedTags } : {}) },
        ], setBulkProgress, { source: 'import', actionType: 'manual-save' })
        if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
        await addWallet({
          id: walletId, label: canonicalLabel, labelPrefix: prefix, batchId, index: 1, batchTag: prefix, chain,
          chainFamily: 'evm', address: validation.derivedAddress, derivationPath: 'key/secp256k1', type: 'key',
          privateKey: validation.canonicalSecret, ...(parsedTags.length > 0 ? { tags: parsedTags } : {}), skipRemoteSync: true,
        })
      }
      setPrivateKeyInput(''); setShowKey(false); setLabel(''); setTagsInput('')
      setFeedback({ type: 'ok', text: `Saved ${canonicalLabel} (${validation.derivedAddress.slice(0, 10)}…) via bulk sync.` })
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to import key' })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="import-pk-title" className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-violet-400 shrink-0" />
            <h3 id="import-pk-title" className="text-sm font-semibold text-slate-100 truncate">
              {mode === 'wif' ? 'Import Bitcoin WIF Wallet' : 'Import Private Key / WIF Wallet'}
            </h3>
          </div>
          <button type="button" onClick={handleClose} aria-label="Close dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 sm:p-5 space-y-4">
          <BulkSaveProgressBar progress={bulkProgress} label="Key Import Sync" />
          <div className="grid grid-cols-2 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => { setMode('evm'); setPrivateKeyInput(''); setFeedback(null); setBatchTag('Import-Key') }}
              className={`min-h-[36px] sm:min-h-0 text-xs font-medium rounded cursor-pointer ${mode === 'evm' ? 'bg-violet-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              EVM Raw Key (64-Hex)
            </button>
            <button
              type="button"
              onClick={() => { setMode('wif'); setPrivateKeyInput(''); setFeedback(null); setBatchTag('Import-WIF') }}
              className={`min-h-[36px] sm:min-h-0 text-xs font-medium rounded cursor-pointer ${mode === 'wif' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Bitcoin WIF (K… / L…)
            </button>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
              <label htmlFor="pk-hex-input" className="text-xs font-medium text-slate-300">
                {mode === 'wif' ? 'Bitcoin WIF Private Key (Mainnet compressed K… / L…)' : 'Raw Private Key (64 hex chars, optional 0x prefix)'}
              </label>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {mode === 'wif' ? 'Base58Check WIF' : `${privateKeyInput.trim().replace(/^0x/i, '').length}/64 hex`}
              </span>
            </div>
            <div className="relative flex items-center">
              <input
                id="pk-hex-input" type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false}
                value={privateKeyInput} onChange={(e) => { setPrivateKeyInput(e.target.value); setFeedback(null) }}
                placeholder={mode === 'wif' ? 'KyZpNDKnfs94vbrwhJneDi77V6jF64PWPF8x5cdJb8ifgg2DUc9d' : '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'}
                className="w-full min-h-[44px] sm:min-h-0 pr-11 sm:pr-9 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-violet-500"
              />
              <button type="button" onClick={() => setShowKey((p) => !p)} aria-label={showKey ? 'Mask key' : 'Show key'} className="absolute right-1 sm:right-2.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer">
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pk-source-prefix" className="block text-xs font-medium text-slate-300 mb-1" title="Default I- for Import. Auto-prepended unless cleared.">Source Prefix (I-)</label>
              <input id="pk-source-prefix" type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('import', e.target.value))} placeholder="I- (clear to omit)" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label htmlFor="pk-label" className="block text-xs font-medium text-slate-300 mb-1">Wallet Label</label>
              <input id="pk-label" type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={mode === 'wif' ? 'e.g. BTC-Cold' : 'e.g. Deployer'} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              {mode === 'wif' ? (
                <>
                  <label htmlFor="pk-btc-type" className="block text-xs font-medium text-slate-300 mb-1">BTC Address Type</label>
                  <select id="pk-btc-type" value={btcAddressType} onChange={(e) => { const found = BTC_ADDRESS_TYPES.find((t) => t === e.target.value); if (found) setBtcAddressType(found) }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100">
                    {BTC_ADDRESS_TYPES.map((t) => <option key={t} value={t}>{BITCOIN_ADDRESS_TYPE_LABELS[t]}</option>)}
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor="pk-chain" className="block text-xs font-medium text-slate-300 mb-1">Chain</label>
                  <select id="pk-chain" value={chain} onChange={(e) => setChain(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
                    {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
                  </select>
                </>
              )}
            </div>
            <div>
              <label htmlFor="pk-batch" className="block text-xs font-medium text-slate-300 mb-1">Batch Tag</label>
              <input id="pk-batch" type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} placeholder={mode === 'wif' ? 'Import-WIF' : 'Import-Key'} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label htmlFor="pk-tags" className="block text-xs font-medium text-slate-300 mb-1">Tags (comma-separated)</label>
              <input id="pk-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. hot, hardware" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
          </div>

          <div className="p-3 rounded-md bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[11px] font-medium text-slate-400 block">
              Derived Public {mode === 'wif' ? `Bitcoin (${btcAddressType})` : 'EVM'} Address Preview
            </span>
            {validation.derivedAddress ? (
              <p className={`text-xs font-mono select-all break-all ${validation.isDuplicate ? 'text-rose-400' : 'text-emerald-400 font-semibold'}`}>{validation.derivedAddress}</p>
            ) : (
              <p className="text-xs font-mono text-slate-500">
                {mode === 'wif' ? 'Enter a valid Bitcoin WIF private key to preview its address' : 'Enter a valid 64-character hex private key to preview its address'}
              </p>
            )}
          </div>

          {validation.error && (
            <div className="flex items-center gap-2 p-2.5 rounded border border-rose-700/70 bg-rose-950/30 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" /><span>{validation.error}</span>
            </div>
          )}

          {feedback && (
            <div className={`flex items-center gap-2 p-2.5 rounded border text-xs ${feedback.type === 'ok' ? 'border-emerald-700/70 bg-emerald-950/30 text-emerald-300' : 'border-rose-700/70 bg-rose-950/30 text-rose-300'}`}>
              {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>Secret on this device only · Encrypted with AES-GCM</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">Close</button>
              <button type="submit" disabled={!validation.valid || isSaving} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-violet-400 hover:bg-violet-300 disabled:opacity-40 rounded cursor-pointer">
                <Plus className="w-3.5 h-3.5" /><span>{isSaving ? 'Encrypting…' : mode === 'wif' ? 'Save WIF Wallet' : 'Save Key Wallet'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
