// components/vault/address-book-panel.tsx — Address Book management (address, label, group, note, source) with Lookalike, ActivityTypeBadge, filter, and QR dialog
'use client'

import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CheckCircle2, Plus, QrCode, RefreshCw, Trash2 } from 'lucide-react'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import { QrCodeDialog } from '@/components/vault/qr-code-dialog'
import {
  deleteAddressBookEntryClient, fetchAddressBookClient, getCachedAddressBook, subscribeAddressBook,
  syncWalletsToAddressBookClient, upsertAddressBookEntryClient, type AddressBookEntry,
} from '@/lib/address-book'
import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
import { isValidBitcoinAddress } from '@/lib/btc'
import { parseUrlStateForPage } from '@/lib/url-state'
import { selectRpcUrls, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const resolveEntryChain = (entry: AddressBookEntry): string => {
  if (isValidBitcoinAddress(entry.address)) return 'bitcoin'
  const m = entry.note?.match(/Chain:\s*([a-z0-9_-]+)/i)
  return m?.[1]?.toLowerCase() ?? 'ethereum'
}

export interface AddressBookPanelProps {
  initialAddress?: string
  initialLabel?: string
  initialChain?: string
}

export const AddressBookPanel = ({
  initialAddress,
  initialLabel,
  initialChain,
}: AddressBookPanelProps = {}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), tracked = useWalletStore(selectTrackedAddresses), rpcUrls = useWalletStore(selectRpcUrls)

  const [initUrl] = useState(() =>
    parseUrlStateForPage('home', typeof window !== 'undefined' ? window.location.search : '').state
  )
  const [entries, setEntries] = useState<AddressBookEntry[]>(() => getCachedAddressBook())
  const [address, setAddress] = useState<string>(() => initialAddress || initUrl.addr || '')
  const [label, setLabel] = useState<string>(() => initialLabel || initUrl.label || '')
  const [group, setGroup] = useState<string>('Contacts')
  const [note, setNote] = useState<string>(() => {
    const ch = initialChain || (initUrl.addr ? initUrl.chain : '')
    return ch ? `Chain: ${ch}` : ''
  })
  const [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all'), [typeTick, setTypeTick] = useState<number>(0)
  const [busy, setBusy] = useState<boolean>(false), [checkingTypes, setCheckingTypes] = useState<boolean>(false)
  const [qrTarget, setQrTarget] = useState<{ address: string; label?: string } | null>(null)

  useEffect(() => {
    if (initialAddress) setAddress(initialAddress)
    if (initialLabel) setLabel(initialLabel)
    if (initialChain) setNote(`Chain: ${initialChain}`)
  }, [initialAddress, initialLabel, initialChain])

  useEffect(() => {
    const unsub = subscribeAddressBook(setEntries)
    const unsubTypes = subscribeAddressTypes(() => setTypeTick((t) => t + 1))
    void fetchAddressBookClient()
    return () => { unsub(); unsubTypes() }
  }, [])

  const visibleEntries = useMemo(() => {
    void typeTick
    if (typeFilter === 'all') return entries
    return entries.filter((e) => matchesAddressTypeFilter(e.address, resolveEntryChain(e), typeFilter))
  }, [entries, typeFilter, typeTick])

  const handleCheckVisibleTypes = async (): Promise<void> => {
    if (checkingTypes || visibleEntries.length === 0) return
    setCheckingTypes(true)
    try {
      const byChain = new Map<string, string[]>()
      for (const e of visibleEntries.slice(0, 25)) {
        const c = resolveEntryChain(e)
        byChain.set(c, [...(byChain.get(c) ?? []), e.address])
      }
      for (const [c, addrs] of byChain.entries()) await classifyBatch(addrs, c, { max: 25, userRpcMap: rpcUrls })
    } finally { setCheckingTypes(false) }
  }

  const handleSyncFromWallets = async (): Promise<void> => {
    setBusy(true)
    try {
      const items = [
        ...wallets.map((w) => ({ address: w.address, label: w.label, group: w.batchTag || 'Wallets', note: `Chain: ${w.chain}` })),
        ...tracked.map((t) => ({ address: t.address, label: t.label, group: 'Watchlist', note: `Chain: ${t.chain}` })),
      ]
      await syncWalletsToAddressBookClient(items)
    } finally { setBusy(false) }
  }

  const handleAdd = async (): Promise<void> => {
    if (!address.trim() || !label.trim()) return
    setBusy(true)
    try {
      await upsertAddressBookEntryClient({ address: address.trim(), label: label.trim(), group: group.trim() || 'General', note: note.trim(), source: 'manual' })
      setAddress(''); setLabel(''); setNote('')
    } finally { setBusy(false) }
  }

  return (
    <section className="space-y-6">
      <QrCodeDialog address={qrTarget?.address ?? null} label={qrTarget?.label} onClose={() => setQrTarget(null)} />

      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-400" />
              <span>Address Book &amp; Lookalike Poisoning Guard</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compares the first 4 and last 4 hex characters of any incoming address against saved entries to flag address-poisoning lookalikes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as AddressTypeFilterOption)} aria-label="Filter Address Book by type" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
              <option value="all">Type: All ({entries.length})</option>
              <option value="eoa">EOA only</option>
              <option value="contract">Contract only</option>
              <option value="btc-address">Address (BTC)</option>
              <option value="unknown">Unknown</option>
            </select>
            <button
              type="button" disabled={checkingTypes || visibleEntries.length === 0} onClick={() => void handleCheckVisibleTypes()}
              title="Batch classify visible addresses (max 25 per click)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-sky-500/40 rounded-md disabled:opacity-40 cursor-pointer"
            >
              {checkingTypes ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" /> : <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />}
              <span>Check types (max 25)</span>
            </button>
            <button
              type="button" disabled={busy} onClick={() => void handleSyncFromWallets()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900 border border-sky-500/40 rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Sync from Wallets ({wallets.length + tracked.length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 pt-2 border-t border-slate-800">
          <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x… or chain address" className="sm:col-span-2 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <PickFromWallets
            value={address}
            disabled={busy}
            onSelect={(w) => {
              setAddress(w.address)
              if (!label.trim()) setLabel(w.label)
              setNote(`Chain: ${w.chain}`)
            }}
          />
          <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. Treasury Vault)" className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <input type="text" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Group (e.g. DeFi, CEX)" className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <button type="button" disabled={busy || !address.trim() || !label.trim()} onClick={() => void handleAdd()} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Save Entry</span>
          </button>
        </div>
        {address.trim().length >= 10 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Lookalike check on typed address:</span>
            <LookalikeBadge address={address.trim()} />
          </div>
        )}

        <div className="divide-y divide-slate-800 text-xs">
          {visibleEntries.length === 0 ? (
            <p className="py-6 text-center text-slate-500 font-mono">No Address Book entries match your current filter.</p>
          ) : (
            visibleEntries.map((e) => {
              const entryChain = resolveEntryChain(e)
              return (
                <div key={e.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-100">{e.label}</span>
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300 font-mono">{e.group}</span>
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-sky-950/60 text-sky-300 font-mono">{e.source}</span>
                      <ActivityTypeBadge chain={entryChain} address={e.address} compact />
                      <LookalikeBadge address={e.address} />
                    </div>
                    <div className="font-mono text-slate-400 break-all">{e.address}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setQrTarget({ address: e.address, label: e.label })} className="p-1.5 text-slate-300 hover:text-sky-300 hover:bg-slate-800 rounded cursor-pointer" title="Show QR Code">
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => void deleteAddressBookEntryClient(e.id)} className="p-1.5 text-rose-400 hover:bg-rose-950/50 rounded cursor-pointer" title="Delete entry">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </section>
  )
}
