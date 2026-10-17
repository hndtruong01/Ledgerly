// components/vault/derive-workbench.tsx — Indexed HD address derivation (0..N) and tracked address toggling
'use client'

import { useMemo, useState } from 'react'
import { Bookmark, BookmarkCheck, Check, Copy, Plus } from 'lucide-react'
import {
  DEFAULT_PATH_TEMPLATE,
  deriveAddressBatch,
  isValidPathTemplate,
} from '@/lib/derive'
import {
  selectTrackedAddresses,
  selectWallets,
  useWalletStore,
} from '@/store/wallets'
import type {
  DerivedIndexedAddress,
  TrackedAddress,
  Wallet,
} from '@/types/wallet'

export const DeriveWorkbench = (): React.ReactElement => {
  const wallets: Wallet[] = useWalletStore(selectWallets)
  const trackedAddresses: TrackedAddress[] = useWalletStore(
    selectTrackedAddresses
  )
  const revealSecret = useWalletStore((state) => state.revealSecret)
  const toggleTrackedAddress = useWalletStore(
    (state) => state.toggleTrackedAddress
  )

  const [selectedWalletId, setSelectedWalletId] = useState<string>(
    wallets[0]?.id ?? ''
  )
  const [pathTemplate, setPathTemplate] = useState<string>(
    DEFAULT_PATH_TEMPLATE
  )
  const [count, setCount] = useState<number>(10)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  const activeWallet: Wallet | undefined =
    wallets.find((w) => w.id === selectedWalletId) ?? wallets[0]

  const derivationState = useMemo((): {
    rows: DerivedIndexedAddress[]
    error: string | null
  } => {
    if (!activeWallet) {
      return { rows: [], error: null }
    }
    const secretPayload = revealSecret(activeWallet.id)
    const mnemonic = secretPayload?.seedPhrase ?? secretPayload?.secret ?? ''
    if (!mnemonic) {
      return {
        rows: [],
        error: 'Unlock the vault to derive indexed child addresses in memory.',
      }
    }
    if (!isValidPathTemplate(pathTemplate)) {
      return {
        rows: [],
        error:
          "Invalid derivation path template. Use m/44'/60'/0'/0/{index} format.",
      }
    }
    try {
      const rows = deriveAddressBatch({
        mnemonic,
        pathTemplate,
        startIndex: 0,
        count,
      })
      return { rows, error: null }
    } catch (err: unknown) {
      return {
        rows: [],
        error: err instanceof Error ? err.message : 'Derivation failed',
      }
    }
  }, [activeWallet, pathTemplate, count, revealSecret])

  const handleCopy = async (index: number, address: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(address)
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 2000)
    } catch {
      setCopiedIndex(null)
    }
  }

  return (
    <div className="space-y-6">
      <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="derive-wallet-select"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Source Saved Wallet
            </label>
            <select
              id="derive-wallet-select"
              value={activeWallet?.id ?? ''}
              onChange={(e) => {
                setSelectedWalletId(e.target.value)
                setCount(10)
              }}
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {wallets.length === 0 ? (
                <option value="">No saved wallets available</option>
              ) : (
                wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label} ({w.chain}) — {w.address.slice(0, 8)}...
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="derive-path-template"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Editable Derivation Path Template
            </label>
            <input
              id="derive-path-template"
              type="text"
              value={pathTemplate}
              onChange={(e) => setPathTemplate(e.target.value)}
              placeholder="m/44'/60'/0'/0/{index}"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div className="text-xs text-slate-400">
              Showing indices <span className="font-mono tabular-nums">0</span>{' '}
              to <span className="font-mono tabular-nums">{count - 1}</span> ·
              Tracked:{' '}
              <span className="font-mono tabular-nums text-sky-400">
                {trackedAddresses.length}
              </span>
            </div>
          </div>
        </div>

        {derivationState.error && (
          <p className="text-xs text-rose-400 font-medium">
            {derivationState.error}
          </p>
        )}
      </section>

      <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Derived Child Addresses (Index & Public Address Only)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Mark addresses as tracked to monitor their native and ERC-20
              balances without storing any private keys.
            </p>
          </div>

          <button
            type="button"
            disabled={derivationState.rows.length === 0}
            onClick={() => setCount((prev) => prev + 10)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Load More (+10)</span>
          </button>
        </div>

        {derivationState.rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Select an unlocked saved wallet above to derive indexed child
            addresses.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-slate-950/60">
                  <th className="py-3 px-4 w-24">Index</th>
                  <th className="py-3 px-4">Public EVM Address</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-sm">
                {derivationState.rows.map((item) => {
                  const isTracked: boolean = trackedAddresses.some(
                    (t) =>
                      t.address.toLowerCase() === item.address.toLowerCase() &&
                      t.chain === (activeWallet?.chain ?? 'ethereum')
                  )

                  return (
                    <tr
                      key={item.index}
                      className="hover:bg-slate-900/80 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-300 tabular-nums">
                        #{item.index}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs sm:text-sm text-sky-400 tabular-nums">
                        {item.address}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(item.index, item.address)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            {copiedIndex === item.index ? (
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

                          <button
                            type="button"
                            onClick={() => {
                              if (!activeWallet) return
                              toggleTrackedAddress({
                                address: item.address,
                                chain: activeWallet.chain,
                                label: `${activeWallet.label} #${item.index}`,
                                derivationPath: item.path,
                                derivationIndex: item.index,
                                sourceWalletId: activeWallet.id,
                              })
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
                              isTracked
                                ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                                : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {isTracked ? (
                              <>
                                <BookmarkCheck className="w-3 h-3 text-emerald-400" />
                                <span>Tracked</span>
                              </>
                            ) : (
                              <>
                                <Bookmark className="w-3 h-3" />
                                <span>Track Address</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
