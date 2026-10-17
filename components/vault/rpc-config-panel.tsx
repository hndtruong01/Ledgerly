// components/vault/rpc-config-panel.tsx — Edit RPC URLs, add custom EVM chains, and test connectivity
'use client'

import { useState } from 'react'
import { Activity, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  getAllChains,
  isValidRpcUrl,
  testChainConnectivity,
} from '@/lib/rpc'
import {
  selectCustomChains,
  selectRpcUrls,
  useWalletStore,
} from '@/store/wallets'
import type {
  ChainConfig,
  ChainConnectivityResult,
  ChainRpcMap,
} from '@/types/wallet'

export const RpcConfigPanel = (): React.ReactElement => {
  const rpcUrls: ChainRpcMap = useWalletStore(selectRpcUrls)
  const customChains: ChainConfig[] = useWalletStore(selectCustomChains)
  const setRpcUrl = useWalletStore((state) => state.setRpcUrl)
  const resetRpcUrls = useWalletStore((state) => state.resetRpcUrls)
  const addCustomChain = useWalletStore((state) => state.addCustomChain)
  const removeCustomChain = useWalletStore((state) => state.removeCustomChain)

  const [testingChain, setTestingChain] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<
    Record<string, ChainConnectivityResult>
  >({})

  const [customName, setCustomName] = useState<string>('')
  const [customChainId, setCustomChainId] = useState<string>('')
  const [customSymbol, setCustomSymbol] = useState<string>('')
  const [customRpcUrl, setCustomRpcUrl] = useState<string>('')
  const [customError, setCustomError] = useState<string | null>(null)

  const allChains: ChainConfig[] = getAllChains(customChains)

  const handleTestChain = async (
    chainKey: string,
    rpcUrl: string
  ): Promise<void> => {
    setTestingChain(chainKey)
    try {
      const res = await testChainConnectivity(rpcUrl)
      setTestResults((prev) => ({ ...prev, [chainKey]: res }))
    } finally {
      setTestingChain(null)
    }
  }

  const handleAddCustomChain = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault()
    setCustomError(null)
    const parsedChainId: number = Number(customChainId)
    if (!customName.trim() || !Number.isInteger(parsedChainId) || parsedChainId <= 0) {
      setCustomError('Provide a valid chain name and positive numeric Chain ID.')
      return
    }
    if (!customSymbol.trim() || !isValidRpcUrl(customRpcUrl)) {
      setCustomError('Provide a valid native symbol and HTTP/HTTPS RPC URL.')
      return
    }
    const idSlug: string = customName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
    addCustomChain({
      id: idSlug,
      name: customName.trim(),
      chainId: parsedChainId,
      symbol: customSymbol.trim().toUpperCase(),
      defaultRpcUrl: customRpcUrl.trim(),
    })
    setCustomName('')
    setCustomChainId('')
    setCustomSymbol('')
    setCustomRpcUrl('')
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Chains & Public JSON-RPC Endpoints
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Default chains: Ethereum, BNB Chain, Polygon, Arbitrum, Base. Edit
            RPC URLs, test live connectivity, or register custom EVM networks.
          </p>
        </div>

        <button
          type="button"
          onClick={() => resetRpcUrls()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Default URLs</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {allChains.map((chainMeta) => {
          const currentUrl: string =
            rpcUrls[chainMeta.id] ?? chainMeta.defaultRpcUrl
          const valid: boolean = isValidRpcUrl(currentUrl)
          const testRes: ChainConnectivityResult | undefined =
            testResults[chainMeta.id]
          const isTesting: boolean = testingChain === chainMeta.id

          return (
            <div
              key={chainMeta.id}
              className="p-4 rounded-md bg-slate-950 border border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-200">
                    {chainMeta.name}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    Chain ID {chainMeta.chainId} ({chainMeta.symbol})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!valid || isTesting}
                    onClick={() =>
                      void handleTestChain(chainMeta.id, currentUrl)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <Activity className="w-3 h-3 text-sky-400" />
                    <span>{isTesting ? 'Testing...' : 'Test RPC'}</span>
                  </button>
                  {chainMeta.isCustom && (
                    <button
                      type="button"
                      onClick={() => removeCustomChain(chainMeta.id)}
                      className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                      title="Remove custom chain"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <input
                type="url"
                value={currentUrl}
                onChange={(e) => setRpcUrl(chainMeta.id, e.target.value)}
                placeholder={chainMeta.defaultRpcUrl}
                className={`w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border rounded text-slate-200 focus:outline-none ${
                  valid ? 'border-slate-800 focus:border-sky-500' : 'border-rose-500'
                }`}
              />

              {testRes && (
                <div className="text-xs font-mono tabular-nums">
                  {testRes.ok ? (
                    <span className="text-emerald-400">
                      Connected · ChainID {testRes.chainIdNumber} · Block #
                      {testRes.blockNumber} · {testRes.latencyMs}ms
                    </span>
                  ) : (
                    <span className="text-rose-400">
                      RPC Error: {testRes.error}
                    </span>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <form
        onSubmit={handleAddCustomChain}
        className="pt-4 border-t border-slate-800 space-y-3"
      >
        <h3 className="text-sm font-semibold text-slate-200">
          Add Custom EVM Chain
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Chain Name (e.g. Avalanche)"
            className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100"
          />
          <input
            type="number"
            value={customChainId}
            onChange={(e) => setCustomChainId(e.target.value)}
            placeholder="Chain ID (e.g. 43114)"
            className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100"
          />
          <input
            type="text"
            value={customSymbol}
            onChange={(e) => setCustomSymbol(e.target.value)}
            placeholder="Symbol (e.g. AVAX)"
            className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100"
          />
          <input
            type="url"
            value={customRpcUrl}
            onChange={(e) => setCustomRpcUrl(e.target.value)}
            placeholder="https://api.avax.network/ext/bc/C/rpc"
            className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Chain</span>
          </button>
        </div>
        {customError && <p className="text-xs text-rose-400">{customError}</p>}
      </form>
    </section>
  )
}
