// components/vault/add-watch-address-dialog.tsx — Modal dialog to add single or bulk/CSV watch-only EVM or Bitcoin (all 4 formats) addresses
'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, Plus, ShieldCheck, X } from 'lucide-react'
import { MAX_WATCHLIST_WALLETS } from '@/components/vault/watchlist-refresh-bar'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { MAX_BULK_WATCH_LINES, parseBulkWatchAddresses, validateWatchEvmAddress } from '@/lib/watch-address-utils'
import { selectCustomChains, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { ChainConfig } from '@/types/wallet'

const BITCOIN_CHAIN_OPTION: ChainConfig = {
  id: 'bitcoin',
  name: 'Bitcoin',
  chainId: 0,
  symbol: 'BTC',
  defaultRpcUrl: 'https://mempool.space/api',
}

interface AddWatchAddressDialogProps {
  open: boolean
  onClose: () => void
}

export const AddWatchAddressDialog = ({ open, onClose }: AddWatchAddressDialogProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const addWatchAddress = useWalletStore((s) => s.addWatchAddress)

  const [tab, setTab] = useState<'single' | 'bulk'>('single')
  const [chain, setChain] = useState<string>('ethereum')
  const [tag, setTag] = useState<string>('Watch')
  const [trackOnSave, setTrackOnSave] = useState<boolean>(true)
  const [singleAddress, setSingleAddress] = useState<string>('')
  const [singleLabel, setSingleLabel] = useState<string>('')
  const [bulkText, setBulkText] = useState<string>('')
  const [bulkLabelPrefix, setBulkLabelPrefix] = useState<string>('Watch-')
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const allChains = useMemo(() => [BITCOIN_CHAIN_OPTION, ...SUPPORTED_CHAINS, ...customChains], [customChains])
  const currentTrackedCount = useMemo(() => trackedAddresses.filter((t) => t.tracked).length, [trackedAddresses])
  const isBitcoin = chain === 'bitcoin'

  const existingKeysLower = useMemo(() => {
    const set = new Set<string>()
    for (const w of wallets) set.add(`${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`)
    for (const t of trackedAddresses) set.add(`${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`)
    return set
  }, [wallets, trackedAddresses])

  const singleValidation = useMemo(() => validateWatchEvmAddress(singleAddress, chain, existingKeysLower), [singleAddress, chain, existingKeysLower])
  const bulkSummary = useMemo(() => parseBulkWatchAddresses({ rawText: bulkText, defaultChain: chain, defaultLabelPrefix: bulkLabelPrefix, defaultTag: tag, existingKeysLower }), [bulkText, chain, bulkLabelPrefix, tag, existingKeysLower])

  if (!open) return null

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') setBulkText(reader.result) }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleSaveSingle = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (singleValidation.status !== 'valid' || !singleValidation.normalizedAddress || isSaving) return
    setIsSaving(true); setStatusMsg(null)
    try {
      const canTrack = trackOnSave && currentTrackedCount < MAX_WATCHLIST_WALLETS
      await addWatchAddress({
        address: singleValidation.normalizedAddress,
        label: singleLabel.trim() || `Watch ${singleValidation.normalizedAddress.slice(0, 6)}`,
        chain,
        chainFamily: singleValidation.chainFamily,
        ...(singleValidation.addressType ? { addressType: singleValidation.addressType } : {}),
        batchTag: tag,
        track: canTrack,
      })
      setSingleAddress(''); setSingleLabel(''); setStatusMsg('Watch-only address saved and synced to /api/addresses.')
      setTimeout(() => { setStatusMsg(null); onClose() }, 700)
    } finally { setIsSaving(false) }
  }

  const handleSaveBulk = async (): Promise<void> => {
    const validRows = bulkSummary.rows.filter((r) => r.status === 'valid' && r.normalizedAddress)
    if (validRows.length === 0 || isSaving) return
    setIsSaving(true); setStatusMsg(null)
    try {
      let slotsLeft = Math.max(0, MAX_WATCHLIST_WALLETS - currentTrackedCount)
      for (const row of validRows) {
        const shouldTrack = trackOnSave && slotsLeft > 0
        if (shouldTrack) slotsLeft -= 1
        await addWatchAddress({
          address: row.normalizedAddress!,
          label: row.label,
          chain: row.chain,
          chainFamily: row.chainFamily,
          ...(row.addressType ? { addressType: row.addressType } : {}),
          batchTag: row.tag,
          track: shouldTrack,
        })
      }
      setBulkText(''); setStatusMsg(`Imported ${validRows.length} watch-only address${validRows.length === 1 ? '' : 'es'}.`)
      setTimeout(() => { setStatusMsg(null); onClose() }, 800)
    } finally { setIsSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4" role="dialog" aria-modal="true" aria-labelledby="add-watch-dialog-title">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            <h3 id="add-watch-dialog-title" className="text-sm sm:text-base font-semibold text-slate-100">Add Watch-Only External Address (EVM &amp; Bitcoin)</h3>
            <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-sky-950/80 text-sky-300 border border-sky-700/50">Watch · No Seed/Key</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex p-1 bg-slate-950 border border-slate-800 rounded-md">
              <button type="button" onClick={() => setTab('single')} className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'single' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Single Address</button>
              <button type="button" onClick={() => setTab('bulk')} className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'bulk' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Bulk Paste / CSV (max {MAX_BULK_WATCH_LINES})</button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={trackOnSave} onChange={(e) => setTrackOnSave(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400" />
              <span>Track in Watchlist ({currentTrackedCount}/{MAX_WATCHLIST_WALLETS})</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Chain</label>
              <select value={chain} onChange={(e) => setChain(e.target.value)} className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
                {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Batch Tag</label>
              <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Watch, Treasury, Cold-BTC" className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
          </div>

          {tab === 'single' ? (
            <form onSubmit={(e) => void handleSaveSingle(e)} className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    {isBitcoin ? 'Bitcoin Address (p2wpkh bc1q…, p2tr bc1p…, p2sh 3…, p2pkh 1…)' : 'Public EVM Address (EIP-55 checksum-aware)'}
                  </label>
                  {singleAddress.trim() && <span className={`text-[11px] font-mono ${singleValidation.status === 'valid' ? 'text-emerald-400' : singleValidation.status === 'duplicate' ? 'text-amber-400' : 'text-rose-400'}`}>{singleValidation.reason}</span>}
                </div>
                <input
                  type="text" value={singleAddress} onChange={(e) => setSingleAddress(e.target.value)}
                  placeholder={isBitcoin ? 'bc1q... / bc1p... / 3... / 1...' : '0x...'} spellCheck={false}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Wallet Label</label>
                <input type="text" value={singleLabel} onChange={(e) => setSingleLabel(e.target.value)} placeholder="e.g. Hardware Cold Vault" className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
              </div>
              <div className="flex items-center justify-between pt-2">
                {statusMsg ? <span className="text-xs text-emerald-400">{statusMsg}</span> : <span className="text-[11px] text-slate-500">Syncs public address only via /api/addresses.</span>}
                <button type="submit" disabled={singleValidation.status !== 'valid' || isSaving} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Add Watch Address'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-300">Default Label Prefix:</label>
                  <input type="text" value={bulkLabelPrefix} onChange={(e) => setBulkLabelPrefix(e.target.value)} className="w-32 px-2 py-1 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
                </div>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
                  <span>Upload CSV / TXT</span>
                  <input type="file" accept=".csv,.txt" onChange={handleCsvFileUpload} className="hidden" />
                </label>
              </div>
              <textarea rows={4} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={`Paste up to ${MAX_BULK_WATCH_LINES} lines (0x... or bc1q.../bc1p.../3.../1..., or CSV: address,label,tag,chain)...`} spellCheck={false} className="w-full p-2.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-slate-950 border border-slate-800 text-xs font-mono">
                <span>Valid: <strong className="text-emerald-400">{bulkSummary.validCount}</strong></span>
                <span>Duplicates: <strong className="text-amber-400">{bulkSummary.duplicateCount}</strong></span>
                <span>Invalid: <strong className="text-rose-400">{bulkSummary.invalidCount}</strong></span>
                {bulkSummary.truncatedCount > 0 && <span className="text-amber-300">Capped at {MAX_BULK_WATCH_LINES} (+{bulkSummary.truncatedCount} ignored)</span>}
              </div>
              {bulkSummary.rows.length > 0 && (
                <div className="max-h-40 overflow-y-auto border border-slate-800 rounded bg-slate-950 divide-y divide-slate-900 text-xs font-mono">
                  {bulkSummary.rows.map((r) => (
                    <div key={r.lineNumber} className="px-3 py-1.5 flex items-center justify-between gap-2">
                      <span className="truncate text-slate-300">#{r.lineNumber} · {r.label} · {r.normalizedAddress ?? r.rawAddress} ({r.chain}{r.addressType ? ` · ${r.addressType}` : ''})</span>
                      <span className={`px-1.5 py-0.5 text-[10px] uppercase rounded shrink-0 ${r.status === 'valid' ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50' : r.status === 'duplicate' ? 'bg-amber-950 text-amber-300 border border-amber-700/50' : 'bg-rose-950 text-rose-300 border border-rose-700/50'}`}>{r.status}: {r.reason}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between pt-1">
                {statusMsg ? <span className="text-xs text-emerald-400">{statusMsg}</span> : <span className="text-[11px] text-slate-500">Only valid non-duplicate rows will be saved.</span>}
                <button type="button" disabled={bulkSummary.validCount === 0 || isSaving} onClick={() => void handleSaveBulk()} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Importing...' : `Import ${bulkSummary.validCount} Valid Address${bulkSummary.validCount === 1 ? '' : 'es'}`}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
