// components/vault/import-private-key-dialog.tsx — Modal dialog to import a 64-hex secp256k1 private key with canonical "<prefix>-<batchId>-<index>" label
'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Plus, ShieldCheck, X } from 'lucide-react'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { deriveAddressFromPrivateKey, isValidSecp256k1Scalar } from '@/lib/secp256k1-key'
import { selectCustomChains, selectWallets, useWalletStore } from '@/store/wallets'

interface ImportPrivateKeyDialogProps {
  open: boolean
  onClose: () => void
}

export const ImportPrivateKeyDialog = ({ open, onClose }: ImportPrivateKeyDialogProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const customChains = useWalletStore(selectCustomChains)
  const addWallet = useWalletStore((s) => s.addWallet)

  const [privateKeyInput, setPrivateKeyInput] = useState<string>('')
  const [showKey, setShowKey] = useState<boolean>(false)
  const [label, setLabel] = useState<string>('')
  const [batchTag, setBatchTag] = useState<string>('Import-Key')
  const [chain, setChain] = useState<string>('ethereum')
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const allChains = useMemo(() => [...SUPPORTED_CHAINS, ...customChains], [customChains])

  const validation = useMemo(() => {
    const trimmed = privateKeyInput.trim()
    if (!trimmed) return { valid: false, cleanHex: '', derivedAddress: '', isDuplicate: false, error: null as string | null }
    const cleanHex = trimmed.replace(/^0x/i, '').toLowerCase()
    if (!/^[0-9a-f]*$/.test(cleanHex)) return { valid: false, cleanHex, derivedAddress: '', isDuplicate: false, error: 'Private key may only contain hexadecimal characters (0–9, a–f).' }
    if (cleanHex.length !== 64) return { valid: false, cleanHex, derivedAddress: '', isDuplicate: false, error: `Expected 64 hex characters (currently ${cleanHex.length}/64).` }
    if (!isValidSecp256k1Scalar(cleanHex)) return { valid: false, cleanHex, derivedAddress: '', isDuplicate: false, error: 'Scalar is outside valid secp256k1 range [1, n - 1].' }
    try {
      const derivedAddress = deriveAddressFromPrivateKey(cleanHex)
      const isDuplicate = wallets.some((w) => w.chain.toLowerCase() === chain.toLowerCase() && w.address.toLowerCase() === derivedAddress.toLowerCase())
      if (isDuplicate) return { valid: false, cleanHex, derivedAddress, isDuplicate: true, error: `Duplicate rejected: ${derivedAddress.slice(0, 10)}… already exists on ${chain}.` }
      return { valid: true, cleanHex, derivedAddress, isDuplicate: false, error: null }
    } catch (err: unknown) {
      return { valid: false, cleanHex, derivedAddress: '', isDuplicate: false, error: err instanceof Error ? err.message : 'Invalid private key' }
    }
  }, [privateKeyInput, wallets, chain])

  if (!open) return null

  const handleClose = (): void => {
    setPrivateKeyInput(''); setShowKey(false); setLabel(''); setFeedback(null); onClose()
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    if (!validation.valid || !validation.derivedAddress || !validation.cleanHex || isSaving) {
      setFeedback({ type: 'err', text: 'Refusing to save: a valid 64-hex private key is required (never saving a Watch record).' })
      return
    }
    setIsSaving(true); setFeedback(null)
    try {
      const prefix = (label.trim() || batchTag.trim() || 'Import-Key').replace(/[-_\s]+$/, '')
      const batchId = createBatchId()
      const canonicalLabel = formatCanonicalWalletLabel(prefix, batchId, 1)
      await addWallet({
        label: canonicalLabel, labelPrefix: prefix, batchId, index: 1, batchTag: prefix, chain,
        address: validation.derivedAddress, derivationPath: 'key/secp256k1', type: 'key',
        privateKey: `0x${validation.cleanHex}`,
      })
      setPrivateKeyInput(''); setShowKey(false); setLabel('')
      setFeedback({ type: 'ok', text: `Saved ${canonicalLabel} (${validation.derivedAddress.slice(0, 8)}…) and cleared key input.` })
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to import private key' })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="import-pk-title" className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-violet-400" />
            <h3 id="import-pk-title" className="text-sm font-semibold text-slate-100">Import Private Key Wallet</h3>
          </div>
          <button type="button" onClick={handleClose} aria-label="Close dialog" className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="pk-hex-input" className="text-xs font-medium text-slate-300">Raw Private Key (64 hex chars, optional 0x prefix)</label>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">{validation.cleanHex.length}/64 hex</span>
            </div>
            <div className="relative flex items-center">
              <input
                id="pk-hex-input" type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false}
                value={privateKeyInput} onChange={(e) => { setPrivateKeyInput(e.target.value); setFeedback(null) }}
                placeholder="0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
                className="w-full pr-9 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-violet-500"
              />
              <button type="button" onClick={() => setShowKey((p) => !p)} aria-label={showKey ? 'Mask private key' : 'Show private key'} className="absolute right-2.5 text-slate-400 hover:text-slate-200 cursor-pointer">
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="pk-label" className="block text-xs font-medium text-slate-300 mb-1">Label Prefix</label>
              <input id="pk-label" type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Deployer" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label htmlFor="pk-chain" className="block text-xs font-medium text-slate-300 mb-1">Chain</label>
              <select id="pk-chain" value={chain} onChange={(e) => setChain(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
                {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pk-batch" className="block text-xs font-medium text-slate-300 mb-1">Batch Tag</label>
              <input id="pk-batch" type="text" value={batchTag} onChange={(e) => setBatchTag(e.target.value)} placeholder="Import-Key" className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
          </div>

          <div className="p-3 rounded-md bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[11px] font-medium text-slate-400 block">Derived Public EVM Address Preview</span>
            {validation.derivedAddress ? (
              <p className={`text-xs font-mono select-all break-all ${validation.isDuplicate ? 'text-rose-400' : 'text-emerald-400 font-semibold'}`}>{validation.derivedAddress}</p>
            ) : (
              <p className="text-xs font-mono text-slate-500">Enter a valid 64-character hex private key to preview its address</p>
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

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>Secret on this device only · Encrypted with AES-GCM</span>
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleClose} className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">Close</button>
              <button type="submit" disabled={!validation.valid || isSaving} className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-violet-400 hover:bg-violet-300 disabled:opacity-40 rounded cursor-pointer">
                <Plus className="w-3.5 h-3.5" /><span>{isSaving ? 'Encrypting…' : 'Save Key Wallet'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
