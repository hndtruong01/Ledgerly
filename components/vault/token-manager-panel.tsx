// components/vault/token-manager-panel.tsx — Manage and RPC-validate ERC-20 tokens per chain
'use client'

import { useState } from 'react'
import { Coins, Plus, Trash2 } from 'lucide-react'
import {
  fetchErc20TokenMetadata,
  getAllChains,
  isPublicEvmAddress,
  resolveChainConfig,
} from '@/lib/rpc'
import {
  selectCustomChains,
  selectRpcUrls,
  selectTokens,
  useWalletStore,
} from '@/store/wallets'
import type {
  ChainConfig,
  ChainRpcMap,
  Erc20TokenConfig,
} from '@/types/wallet'

export const TokenManagerPanel = (): React.ReactElement => {
  const tokens: Erc20TokenConfig[] = useWalletStore(selectTokens)
  const customChains: ChainConfig[] = useWalletStore(selectCustomChains)
  const rpcUrls: ChainRpcMap = useWalletStore(selectRpcUrls)
  const addToken = useWalletStore((state) => state.addToken)
  const removeToken = useWalletStore((state) => state.removeToken)

  const allChains: ChainConfig[] = getAllChains(customChains)

  const [chain, setChain] = useState<string>('ethereum')
  const [contractAddress, setContractAddress] = useState<string>('')
  const [isValidating, setIsValidating] = useState<boolean>(false)
  const [statusMessage, setStatusMessage] = useState<{
    type: 'ok' | 'err'
    text: string
  } | null>(null)

  const handleAddToken = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault()
    setStatusMessage(null)

    const cleanAddr: string = contractAddress.trim()
    if (!isPublicEvmAddress(cleanAddr)) {
      setStatusMessage({
        type: 'err',
        text: 'Enter a valid 42-character 0x ERC-20 contract address.',
      })
      return
    }

    const chainMeta: ChainConfig = resolveChainConfig(chain, customChains)
    const rpcUrl: string = rpcUrls[chain] ?? chainMeta.defaultRpcUrl

    setIsValidating(true)
    try {
      const metadata = await fetchErc20TokenMetadata({
        contractAddress: cleanAddr,
        chain,
        rpcUrl,
      })
      addToken(metadata)
      setContractAddress('')
      setStatusMessage({
        type: 'ok',
        text: `Verified & added ${metadata.symbol} (${metadata.decimals} decimals) on ${chainMeta.name}.`,
      })
    } catch (err: unknown) {
      setStatusMessage({
        type: 'err',
        text:
          err instanceof Error
            ? `Validation failed: ${err.message}`
            : 'Could not read symbol/decimals from contract',
      })
    } finally {
      setIsValidating(false)
    }
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">
          ERC-20 Token Directory
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Register ERC-20 contracts per chain. Contract addresses are validated
          on-chain via symbol() and decimals() before saving.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          void handleAddToken(e)
        }}
        className="grid grid-cols-1 sm:grid-cols-4 gap-3"
      >
        <select
          value={chain}
          onChange={(e) => setChain(e.target.value)}
          className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100"
        >
          {allChains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.symbol})
            </option>
          ))}
        </select>

        <input
          type="text"
          value={contractAddress}
          onChange={(e) => setContractAddress(e.target.value)}
          placeholder="0x... ERC-20 Contract Address"
          className="sm:col-span-2 min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100"
        />

        <button
          type="submit"
          disabled={isValidating || !contractAddress.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isValidating ? 'Validating Contract...' : 'Add ERC-20'}</span>
        </button>
      </form>

      {statusMessage && (
        <p
          className={`text-xs font-mono ${
            statusMessage.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {statusMessage.text}
        </p>
      )}

      {tokens.length === 0 ? (
        <p className="text-xs text-slate-500">
          No ERC-20 tokens configured yet. Add a token contract above to include
          it in the Balances table.
        </p>
      ) : (
        <div className="divide-y divide-slate-800 border border-slate-800 rounded-md bg-slate-950">
          {tokens.map((tok) => {
            const chainMeta = resolveChainConfig(tok.chain, customChains)
            return (
              <div
                key={tok.id}
                className="p-3 flex items-center justify-between gap-4 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <Coins className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="font-semibold text-slate-100">
                    {tok.symbol}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-400">{chainMeta.name}</span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {tok.decimals} decimals
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono text-sky-400 tabular-nums truncate">
                    {tok.contractAddress}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => removeToken(tok.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
