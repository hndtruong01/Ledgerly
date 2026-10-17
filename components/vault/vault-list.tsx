// components/vault/vault-list.tsx — Saved wallet directory with write-through edit, delete, sync, and 15s reveal
'use client'

import { useState } from 'react'
import { Check, CloudOff, Copy, Edit3, RefreshCw, Trash2 } from 'lucide-react'
import { resolveChainConfig } from '@/lib/rpc'
import {
  selectCustomChains,
  selectWallets,
  useWalletStore,
} from '@/store/wallets'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
import type { ChainConfig, Wallet, WalletSecretPayload } from '@/types/wallet'

export const VaultList = (): React.ReactElement => {
  const wallets: Wallet[] = useWalletStore(selectWallets)
  const customChains: ChainConfig[] = useWalletStore(selectCustomChains)
  const syncStatus = useWalletStore((state) => state.syncStatus)
  const syncError = useWalletStore((state) => state.syncError)
  const syncWithMongo = useWalletStore((state) => state.syncWithMongo)
  const updateWalletLabel = useWalletStore((state) => state.updateWalletLabel)
  const removeWallet = useWalletStore((state) => state.removeWallet)
  const revealSecret = useWalletStore((state) => state.revealSecret)

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editLabelValue, setEditLabelValue] = useState<string>('')
  const [searchQuery, setSearchQuery] = useState<string>('')

  const filteredWallets: Wallet[] = wallets.filter((wallet) => {
    const q: string = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      wallet.label.toLowerCase().includes(q) ||
      wallet.address.toLowerCase().includes(q) ||
      wallet.chain.toLowerCase().includes(q)
    )
  })

  const handleCopyAddress = async (
    id: string,
    address: string
  ): Promise<void> => {
    try {
      await navigator.clipboard.writeText(address)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      setCopiedId(null)
    }
  }

  const handleSaveLabel = async (id: string): Promise<void> => {
    if (editLabelValue.trim()) {
      await updateWalletLabel(id, editLabelValue.trim())
    }
    setEditingId(null)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 border-b border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-slate-100">
              Saved Wallets
            </h2>
            {syncStatus === 'offline' ? (
              <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                <CloudOff className="w-3.5 h-3.5" />
                <span>Offline Cache ({syncError ?? 'Local fallback active'})</span>
              </span>
            ) : (
              <span className="text-xs text-emerald-400">
                {syncStatus === 'syncing'
                  ? 'Syncing with MongoDB...'
                  : 'MongoDB Synced'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Addresses synced with MongoDB ·{' '}
            <span className="font-mono tabular-nums">{wallets.length}</span>{' '}
            records · Ciphertext in localStorage · Plaintext strictly in RAM
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by label, chain, or 0x..."
            className="w-full sm:w-56 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
          />
          <button
            type="button"
            disabled={syncStatus === 'syncing'}
            onClick={() => void syncWithMongo()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                syncStatus === 'syncing' ? 'animate-spin' : ''
              }`}
            />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {filteredWallets.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm text-slate-300 font-medium">
            {wallets.length === 0
              ? 'No wallets saved yet'
              : 'No wallets match your filter'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Generate or import a BIP-39 mnemonic above to derive an EVM address
            and encrypt its secret locally.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-800">
          {filteredWallets.map((wallet) => {
            const chainMeta = resolveChainConfig(wallet.chain, customChains)

            return (
              <div
                key={wallet.id}
                className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-slate-900/80 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {editingId === wallet.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editLabelValue}
                          onChange={(e) => setEditLabelValue(e.target.value)}
                          className="px-2 py-0.5 text-xs bg-slate-950 border border-sky-500 rounded text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveLabel(wallet.id)}
                          className="px-2 py-0.5 text-xs bg-sky-400 text-slate-950 font-medium rounded cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-100">
                          {wallet.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(wallet.id)
                            setEditLabelValue(wallet.label)
                          }}
                          className="text-slate-500 hover:text-slate-300 cursor-pointer"
                          title="Edit wallet label (writes through to MongoDB)"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs text-slate-400">
                      {chainMeta.name}
                    </span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      {wallet.derivationPath}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs sm:text-sm text-sky-400 tabular-nums break-all">
                      {wallet.address}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyAddress(wallet.id, wallet.address)
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-400 hover:text-slate-200 bg-slate-950 border border-slate-800 rounded transition-colors cursor-pointer"
                    >
                      {copiedId === wallet.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2 shrink-0">
                  <EphemeralSecretReveal
                    onResolveSecret={() => {
                      const payload: WalletSecretPayload | null = revealSecret(
                        wallet.id
                      )
                      return payload?.seedPhrase ?? payload?.secret ?? null
                    }}
                    buttonLabel="Reveal (15s)"
                  />

                  <button
                    type="button"
                    onClick={() => removeWallet(wallet.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-rose-950/50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
