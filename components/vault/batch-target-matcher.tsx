// components/vault/batch-target-matcher.tsx — Pick saved/watch addresses for Wordlist batch generator and fire visual + sound alert on match
'use client'

import { useMemo, useState } from 'react'
import { BellRing, Check, CheckSquare, Copy, Plus, Save, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { getStorageBackend } from '@/lib/storage-backend'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export const playMatchAlertTone = (): void => {
  try {
    const AudioCtx = window.AudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const playNote = (freq: number, startSec: number, durationSec: number): void => {
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.type = 'sine'; osc.frequency.setValueAtTime(freq, ctx.currentTime + startSec)
      gain.gain.setValueAtTime(0.18, ctx.currentTime + startSec)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startSec + durationSec)
      osc.connect(gain); gain.connect(ctx.destination)
      osc.start(ctx.currentTime + startSec); osc.stop(ctx.currentTime + startSec + durationSec)
    }
    playNote(880, 0, 0.16); playNote(1318.5, 0.18, 0.28)
  } catch {}
}

interface BatchTargetMatcherProps {
  selectedAddresses: string[]; onChangeSelectedAddresses: (next: string[]) => void
  stopOnMatch: boolean; onChangeStopOnMatch: (next: boolean) => void
  soundAlert: boolean; onChangeSoundAlert: (next: boolean) => void
  matchedItems: GeneratedWalletResult[]; onDismissMatches: () => void
  disabled: boolean
}

export const BatchTargetMatcher = ({
  selectedAddresses, onChangeSelectedAddresses, stopOnMatch, onChangeStopOnMatch,
  soundAlert, onChangeSoundAlert, matchedItems, onDismissMatches, disabled,
}: BatchTargetMatcherProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)

  const [customInput, setCustomInput] = useState<string>('')
  const [customAddresses, setCustomAddresses] = useState<string[]>([])
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const [savedIndices, setSavedIndices] = useState<Set<number>>(new Set())
  const [failedIndices, setFailedIndices] = useState<Set<number>>(new Set())

  const savedDirectory = useMemo(() => {
    const map = new Map<string, { address: string; label: string; isWatch: boolean }>()
    for (const w of wallets) {
      const lower = w.address.trim().toLowerCase()
      if (lower) map.set(lower, { address: w.address.trim(), label: w.label, isWatch: false })
    }
    for (const t of trackedAddresses) {
      const lower = t.address.trim().toLowerCase()
      if (lower && !map.has(lower)) map.set(lower, { address: t.address.trim(), label: t.label, isWatch: true })
    }
    for (const c of customAddresses) {
      const lower = c.trim().toLowerCase()
      if (lower && !map.has(lower)) map.set(lower, { address: c.trim(), label: 'Custom Target', isWatch: true })
    }
    return Array.from(map.values())
  }, [wallets, trackedAddresses, customAddresses])

  const selectedSet = useMemo(() => new Set(selectedAddresses.map((a) => a.toLowerCase())), [selectedAddresses])

  const toggleAddress = (addr: string): void => {
    const lower = addr.toLowerCase()
    onChangeSelectedAddresses(selectedSet.has(lower) ? selectedAddresses.filter((a) => a.toLowerCase() !== lower) : [...selectedAddresses, lower])
  }

  const customInputError = useMemo((): string | null => {
    const trimmed = customInput.trim()
    if (!trimmed) return null
    const tokens = trimmed.split(/[\s,;]+/).filter(Boolean)
    for (const tok of tokens) {
      const body = tok.startsWith('0x') || tok.startsWith('0X') ? tok.slice(2) : tok
      const bad = Array.from(new Set(body.split('').filter((c) => !/^[0-9a-fA-F]$/.test(c))))
      if (bad.length > 0) return `Rejected non-hex character(s) ${bad.map((c) => `"${c}"`).join(', ')} in "${tok}". Only 0–9 and a–f are allowed.`
      if (body.length > 40) return `Address "${tok}" exceeds 40 hex characters.`
    }
    return null
  }, [customInput])

  const handleAddCustom = (): void => {
    if (customInputError) return
    const tokens = customInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .map((s) => (s.startsWith('0x') || s.startsWith('0X') ? s : s.length === 40 ? `0x${s}` : s))
      .filter((s) => /^0x[a-fA-F0-9]{40}$/.test(s))
    if (tokens.length === 0) return
    setCustomAddresses(Array.from(new Set([...customAddresses, ...tokens])))
    onChangeSelectedAddresses(Array.from(new Set([...selectedAddresses.map((a) => a.toLowerCase()), ...tokens.map((t) => t.toLowerCase())])))
    setCustomInput('')
  }

  const handleSaveMatch = async (m: GeneratedWalletResult, labelBase: string): Promise<void> => {
    const walletId = crypto.randomUUID(), label = `Matched-${labelBase}`, isKey = m.secretType === 'private-key'
    const derivationPath = isKey ? 'key/secp256k1' : "m/44'/60'/0'/0/0"
    try {
      const prog = await getStorageBackend('wordlist').save([
        { id: walletId, label, chain: 'ethereum', family: 'evm', address: m.address, tracked: false, type: isKey ? 'key' : 'seed', secretType: isKey ? 'key' : 'seed', secret: m.phrase, derivationPath },
      ], undefined, { source: 'wordlist', actionType: 'manual-save' })
      if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
      setFailedIndices((prev) => { const n = new Set(prev); n.delete(m.index); return n })
      setSavedIndices((prev) => new Set(prev).add(m.index))
    } catch {
      setFailedIndices((prev) => new Set(prev).add(m.index))
    }
  }

  return (
    <div className="space-y-3">
      {matchedItems.length > 0 && (
        <div role="alert" aria-live="assertive" className="rounded-lg border-2 border-emerald-400 bg-emerald-950/80 p-4 shadow-lg space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <BellRing className="w-5 h-5 text-emerald-400 animate-bounce shrink-0" />
              <span>TARGET ADDRESS MATCH ALERT! ({matchedItems.length} matched)</span>
            </div>
            <button type="button" onClick={onDismissMatches} className="inline-flex items-center gap-1 px-2 py-1 text-xs text-emerald-200 hover:text-white bg-emerald-900/70 rounded border border-emerald-600/60 cursor-pointer">
              <X className="w-3.5 h-3.5" /><span>Dismiss</span>
            </button>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {matchedItems.map((m) => {
              const meta = savedDirectory.find((d) => d.address.toLowerCase() === m.address.toLowerCase())
              const isSaved = savedIndices.has(m.index), isFailed = failedIndices.has(m.index)
              return (
                <div key={m.index} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-slate-950/90 border border-emerald-500/50 text-xs font-mono">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">#{m.index}</span>
                      <span className="text-white font-semibold">{meta?.label ?? 'My Target Address'}</span>
                    </div>
                    <div className="text-sky-300 break-all">{m.address}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={async () => { await navigator.clipboard.writeText(`${m.address}\t${m.phrase}`); setCopiedIdx(m.index); setTimeout(() => setCopiedIdx(null), 1500) }} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer">
                      {copiedIdx === m.index ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedIdx === m.index ? 'Copied' : m.secretType === 'private-key' ? 'Copy Address + Key' : 'Copy Address + Seed'}</span>
                    </button>
                    <button type="button" disabled={isSaved} onClick={() => { void handleSaveMatch(m, meta?.label ?? String(m.index)) }} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded disabled:opacity-50 font-semibold cursor-pointer ${isFailed ? 'bg-rose-500 hover:bg-rose-400 text-slate-950' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'}`}>
                      <Save className="w-3.5 h-3.5" /><span>{isSaved ? 'Saved' : isFailed ? 'Not saved, retry' : 'Save to Wallets'}</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-200">Watch My Addresses for Match Alert</span>
            <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">{selectedAddresses.length} watching</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" disabled={disabled || savedDirectory.length === 0} onClick={() => onChangeSelectedAddresses(savedDirectory.map((d) => d.address.toLowerCase()))} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 disabled:opacity-40 cursor-pointer">
              <CheckSquare className="w-3.5 h-3.5 text-sky-400" /><span>Select All ({savedDirectory.length})</span>
            </button>
            <button type="button" disabled={disabled || selectedAddresses.length === 0} onClick={() => onChangeSelectedAddresses([])} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 disabled:opacity-40 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /><span>Clear</span>
            </button>
            <button type="button" disabled={disabled} onClick={() => onChangeStopOnMatch(!stopOnMatch)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border cursor-pointer ${stopOnMatch ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 font-semibold' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
              <span>Stop on Match: {stopOnMatch ? 'ON' : 'OFF'}</span>
            </button>
            <button type="button" onClick={() => onChangeSoundAlert(!soundAlert)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border cursor-pointer ${soundAlert ? 'bg-sky-500/20 border-sky-500/50 text-sky-300 font-semibold' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
              {soundAlert ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}<span>Sound: {soundAlert ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {savedDirectory.length === 0 ? (
          <p className="text-xs text-slate-500">No saved wallets or watch addresses yet. Paste one or more 0x addresses below to watch during batch generation.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1">
            {savedDirectory.map((item) => {
              const checked = selectedSet.has(item.address.toLowerCase())
              return (
                <button key={item.address.toLowerCase()} type="button" disabled={disabled} onClick={() => toggleAddress(item.address)} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors cursor-pointer ${checked ? 'bg-sky-950/80 border-sky-500/60 text-sky-200' : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'}`}>
                  {checked ? <CheckSquare className="w-3 h-3 text-sky-400 shrink-0" /> : <Square className="w-3 h-3 text-slate-600 shrink-0" />}
                  <span className="font-sans font-medium truncate max-w-[120px]">{item.label}</span>
                  <span className="text-[11px] opacity-80">{item.address.slice(0, 6)}...{item.address.slice(-4)}</span>
                </button>
              )
            })}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <input type="text" disabled={disabled} value={customInput} onChange={(e) => setCustomInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddCustom() } }} aria-invalid={Boolean(customInputError)} placeholder="Add extra 0x... address(es) to watch list (0-9, a-f only)..." className={`flex-1 min-w-[200px] h-8 px-3 text-xs font-mono bg-slate-900 border rounded text-slate-100 placeholder:text-slate-600 focus:outline-none ${customInputError ? 'border-rose-500 focus:border-rose-400' : 'border-slate-800 focus:border-sky-500'}`} />
          <PickFromWallets value={customInput} evmOnly disabled={disabled} onSelect={(w) => { const lower = w.address.toLowerCase(); if (!selectedSet.has(lower)) onChangeSelectedAddresses([...selectedAddresses, lower]) }} />
          <button type="button" disabled={disabled || !customInput.trim() || Boolean(customInputError)} onClick={handleAddCustom} className="inline-flex items-center gap-1 px-3 h-8 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Add Address</span>
          </button>
        </div>
        {customInputError && <p role="alert" className="text-[11px] font-mono text-rose-400">{customInputError}</p>}
      </div>
    </div>
  )
}
