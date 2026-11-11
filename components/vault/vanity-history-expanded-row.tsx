// components/vault/vanity-history-expanded-row.tsx — Expandable run wallets panel using listByRun (public columns), batch secret client for keys, and "Add to list"
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Copy, FolderPlus, RefreshCw } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { classifyWalletBalance, persistedSnapshotToRowBalance } from '@/components/vault/wallet-balance-types'
import { assignAddressesToNamedList, getMemberListIdsForRow, getNamedLists, subscribeNamedLists, WATCHLIST_LIST_ID } from '@/lib/named-lists'
import { fetchBatchSecretsPaged, getCachedBatchSecret, subscribeBatchSecrets, type BatchWalletLookupTarget } from '@/lib/secret-batch-client'
import { sheetListByRun, type MergedVanityRunEntry, type RunWalletPublicItem } from '@/lib/sheets/runs-client'
import { computeAddressSpecialnessScore } from '@/lib/storage-management'
import { selectCustomChains, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export interface VanityHistoryExpandedRowProps {
  run: MergedVanityRunEntry
}

export const VanityHistoryExpandedRow = ({ run }: VanityHistoryExpandedRowProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses), customChains = useWalletStore(selectCustomChains)
  const revealLocalSecret = useWalletStore((s) => s.revealSecret)
  const [sheetItems, setSheetItems] = useState<RunWalletPublicItem[]>([])
  const [loading, setLoading] = useState<boolean>(true), [secretTick, setSecretTick] = useState<number>(0), [listsTick, setListsTick] = useState<number>(0)
  const [copiedId, setCopiedId] = useState<string | null>(null), [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const lists = useMemo(() => { void listsTick; return getNamedLists() }, [listsTick])
  const [targetListId, setTargetListId] = useState<string>(lists[0]?.id ?? WATCHLIST_LIST_ID)
  const [addedNotice, setAddedNotice] = useState<string | null>(null)

  const loadRunWallets = useCallback(async (forceRefresh = false): Promise<void> => {
    setLoading(true); try { const res = await sheetListByRun({ runId: run.id, date: run.timestamp, forceRefresh }); setSheetItems(res.items) } finally { setLoading(false) }
  }, [run.id, run.timestamp])
  useEffect(() => { void loadRunWallets(false) }, [loadRunWallets])
  useEffect(() => { const u1 = subscribeBatchSecrets(() => setSecretTick((t) => t + 1)), u2 = subscribeNamedLists(() => setListsTick((t) => t + 1)); return () => { u1(); u2() } }, [])

  const mergedWallets = useMemo<RunWalletPublicItem[]>(() => {
    const byAddr = new Map<string, RunWalletPublicItem>()
    for (const s of sheetItems) byAddr.set(s.address.toLowerCase(), s)
    for (const w of wallets) {
      if ((w.runId !== run.id && w.batchId !== run.id) || byAddr.has(w.address.toLowerCase())) continue
      const fam = w.chainFamily ?? 'evm', scoreInfo = computeAddressSpecialnessScore(w.address, fam === 'evm' ? 'evm' : fam)
      const pattern = /^Vanity-([^-]+)(?:-\d+)?$/i.exec(w.label.trim())?.[1] ?? run.patternSummary
      byAddr.set(w.address.toLowerCase(), { id: w.id, walletId: w.id, label: w.label, address: w.address, chain: w.chain, chainFamily: fam, type: w.type === 'key' ? 'key' : 'seed', ...(w.derivationPath ? { derivationPath: w.derivationPath } : {}), runId: run.id, source: w.source ?? run.source, pattern, specialScore: scoreInfo.score, specialTier: scoreInfo.readout, ...(w.balance ? { balance: w.balance } : {}), storageOrigin: w.storageOrigin ?? 'mongodb', createdAt: w.createdAt })
    }
    for (const t of trackedAddresses) {
      if ((t.runId !== run.id && t.batchId !== run.id) || byAddr.has(t.address.toLowerCase())) continue
      const fam = t.chainFamily ?? 'evm', scoreInfo = computeAddressSpecialnessScore(t.address, fam === 'evm' ? 'evm' : fam)
      byAddr.set(t.address.toLowerCase(), { id: t.id, walletId: t.id, label: t.label, address: t.address, chain: t.chain, chainFamily: fam, type: 'watch', ...(t.derivationPath ? { derivationPath: t.derivationPath } : {}), runId: run.id, source: run.source, pattern: run.patternSummary, specialScore: scoreInfo.score, specialTier: scoreInfo.readout, ...(t.balance ? { balance: t.balance } : {}), storageOrigin: t.storageOrigin ?? 'mongodb', createdAt: t.createdAt })
    }
    return Array.from(byAddr.values())
  }, [sheetItems, wallets, trackedAddresses, run.id, run.patternSummary, run.source])

  useEffect(() => {
    if (mergedWallets.length === 0) return
    const targets: BatchWalletLookupTarget[] = mergedWallets.map((w) => ({ walletId: w.walletId, address: w.address, storageOrigin: w.storageOrigin }))
    void fetchBatchSecretsPaged({ targets, skipInFlight: true })
  }, [mergedWallets])

  const allSelected = mergedWallets.length > 0 && mergedWallets.every((w) => selectedIds.has(w.id))
  const handleAddSelectedToList = async (): Promise<void> => {
    const chosen = mergedWallets.filter((w) => selectedIds.has(w.id))
    if (chosen.length === 0) return
    const res = await assignAddressesToNamedList({ listId: targetListId, items: chosen.map((w) => ({ id: w.walletId, address: w.address, chain: w.chain, chainFamily: w.chainFamily, label: w.label })) })
    setSelectedIds(new Set()); setListsTick((t) => t + 1)
    setAddedNotice(`Added ${res.updatedCount} to ${lists.find((l) => l.id === targetListId)?.name ?? targetListId} (moved to Mine)`)
    window.setTimeout(() => setAddedNotice(null), 2500)
  }

  return (
    <div className="p-3.5 bg-slate-950/90 border-t border-slate-800 space-y-2.5" data-secret-tick={secretTick}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">Run Wallets ({mergedWallets.length}) · Run ID: <code className="text-sky-300">{run.id}</code></span>
        <div className="flex flex-wrap items-center gap-2 font-sans">
          {addedNotice && <span className="text-emerald-300 font-mono text-[11px]">{addedNotice}</span>}
          {mergedWallets.length > 0 && (
            <>
              <select value={targetListId} onChange={(e) => setTargetListId(e.target.value)} aria-label="Target list for run wallets" className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-[11px]">
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <button type="button" disabled={selectedIds.size === 0} onClick={() => void handleAddSelectedToList()} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-400 text-slate-950 rounded hover:bg-emerald-300 disabled:opacity-40 cursor-pointer">
                <FolderPlus className="w-3 h-3" /><span>Add to list ({selectedIds.size})</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => void loadRunWallets(true)} disabled={loading} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded cursor-pointer">
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /><span>Reload listByRun</span>
          </button>
        </div>
      </div>
      {loading && mergedWallets.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-400">Loading wallets for run {run.id} via listByRun…</div>
      ) : mergedWallets.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500">No saved wallets returned for this run ({run.matchCount} found, {run.savedCount} saved).</div>
      ) : (
        <div className="overflow-x-auto border border-slate-800 rounded">
          <table className="w-full text-left border-collapse text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/90 text-slate-400">
                <th className="py-2 px-2 w-8"><input type="checkbox" aria-label="Select all run wallets" checked={allSelected} onChange={() => setSelectedIds(allSelected ? new Set() : new Set(mergedWallets.map((w) => w.id)))} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></th>
                <th className="py-2 px-2.5">Address &amp; Label</th>
                <th className="py-2 px-2.5">Pattern</th>
                <th className="py-2 px-2.5">Rarity Score</th>
                <th className="py-2 px-2.5">Balance State</th>
                <th className="py-2 px-2.5">Key / Secret (Batch Client)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {mergedWallets.map((item) => {
                const rowBal = item.balance ? persistedSnapshotToRowBalance(item.balance, item.chain) : undefined
                const balInfo = classifyWalletBalance(rowBal, item.chainFamily, item.chain, customChains)
                const batchSecret = getCachedBatchSecret(item.walletId, item.address), localSecret = revealLocalSecret(item.walletId)
                const secretText = batchSecret?.secret ?? localSecret?.privateKey ?? localSecret?.seedPhrase ?? localSecret?.wif ?? localSecret?.secret ?? null
                const inLists = getMemberListIdsForRow({ walletId: item.walletId, address: item.address, chain: item.chain })
                return (
                  <tr key={item.id} className="hover:bg-slate-900/50">
                    <td className="py-2 px-2 w-8"><input type="checkbox" aria-label={`Select ${item.label}`} checked={selectedIds.has(item.id)} onChange={() => setSelectedIds((p) => { const n = new Set(p); if (n.has(item.id)) n.delete(item.id); else n.add(item.id); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></td>
                    <td className="py-2 px-2.5">
                      <div className="flex items-center gap-1.5"><span className="text-slate-100 font-semibold">{item.label}</span>{inLists.length > 0 && <span className="px-1.5 py-0.2 text-[9px] rounded bg-emerald-950/60 border border-emerald-700/60 text-emerald-300">Mine ({inLists.length} list{inLists.length === 1 ? '' : 's'})</span>}</div>
                      <div className="text-sky-400 text-[11px]"><Eip8117Address address={item.address} /></div>
                    </td>
                    <td className="py-2 px-2.5 text-slate-200">{item.pattern}</td>
                    <td className="py-2 px-2.5"><span className="px-2 py-0.5 rounded border border-purple-500/40 bg-purple-950/40 text-purple-200 text-[11px]">{item.specialScore} pts · {item.specialTier}</span></td>
                    <td className="py-2 px-2.5"><div className="inline-flex items-center gap-1.5 flex-wrap"><span className={`px-1.5 py-0.5 text-[10px] rounded border ${balInfo.checkState === 'fresh' ? 'bg-sky-950/70 text-sky-300 border-sky-500/40' : balInfo.checkState === 'stale' ? 'bg-amber-950/70 text-amber-300 border-amber-500/40' : balInfo.checkState === 'error' ? 'bg-rose-950/70 text-rose-300 border-rose-500/40' : 'bg-slate-900 text-slate-400 border-slate-700'}`}>{balInfo.checkLabel}</span>{balInfo.valueLabel && <span className="px-1.5 py-0.5 text-[10px] rounded border border-slate-700 bg-slate-900 text-slate-300">{balInfo.valueLabel}</span>}<span className="text-slate-300 text-[11px]">{balInfo.mainAmountText ?? balInfo.statusLabel}</span></div></td>
                    <td className="py-2 px-2.5 max-w-[260px]">
                      {secretText ? (
                        <div className="flex items-center justify-between gap-1.5 bg-slate-900 border border-slate-800 rounded px-2 py-1">
                          <span className="text-amber-200 text-[11px] truncate">{secretText}</span>
                          <button type="button" onClick={() => { void navigator.clipboard.writeText(secretText).then(() => { setCopiedId(item.id); window.setTimeout(() => setCopiedId((c) => (c === item.id ? null : c)), 1500) }).catch(() => {}) }} className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer shrink-0">
                            {copiedId === item.id ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}<span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      ) : <span className="text-slate-500 text-[11px]">{item.type === 'watch' ? 'Watch-only' : 'Not in batch cache'}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
