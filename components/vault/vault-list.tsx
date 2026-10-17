// components/vault/vault-list.tsx — Saved wallet directory displaying public addresses and 15s secret reveal
'use client'

import { useState } from 'react'
import { Check, Copy, Trash2 } from 'lucide-react'
import { CHAIN_REGISTRY } from '@/lib/rpc'
import { selectWallets, useWalletStore } from '@/store/wallets'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
import type { Wallet, WalletSecretPayload } from '@/types/wallet'

export const VaultList = (): React.ReactElement => {
  const wallets: Wallet[] = useWalletStore(selectWallets)
  const removeWallet = useWalletStore((state) => state.removeWallet)
  const revealSecret = useWalletStore((state) => state.revealSecret)

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')

  const filteredWallets: Wallet[] = wallets.filter((wallet) => {
    const q: string = searchQuery.trim().toLowerCase()
    if (!q) {
      return true
    }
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

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Saved Wallets
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Public metadata persisted in localStorage ·{' '}
            <span className="font-mono tabular-nums">{wallets.length}</span>{' '}
            total records · Secrets isolated in volatile RAM
          </p>
        </div>

        <div className="w-full sm:w-64">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by label, chain, or 0x..."
            className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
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
            {wallets.length === 0
              ? 'Generate or import a BIP-39 mnemonic above to derive an EVM address and save it to your local directory.'
              : 'Try clearing the search query above.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-800">
          {filteredWallets.map((wallet) => {
            const chainMeta =
              CHAIN_REGISTRY[wallet.chain] ?? CHAIN_REGISTRY.ethereum
            const formattedDate: string = new Date(
              wallet.createdAt
            ).toLocaleString('en-US', {
              month: 'short',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })

            return (
              <div
                key={wallet.id}
                className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-slate-900/80 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-100">
                      {wallet.label}
                    </span>
                    <span className="text-xs text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-slate-400">
                      {chainMeta.name}
                    </span>
                    <span className="text-xs text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      {wallet.derivationPath}
                    </span>
                    <span className="text-xs text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {formattedDate}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs sm:text-sm text-sky-400 tabular-nums break-all">
                      {wallet.address}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopyAddress(wallet.id, wallet.address)
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-400 hover:text-slate-200 bg-slate-950 border border-slate-800 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Copy public EVM address"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-rose-950/50 hover:border-rose-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Delete wallet and purge in-memory secret"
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
