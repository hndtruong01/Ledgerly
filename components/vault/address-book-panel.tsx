// components/vault/address-book-panel.tsx — Address Book management (address, label, group, note, source) with Lookalike & QR dialog
'use client'

import { useEffect, useState } from 'react'
import { BookOpen, Plus, QrCode, RefreshCw, Trash2 } from 'lucide-react'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { QrCodeDialog } from '@/components/vault/qr-code-dialog'
import {
  deleteAddressBookEntryClient,
  fetchAddressBookClient,
  getCachedAddressBook,
  subscribeAddressBook,
  syncWalletsToAddressBookClient,
  upsertAddressBookEntryClient,
  type AddressBookEntry,
} from '@/lib/address-book'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export const AddressBookPanel = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const tracked = useWalletStore(selectTrackedAddresses)

  const [entries, setEntries] = useState<AddressBookEntry[]>(() => getCachedAddressBook())
  const [address, setAddress] = useState<string>('')
  const [label, setLabel] = useState<string>('')
  const [group, setGroup] = useState<string>('Contacts')
  const [note, setNote] = useState<string>('')
  const [busy, setBusy] = useState<boolean>(false)
  const [qrTarget, setQrTarget] = useState<{ address: string; label?: string } | null>(null)

  useEffect(() => {
    const unsub = subscribeAddressBook(setEntries)
    void fetchAddressBookClient()
    return unsub
  }, [])

  const handleSyncFromWallets = async (): Promise<void> => {
    setBusy(true)
    try {
      const items = [
        ...wallets.map((w) => ({ address: w.address, label: w.label, group: w.batchTag || 'Wallets', note: `Chain: ${w.chain}` })),
        ...tracked.map((t) => ({ address: t.address, label: t.label, group: 'Watchlist', note: `Chain: ${t.chain}` })),
      ]
      await syncWalletsToAddressBookClient(items)
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = async (): Promise<void> => {
    if (!address.trim() || !label.trim()) return
    setBusy(true)
    try {
      await upsertAddressBookEntryClient({
        address: address.trim(),
        label: label.trim(),
        group: group.trim() || 'General',
        note: note.trim(),
        source: 'manual',
      })
      setAddress('')
      setLabel('')
      setNote('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-6">
      <QrCodeDialog
        address={qrTarget?.address ?? null}
        label={qrTarget?.label}
        onClose={() => setQrTarget(null)}
      />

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
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSyncFromWallets()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900 border border-sky-500/40 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Sync from Wallets ({wallets.length + tracked.length})</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-800">
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="0x… or chain address"
            className="sm:col-span-2 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200"
          />
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (e.g. Treasury Vault)"
            className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
          />
          <input
            type="text"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            placeholder="Group (e.g. DeFi, CEX)"
            className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
          />
          <button
            type="button"
            disabled={busy || !address.trim() || !label.trim()}
            onClick={() => void handleAdd()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Entry</span>
          </button>
        </div>
        {address.trim().length >= 10 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Lookalike check on typed address:</span>
            <LookalikeBadge address={address.trim()} />
          </div>
        )}

        <div className="divide-y divide-slate-800 text-xs">
          {entries.length === 0 ? (
            <p className="py-6 text-center text-slate-500 font-mono">Address Book is empty. Click &ldquo;Sync from Wallets&rdquo; or add an address above.</p>
          ) : (
            entries.map((e) => (
              <div key={e.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-100">{e.label}</span>
                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300 font-mono">{e.group}</span>
                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-sky-950/60 text-sky-300 font-mono">{e.source}</span>
                    <LookalikeBadge address={e.address} />
                  </div>
                  <div className="font-mono text-slate-400 break-all">{e.address}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrTarget({ address: e.address, label: e.label })}
                    className="p-1.5 text-slate-300 hover:text-sky-300 hover:bg-slate-800 rounded cursor-pointer"
                    title="Show QR Code"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteAddressBookEntryClient(e.id)}
                    className="p-1.5 text-rose-400 hover:bg-rose-950/50 rounded cursor-pointer"
                    title="Delete entry"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  )
}
