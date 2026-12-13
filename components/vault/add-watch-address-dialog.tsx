// components/vault/add-watch-address-dialog.tsx — Modal dialog to add single or bulk/CSV watch-only addresses with unlimited Watchlist, Add to list selector, and live batch-of-50 type check
'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, Loader2, Plus, ShieldCheck, X } from 'lucide-react'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { useNamedListsState } from '@/components/vault/named-lists-selector'
import { checkSingleAddressTypeQueued, runTypeCheckWhileAdding, type TypeCheckWhileAddingProgress } from '@/lib/addresses/type-check-while-adding'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { getAllRegistryChains } from '@/lib/chains/registry'
import { WATCHLIST_LIST_ID } from '@/lib/named-lists'
import { applySourcePrefixToLabel, parseTagsInput, readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'
import { MAX_BULK_WATCH_LINES, parseBulkWatchAddresses, validateWatchEvmAddress } from '@/lib/watch-address-utils'
import { getSharedWatchlistTrackedCount, WATCHLIST_BULK_CHUNK_SIZE } from '@/lib/watchlist-bulk'
import { selectCustomChains, selectRpcUrls, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { StoredContractType } from '@/types/wallet'

interface AddWatchAddressDialogProps {
  open: boolean
  initialTab?: 'single' | 'bulk'
  onClose: () => void
  onSavedToast?: (message: string) => void
}

export const AddWatchAddressDialog = ({
  open, initialTab = 'single', onClose, onSavedToast,
}: AddWatchAddressDialogProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains), rpcUrls = useWalletStore(selectRpcUrls)
  const addWatchAddress = useWalletStore((s) => s.addWatchAddress)
  const addWatchAddressesBulk = useWalletStore((s) => s.addWatchAddressesBulk)
  const namedLists = useNamedListsState()

  const [tab, setTab] = useState<'single' | 'bulk'>(initialTab), [chain, setChain] = useState<string>('ethereum'), [tag, setTag] = useState<string>('Watch')
  const [sourcePrefix, setSourcePrefix] = useState<string>(() => readSourcePrefix('add')), [tagsInput, setTagsInput] = useState<string>('')
  const [selectedListId, setSelectedListId] = useState<string>(WATCHLIST_LIST_ID)
  const [trackOnSave, setTrackOnSave] = useState<boolean>(true)
  const [checkTypeOnAdd, setCheckTypeOnAdd] = useState<boolean>(true)
  const [singleAddress, setSingleAddress] = useState<string>(''), [singleLabel, setSingleLabel] = useState<string>('')
  const [bulkText, setBulkText] = useState<string>(''), [bulkLabelPrefix, setBulkLabelPrefix] = useState<string>('Watch-')
  const [isSaving, setIsSaving] = useState<boolean>(false), [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [typeProgress, setTypeProgress] = useState<TypeCheckWhileAddingProgress | null>(null)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)

  useEffect(() => { if (open) { setTab(initialTab); setSourcePrefix(readSourcePrefix('add')); setTypeProgress(null); setBulkProgress(null) } }, [open, initialTab])

  const allChains = useMemo(() => getAllRegistryChains(customChains), [customChains])
  const currentTrackedCount = useMemo(() => getSharedWatchlistTrackedCount(trackedAddresses), [trackedAddresses])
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

  const resolveSelectedListIds = (): string[] => {
    const ids = new Set<string>()
    if (selectedListId) ids.add(selectedListId)
    if (trackOnSave) ids.add(WATCHLIST_LIST_ID)
    return Array.from(ids)
  }

  const handleSaveSingle = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (singleValidation.status !== 'valid' || !singleValidation.normalizedAddress || isSaving) return
    setIsSaving(true); setStatusMsg(null); setTypeProgress(null)
    try {
      const normalizedAddress = singleValidation.normalizedAddress
      const fallbackBase = `Watch ${normalizedAddress.slice(0, 6)}`
      const savedLabel = applySourcePrefixToLabel(singleLabel, sourcePrefix, fallbackBase)
      const parsedTags = parseTagsInput(tagsInput)
      const listIds = resolveSelectedListIds()
      const shouldTrack = trackOnSave || selectedListId === WATCHLIST_LIST_ID

      let contractType: StoredContractType = 'Unchecked'
      let chainTypes: Record<string, StoredContractType> = { [chain.toLowerCase()]: 'Unchecked' }
      if (checkTypeOnAdd) {
        setTypeProgress({ completed: 0, total: 1, currentBatch: 1, totalBatches: 1, waitingSec: 0, progressLine: 'checked 0 of 1, next batch in 0s' })
        const typeRes = await checkSingleAddressTypeQueued(normalizedAddress, chain, rpcUrls)
        contractType = typeRes.contractType
        chainTypes = typeRes.chainTypes
        setTypeProgress({ completed: 1, total: 1, currentBatch: 1, totalBatches: 1, waitingSec: 0, progressLine: 'checked 1 of 1, next batch in 0s' })
      }

      await addWatchAddress({
        address: normalizedAddress, label: savedLabel, chain, chainFamily: singleValidation.chainFamily,
        ...(singleValidation.addressType ? { addressType: singleValidation.addressType } : {}),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
        ...(listIds.length > 0 ? { listIds } : {}),
        contractType, chainTypes,
        batchTag: tag, track: shouldTrack, isInternalBatch: false,
      })
      setSingleAddress(''); setSingleLabel(''); setStatusMsg(`Saved watch address (${contractType}) and synced to /api/addresses.`)
      onSavedToast?.(`Saved watch address ${savedLabel} (${chain.toUpperCase()})`)
      setTimeout(() => { setStatusMsg(null); onClose() }, 600)
    } finally { setIsSaving(false) }
  }

  const handleSaveBulk = async (): Promise<void> => {
    const validRows = bulkSummary.rows.filter((r) => r.status === 'valid' && Boolean(r.normalizedAddress))
    if (validRows.length === 0 || isSaving) return
    setIsSaving(true); setStatusMsg(null); setTypeProgress(null); setBulkProgress(null)
    try {
      const parsedTags = parseTagsInput(tagsInput)
      const listIds = resolveSelectedListIds()
      const shouldTrack = trackOnSave || selectedListId === WATCHLIST_LIST_ID

      const typeMap = checkTypeOnAdd
        ? await runTypeCheckWhileAdding({
            items: validRows.map((r) => ({ address: r.normalizedAddress ?? r.rawAddress, chain: r.chain })),
            userRpcMap: rpcUrls,
            onProgress: setTypeProgress,
          })
        : new Map()

      const bulkInputs = validRows.map((row) => {
        const addr = row.normalizedAddress ?? row.rawAddress
        const key = `${row.chain.toLowerCase()}:${addr.toLowerCase()}`
        const resolvedType = typeMap.get(key)
        const contractType: StoredContractType = resolvedType?.contractType ?? 'Unchecked'
        const chainTypes: Record<string, StoredContractType> = resolvedType?.chainTypes ?? { [row.chain.toLowerCase()]: 'Unchecked' }
        return {
          address: addr,
          label: applySourcePrefixToLabel(row.label, sourcePrefix, row.label),
          chain: row.chain,
          chainFamily: row.chainFamily,
          ...(row.addressType ? { addressType: row.addressType } : {}),
          ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
          ...(listIds.length > 0 ? { listIds } : {}),
          contractType,
          chainTypes,
          batchTag: row.tag,
          track: shouldTrack,
          isInternalBatch: false,
        }
      })
      const result = await addWatchAddressesBulk(bulkInputs, { chunkSize: WATCHLIST_BULK_CHUNK_SIZE, onProgress: setBulkProgress })
      const msg = `Imported ${result.allowedCount} watch-only address${result.allowedCount === 1 ? '' : 'es'} in chunks of ${WATCHLIST_BULK_CHUNK_SIZE}.`
      setBulkText(''); setStatusMsg(msg)
      onSavedToast?.(msg)
      setTimeout(() => { setStatusMsg(null); onClose() }, 700)
    } finally { setIsSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="add-watch-dialog-title">
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-950/60 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 id="add-watch-dialog-title" className="text-sm sm:text-base font-semibold text-slate-100">Add Watch-Only External Address</h3>
            <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-sky-950/80 text-sky-300 border border-sky-700/50">Watch · Unlimited</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex flex-wrap p-1 bg-slate-950 border border-slate-800 rounded-md w-full sm:w-auto">
              <button type="button" onClick={() => setTab('single')} className={`wallets-btn-press flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'single' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Single Address</button>
              <button type="button" onClick={() => setTab('bulk')} className={`wallets-btn-press flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded cursor-pointer ${tab === 'bulk' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Bulk Paste / CSV (max {MAX_BULK_WATCH_LINES})</button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={trackOnSave} onChange={(e) => setTrackOnSave(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400" />
                <span>Track in Watchlist ({currentTrackedCount})</span>
              </label>
              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={checkTypeOnAdd} onChange={(e) => setCheckTypeOnAdd(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-emerald-400" />
                <span>Check address type while adding</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Chain</label>
              <select value={chain} onChange={(e) => setChain(e.target.value)} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
                {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Add to list</label>
              <select
                value={selectedListId}
                onChange={(e) => {
                  setSelectedListId(e.target.value)
                  if (e.target.value === WATCHLIST_LIST_ID) setTrackOnSave(true)
                }}
                className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100"
              >
                {namedLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Source Prefix (A-)</label>
              <input type="text" value={sourcePrefix} onChange={(e) => setSourcePrefix(writeSourcePrefix('add', e.target.value))} placeholder="A- (clear to omit)" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Batch Tag</label>
              <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Watch, Treasury" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Tags</label>
              <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="e.g. cold, multisig" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            </div>
          </div>

          {typeProgress && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-sky-500/30 bg-sky-950/30 text-xs font-mono text-sky-200">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                Type check (50/batch): {typeProgress.progressLine}
              </span>
              <span>Batch {typeProgress.currentBatch}/{typeProgress.totalBatches}</span>
            </div>
          )}
          {bulkProgress && <BulkSaveProgressBar progress={bulkProgress} label={`Watchlist Bulk Save (${WATCHLIST_BULK_CHUNK_SIZE}/chunk)`} chunkSize={WATCHLIST_BULK_CHUNK_SIZE} />}

          {tab === 'single' ? (
            <form onSubmit={(e) => void handleSaveSingle(e)} className="space-y-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                  <label className="text-xs font-medium text-slate-300">{isBitcoin ? 'Bitcoin Address (p2wpkh bc1q…, p2tr bc1p…, p2sh 3…, p2pkh 1…)' : 'Public EVM Address (EIP-55 checksum-aware)'}</label>
                  {singleAddress.trim() && <span className={`text-[11px] font-mono ${singleValidation.status === 'valid' ? 'text-emerald-400' : singleValidation.status === 'duplicate' ? 'text-amber-400' : 'text-rose-400'}`}>{singleValidation.reason}</span>}
                </div>
                <input type="text" value={singleAddress} onChange={(e) => setSingleAddress(e.target.value)} placeholder={isBitcoin ? 'bc1q... / bc1p... / 3... / 1...' : '0x...'} spellCheck={false} className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
                {singleAddress.trim().length >= 12 && <div className="mt-1.5 flex items-center gap-2"><LookalikeBadge address={singleAddress.trim()} /></div>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Wallet Label</label>
                <input type="text" value={singleLabel} onChange={(e) => setSingleLabel(e.target.value)} placeholder="e.g. Hardware Cold Vault" className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {statusMsg ? <span className="text-xs text-emerald-400">{statusMsg}</span> : <span className="text-[11px] text-slate-500">Syncs public address only via /api/addresses.</span>}
                <button type="submit" disabled={singleValidation.status !== 'valid' || isSaving} className="wallets-btn-press min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /><span>{isSaving ? 'Saving...' : 'Add Watch Address'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-300">Default Label Prefix:</label>
                  <input type="text" value={bulkLabelPrefix} onChange={(e) => setBulkLabelPrefix(e.target.value)} className="w-32 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
                </div>
                <label className="wallets-btn-press min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" /><span>Upload CSV / TXT</span>
                  <input type="file" accept=".csv,.txt" onChange={handleCsvFileUpload} className="hidden" />
                </label>
              </div>
              <textarea rows={4} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={`Paste up to ${MAX_BULK_WATCH_LINES} lines (0x... or bc1q.../bc1p.../3.../1..., or CSV: address,label,tag,chain)...`} spellCheck={false} className="w-full p-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-500" />
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-slate-950 border border-slate-800 text-xs font-mono">
                <span>Valid: <strong className="text-emerald-400">{bulkSummary.validCount}</strong></span>
                <span>Duplicates: <strong className="text-amber-400">{bulkSummary.duplicateCount}</strong></span>
                <span>Invalid: <strong className="text-rose-400">{bulkSummary.invalidCount}</strong></span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {statusMsg ? <span className="text-xs text-emerald-400">{statusMsg}</span> : <span className="text-[11px] text-slate-500">Adds all valid rows in chunks of {WATCHLIST_BULK_CHUNK_SIZE}.</span>}
                <button type="button" disabled={bulkSummary.validCount === 0 || isSaving} onClick={() => void handleSaveBulk()} className="wallets-btn-press min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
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
