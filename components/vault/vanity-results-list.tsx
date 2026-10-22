// components/vault/vanity-results-list.tsx — Vanity match results list with matched pattern, 15s auto-hide private key reveal, and save to wallets
'use client'

import { useEffect, useState } from 'react'
import { Check, CheckCircle2, Copy, Eye, EyeOff, PlusCircle, ShieldCheck } from 'lucide-react'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { useWalletStore } from '@/store/wallets'

export interface VanityMatchEntry {
  id: string
  address: string
  privateKey: `0x${string}`
  matchedPattern: string
  attempts: number
  elapsedMs: number
}

const REVEAL_SECONDS = 15

const VanityMatchCard = ({ item }: { item: VanityMatchEntry }): React.ReactElement => {
  const addWallet = useWalletStore((s) => s.addWallet)
  const [isRevealed, setIsRevealed] = useState<boolean>(false)
  const [secondsLeft, setSecondsLeft] = useState<number>(0)
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const [copiedKey, setCopiedKey] = useState<boolean>(false)
  const [label, setLabel] = useState<string>(`Vanity-${item.address.slice(0, 6)}`)
  const [chain, setChain] = useState<string>('ethereum')
  const [saved, setSaved] = useState<boolean>(false)
  const [saving, setSaving] = useState<boolean>(false)

  useEffect(() => {
    if (!isRevealed) return
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) { setIsRevealed(false); return 0 }
        return prev - 1
      })
    }, 1000)
    const onVis = (): void => {
      if (document.visibilityState === 'hidden') { setIsRevealed(false); setSecondsLeft(0) }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [isRevealed])

  const handleToggleReveal = (): void => {
    if (isRevealed) { setIsRevealed(false); setSecondsLeft(0) }
    else { setIsRevealed(true); setSecondsLeft(REVEAL_SECONDS) }
  }

  const handleCopyAddress = async (): Promise<void> => {
    await navigator.clipboard.writeText(item.address)
    setCopiedAddr(true)
    setTimeout(() => setCopiedAddr(false), 2000)
  }

  const handleCopyKey = async (): Promise<void> => {
    await navigator.clipboard.writeText(item.privateKey)
    setCopiedKey(true)
    setTimeout(() => setCopiedKey(false), 2000)
  }

  const handleSave = async (): Promise<void> => {
    if (saved || saving) return
    setSaving(true)
    try {
      await addWallet({
        label: label.trim() || `Vanity-${item.address.slice(0, 6)}`,
        chain,
        address: item.address,
        derivationPath: 'vanity/secp256k1',
        privateKey: item.privateKey,
      })
      setSaved(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="p-5 bg-slate-900/60 border border-emerald-500/40 rounded-lg space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Matched Vanity Address</h3>
              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-emerald-950/70 border border-emerald-500/60 text-emerald-300">
                {item.matchedPattern}
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              Verified with viem · {item.attempts.toLocaleString()} attempts in {(item.elapsedMs / 1000).toFixed(2)}s
            </p>
          </div>
        </div>

        <button
          type="button" onClick={handleToggleReveal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-emerald-600/60 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60 cursor-pointer"
        >
          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{isRevealed ? `Hide Key (${secondsLeft}s)` : 'Reveal Key (15s)'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Address</span>
            <button type="button" onClick={() => void handleCopyAddress()} className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer">
              {copiedAddr ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedAddr ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <code className="block font-mono text-xs text-sky-300 break-all">{item.address}</code>
        </div>

        <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Private Key {isRevealed ? `(Auto-hides in ${secondsLeft}s)` : '(Masked)'}
            </span>
            {isRevealed && (
              <button type="button" onClick={() => void handleCopyKey()} className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer">
                {copiedKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
              </button>
            )}
          </div>
          <code className="block font-mono text-xs text-amber-300 break-all">
            {isRevealed ? item.privateKey : '0x••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••'}
          </code>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-slate-800/80">
        <div className="flex items-center gap-2 text-xs text-sky-300/90">
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
          <span>Verify with a trusted offline wallet before funding.</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Wallet label"
            className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100"
          />
          <select value={chain} onChange={(e) => setChain(e.target.value)} className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100">
            {SUPPORTED_CHAINS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button
            type="button" disabled={saved || saving} onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md cursor-pointer"
          >
            {saved ? <Check className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5" />}
            <span>{saved ? 'Saved to Wallets' : saving ? 'Saving…' : 'Save to Wallets'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export const VanityResultsList = ({ results }: { results: VanityMatchEntry[] }): React.ReactElement | null => {
  if (results.length === 0) return null
  return (
    <section className="space-y-4">
      {results.map((item) => (
        <VanityMatchCard key={item.id} item={item} />
      ))}
    </section>
  )
}
