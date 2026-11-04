// components/vault/add-watch-address-dialog.tsx — Modal dialog to add single or bulk/CSV watch-only EVM or Bitcoin (all 4 formats) addresses
'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, Plus, ShieldCheck, X } from 'lucide-react'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { MAX_WATCHLIST_WALLETS } from '@/components/vault/watchlist-refresh-bar'
import { getAllRegistryChains } from '@/lib/chains/registry'
import { applySourcePrefixToLabel, parseTagsInput, readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'
import { MAX_BULK_WATCH_LINES, parseBulkWatchAddresses, validateWatchEvmAddress } from '@/lib/watch-address-utils'
import { selectCustomChains, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

interface AddWatchAddressDialogProps {
  open: boolean
  initialTab?: 'single' | 'bulk'
  onClose: () => void
  onSavedToast?: (message: string) => void
}

export const AddWatchAddressDialog = ({
  open, initialTab = 'single', onClose, onSavedToast,
}: AddWatchAddressDialogProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses), customChains = useWalletStore(selectCustomChains)
  const addWatchAddress = useWalletStore((s) => s.addWatchAddress)
  const addWatchAddressesBulk = useWalletStore((s) => s.addWatchAddressesBulk)

  const [tab, setTab] = useState<'single' | 'bulk'>(initialTab), [chain, setChain] = useState<string>('ethereum'), [tag, setTag] = useState<string>('Watch')
  const [sourcePrefix, setSourcePrefix] = useState<string>(() => readSourcePrefix('add')), [tagsInput, setTagsInput] = useState<string>('')
  const [trackOnSave, setTrackOnSave] = useState<boolean>(true), [singleAddress, setSingleAddress] = useState<string>(''), [singleLabel, setSingleLabel] = useState<string>('')
  const [bulkText, setBulkText] = useState<string>(''), [bulkLabelPrefix, setBulkLabelPrefix] = useState<string>('Watch-')
  const [isSaving, setIsSaving] = useState<boolean>(false), [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => { if (open) { setTab(initialTab); setSourcePrefix(readSourcePrefix('add')) } }, [open, initialTab])

  const allChains = useMemo(() => getAllRegistryChains(customChains), [customChains])
  const currentTrackedCount = useMemo(() => trackedAddresses.filter((t) => t.tracked).length, [trackedAddresses])
  const isBitcoin = chain === 'bitcoin'

  const existingKeysLower = useMemo(() => {
    const set = new Set<string>()
    for (const w of wallets) set.add(`${w.chain.toLowerCase()}:${w.address.trim().toLowerCase()}`)
    for (const t of trackedAddresses) set.add(`${t.chain.toLowerCase()}:${t.address.trim().toLowerCase()}`)
    return set
  }, [wallets, trackedAddresses])

  const effectiveBulkPrefix = useMemo(() => {
    const base = bulkLabelPrefix.trim() || 'Watch-'
    return sourcePrefix.trim() ? applySourcePrefixToLabel(base, sourcePrefix, 'Watch-') : base
  }, [bulkLabelPrefix, sourcePrefix])

  const singleValidation = useMemo(() => validateWatchEvmAddress(singleAddress, chain, existingKeysLower), [singleAddress, chain, existingKeysLower])
  const bulkSummary = useMemo(() => parseBulkWatchAddresses({ rawText: bulkText, defaultChain: chain, defaultLabelPrefix: effectiveBulkPrefix, defaultTag: tag, existingKeysLower }), [bulkText, chain, effectiveBulkPrefix, tag, existingKeysLower])

  if (!open) return null

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]; if (!file) return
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
      const fallbackBase = `Watch ${singleValidation.normalizedAddress.slice(0, 6)}`
      const savedLabel = applySourcePrefixToLabel(singleLabel, sourcePrefix, fallbackBase)
      const parsedTags = parseTagsInput(tagsInput)
      await addWatchAddress({
        address: singleValidation.normalizedAddress, label: savedLabel, chain, chainFamily: singleValidation.chainFamily,
        ...(singleValidation.addressType ? { addressType: singleValidation.addressType } : {}),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}), batchTag: tag, track: canTrack, isInternalBatch: false,
      })
      setSingleAddress(''); setSingleLabel(''); setStatusMsg('Watch-only address saved and synced to /api/addresses.')
      onSavedToast?.(`Saved watch address ${savedLabel} (${chain.toUpperCase()})`)
      setTimeout(() => { setStatusMsg(null); onClose() }, 600)
    } finally { setIsSaving(false) }
  }

  const handleSaveBulk = async (): Promise<void> => {
    const validRows = bulkSummary.rows.filter((r) => r.status === 'valid' && r.normalizedAddress)
    if (validRows.length === 0 || isSaving) return
    setIsSaving(true); setStatusMsg(null)
    try {
      const parsedTags = parseTagsInput(tagsInput)
      const bulkInputs = validRows.map((row) => ({
        address: row.normalizedAddress!,
        label: applySourcePrefixToLabel(row.label, sourcePrefix, row.label),
        chain: row.chain,
        chainFamily: row.chainFamily,
        ...(row.addressType ? { addressType: row.addressType } : {}),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
        batchTag: row.tag,
        track: trackOnSave,
        isInternalBatch: false,
      }))
      const result = await addWatchAddressesBulk(bulkInputs, { enforceCap: trackOnSave, maxCap: MAX_WATCHLIST_WALLETS })
      const msg = result.warningMessage
        ? `Imported ${result.allowedCount} watch-only address(es) (${result.warningMessage}).`
        : `Imported ${result.allowedCount} watch-only address${result.allowedCount === 1 ? '' : 'es'}.`
      setBulkText(''); setStatusMsg(msg)
      onSavedToast?.(msg)
      setTimeout(() => { setStatusMsg(null); onClose() }, 700)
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
          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex p-1 bg-slate-950 border border-slate-800 rounded-md">
              <button type="button" onClick={() => setTab('single')} className={`wallets-btn-press px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'single' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Single Address</button>
              <button type="button" onClick={() => setTab('bulk')} className={`wallets-btn-press px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'bulk' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Bulk Paste / CSV (max {MAX_BULK_WATCH_LINES})</button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={trackOnSave} onChange={(e) => setTrackOnSave(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400" />
              <span>Track in Watchlist ({currentTrackedCount}/{MAX_WATCHLIST_WALLETS})</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Chain</label>
              <select value={chain} onChange={(e) => setChain(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
                {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1" title="Default A- for Add/Watch. Auto-prepended unless cleared.">Source Prefix (A-)</label>
              <input type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('add', e.target.value))} placeholder="A- (clear to omit)" className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Batch Tag</label>
              <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Watch, Treasury" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Tags (comma-separated)</label>
              <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. cold, multisig" className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
          </div>

          {tab === 'single' ? (
            <form onSubmit={(e) => void handleSaveSingle(e)} className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">{isBitcoin ? 'Bitcoin Address (p2wpkh bc1q…, p2tr bc1p…, p2sh 3…, p2pkh 1…)' : 'Public EVM Address (EIP-55 checksum-aware)'}</label>
                  {singleAddress.trim() && <span className={`text-[11px] font-mono ${singleValidation.status === 'valid' ? 'text-emerald-400' : singleValidation.status === 'duplicate' ? 'text-amber-400' : 'text-rose-400'}`}>{singleValidation.reason}</span>}
                </div>
                <input type="text" value={singleAddress} onChange={(e) => setSingleAddress(e.target.value)} placeholder={isBitcoin ? 'bc1q... / bc1p... / 3... / 1...' : '0x...'} spellCheck={false} className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
                {singleAddress.trim().length >= 12 && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <LookalikeBadge address={singleAddress.trim()} />
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Wallet Label</label>
                <input type="text" value={singleLabel} onChange={(e) => setSingleLabel(e.target.value)} placeholder="e.g. Hardware Cold Vault" className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
              </div>
              <div className="flex items-center justify-between pt-2">
                {statusMsg ? <span className="text-xs text-emerald-400">{statusMsg}</span> : <span className="text-[11px] text-slate-500">Syncs public address only via /api/addresses.</span>}
                <button type="submit" disabled={singleValidation.status !== 'valid' || isSaving} className="wallets-btn-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /><span>{isSaving ? 'Saving...' : 'Add Watch Address'}</span>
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
                <label className="wallets-btn-press inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" /><span>Upload CSV / TXT</span>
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
                    <div key={r.lineNumber} className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate text-slate-300">#{r.lineNumber} · {r.label} · {r.normalizedAddress ?? r.rawAddress} ({r.chain}{r.addressType ? ` · ${r.addressType}` : ''})</span>
                      <div className="flex items-center gap-1.5">
                        <LookalikeBadge address={r.normalizedAddress ?? r.rawAddress} />
                        <span className={`px-1.5 py-0.5 text-[10px] uppercase rounded shrink-0 ${r.status === 'valid' ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50' : r.status === 'duplicate' ? 'bg-amber-950 text-amber-300 border border-amber-700/50' : 'bg-rose-950 text-rose-300 border border-rose-700/50'}`}>{r.status}: {r.reason}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between pt-1">
                {statusMsg ? <span className="text-xs text-emerald-400">{statusMsg}</span> : <span className="text-[11px] text-slate-500">Only valid non-duplicate rows will be saved.</span>}
                <button type="button" disabled={bulkSummary.validCount === 0 || isSaving} onClick={() => void handleSaveBulk()} className="wallets-btn-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
                  <CheckCircle2 className="w-3.5 h-3.5" /><span>{isSaving ? 'Importing...' : `Import ${bulkSummary.validCount} Valid Address${bulkSummary.validCount === 1 ? '' : 'es'}`}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
