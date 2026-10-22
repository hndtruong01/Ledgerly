// components/vault/vanity-results-list.tsx — Vanity results table with highlighted match, attempts, time, 15s auto-hide Reveal, and sticky Save selected bar
'use client'

import { useEffect, useState } from 'react'
import { Check, CheckCircle2, Copy, Eye, EyeOff, PlusCircle, ShieldCheck, Trash2 } from 'lucide-react'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { useWalletStore } from '@/store/wallets'

export interface VanityMatchEntry {
  id: string
  address: string
  privateKey: `0x${string}`
  matchedPattern: string
  cleanPrefix?: string
  cleanSuffix?: string
  attempts: number
  elapsedMs: number
}

interface VanityResultsListProps {
  results: VanityMatchEntry[]
  onClearResults: () => void
}

const REVEAL_SECONDS = 15

const renderHighlightedAddress = (item: VanityMatchEntry): React.ReactElement => {
  const body = item.address.slice(2)
  const pLen = item.cleanPrefix ? item.cleanPrefix.length : 0
  const sLen = item.cleanSuffix ? item.cleanSuffix.length : 0
  const prefixPart = pLen > 0 && body.toLowerCase().startsWith(item.cleanPrefix!.toLowerCase()) ? body.slice(0, pLen) : ''
  const suffixPart = sLen > 0 && body.toLowerCase().endsWith(item.cleanSuffix!.toLowerCase()) ? body.slice(body.length - sLen) : ''
  const midStart = prefixPart.length
  const midEnd = body.length - suffixPart.length
  const midPart = body.slice(midStart, Math.max(midStart, midEnd))

  return (
    <span className="font-mono text-xs text-slate-200">
      <span className="text-slate-500">0x</span>
      {prefixPart && <span className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">{prefixPart}</span>}
      <span>{midPart}</span>
      {suffixPart && <span className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">{suffixPart}</span>}
    </span>
  )
}

const VanityResultTableRow = ({
  item,
  selected,
  onToggleSelect,
}: {
  item: VanityMatchEntry
  selected: boolean
  onToggleSelect: (id: string) => void
}): React.ReactElement => {
  const [isRevealed, setIsRevealed] = useState<boolean>(false)
  const [secondsLeft, setSecondsLeft] = useState<number>(0)
  const [copied, setCopied] = useState<'addr' | 'key' | null>(null)

  useEffect(() => {
    if (!isRevealed) return
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) { setIsRevealed(false); return 0 }
        return prev - 1
      })
    }, 1000)
    const onVis = (): void => { if (document.visibilityState === 'hidden') { setIsRevealed(false); setSecondsLeft(0) } }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis) }
  }, [isRevealed])

  const handleCopy = async (text: string, kind: 'addr' | 'key'): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(kind)
    setTimeout(() => setCopied(null), 1600)
  }

  return (
    <tr className={`hover:bg-slate-900/70 transition-colors ${selected ? 'bg-sky-950/20' : ''}`}>
      <td className="py-2.5 px-3 w-9">
        <input type="checkbox" checked={selected} onChange={() => onToggleSelect(item.id)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
      </td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="flex flex-col gap-0.5">
          {renderHighlightedAddress(item)}
          <span className="text-[10px] font-mono text-emerald-400">{item.matchedPattern}</span>
        </div>
      </td>
      <td className="py-2.5 px-3 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
        {item.attempts.toLocaleString()}
      </td>
      <td className="py-2.5 px-3 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
        {(item.elapsedMs / 1000).toFixed(2)}s
      </td>
      <td className="py-2.5 px-3 font-mono text-xs text-amber-300 whitespace-nowrap">
        {isRevealed ? (
          <span className="break-all">{item.privateKey}</span>
        ) : (
          <span className="text-slate-500 select-none">0x••••••••••••••••••••••••</span>
        )}
      </td>
      <td className="py-2.5 px-3 text-right whitespace-nowrap">
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button" onClick={() => void handleCopy(item.address, 'addr')}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
          >
            {copied === 'addr' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied === 'addr' ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => { if (isRevealed) { setIsRevealed(false); setSecondsLeft(0) } else { setIsRevealed(true); setSecondsLeft(REVEAL_SECONDS) } }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-300 bg-emerald-950/50 border border-emerald-700/60 rounded hover:bg-emerald-900/50 cursor-pointer"
          >
            {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            <span>{isRevealed ? `Hide (${secondsLeft}s)` : 'Reveal (15s)'}</span>
          </button>
          {isRevealed && (
            <button
              type="button" onClick={() => void handleCopy(item.privateKey, 'key')}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-amber-300 bg-amber-950/40 border border-amber-700/60 rounded hover:bg-amber-900/50 cursor-pointer"
            >
              {copied === 'key' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>Key</span>
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

export const VanityResultsList = ({ results, onClearResults }: VanityResultsListProps): React.ReactElement | null => {
  const addWallet = useWalletStore((s) => s.addWallet)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [labelPrefix, setLabelPrefix] = useState<string>('Vanity-')
  const [chain, setChain] = useState<string>('ethereum')
  const [statusNote, setStatusNote] = useState<string | null>(null)

  if (results.length === 0) return null

  const allSelected = results.length > 0 && results.every((r) => selectedIds.has(r.id))
  const handleToggleAll = (): void => {
    setSelectedIds(allSelected ? new Set() : new Set(results.map((r) => r.id)))
  }
  const handleToggleRow = (id: string): void => {
    setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  const handleSaveSelected = async (): Promise<void> => {
    const picked = results.filter((r) => selectedIds.has(r.id))
    if (picked.length === 0) return
    const cleanPrefix = labelPrefix.trim() || 'Vanity-'
    for (let i = 0; i < picked.length; i += 1) {
      const item = picked[i]
      await addWallet({
        label: `${cleanPrefix}${item.address.slice(2, 6)}-${i + 1}`,
        chain,
        address: item.address,
        derivationPath: 'vanity/secp256k1',
        privateKey: item.privateKey,
      })
    }
    setStatusNote(`Saved ${picked.length} vanity wallet(s) to Vault (untracked by default)`)
    setTimeout(() => setStatusNote(null), 3000)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/60 rounded-lg overflow-hidden">
      <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-950/95 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">Discovered Matches ({results.length})</h3>
          {statusNote && <span className="text-xs text-emerald-300 font-mono">{statusNote}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text" value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} placeholder="Vanity-"
            className="w-32 px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
          />
          <select value={chain} onChange={(e) => setChain(e.target.value)} className="px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100">
            {SUPPORTED_CHAINS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button
            type="button" disabled={selectedIds.size === 0} onClick={() => void handleSaveSelected()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Save selected to Vault ({selectedIds.size})</span>
          </button>
          <button
            type="button" onClick={() => { setSelectedIds(new Set()); onClearResults() }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-slate-900 border border-slate-800 hover:bg-rose-950/40 rounded cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/70 text-xs font-medium text-slate-400">
              <th className="py-2.5 px-3 w-9">
                <input type="checkbox" checked={allSelected} onChange={handleToggleAll} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
              </th>
              <th className="py-2.5 px-3">Matched Address</th>
              <th className="py-2.5 px-3">Attempts</th>
              <th className="py-2.5 px-3">Time</th>
              <th className="py-2.5 px-3">Private Key (In-Memory Only)</th>
              <th className="py-2.5 px-3 text-right">Copy / Reveal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {results.map((item) => (
              <VanityResultTableRow key={item.id} item={item} selected={selectedIds.has(item.id)} onToggleSelect={handleToggleRow} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-2.5 bg-slate-950/80 border-t border-slate-800 flex items-center gap-2 text-xs text-sky-300/90">
        <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
        <span>Private keys remain in volatile memory only and are never logged or persisted unless explicitly saved to Vault.</span>
      </div>
    </section>
  )
}
