// components/vault/rpc-config-panel.tsx — Per-chain user-configurable public RPC URL editor
'use client'

import { RotateCcw } from 'lucide-react'
import { isValidRpcUrl, SUPPORTED_CHAINS } from '@/lib/rpc'
import { selectRpcUrls, useWalletStore } from '@/store/wallets'
import type { ChainRpcMap } from '@/types/wallet'

export const RpcConfigPanel = (): React.ReactElement => {
  const rpcUrls: ChainRpcMap = useWalletStore(selectRpcUrls)
  const setRpcUrl = useWalletStore((state) => state.setRpcUrl)
  const resetRpcUrls = useWalletStore((state) => state.resetRpcUrls)

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Public JSON-RPC Endpoints
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure custom HTTP/HTTPS RPC URLs per chain. Only public 0x
            addresses are transmitted via eth_getBalance.
          </p>
        </div>

        <button
          type="button"
          onClick={() => resetRpcUrls()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
        {SUPPORTED_CHAINS.map((chainMeta) => {
          const currentUrl: string =
            rpcUrls[chainMeta.id] ?? chainMeta.defaultRpcUrl
          const valid: boolean = isValidRpcUrl(currentUrl)

          return (
            <div key={chainMeta.id} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor={`rpc-${chainMeta.id}`}
                  className="font-medium text-slate-300"
                >
                  {chainMeta.name} ({chainMeta.symbol})
                </label>
                <span
                  className={
                    valid ? 'text-emerald-400' : 'text-rose-400 font-medium'
                  }
                >
                  {valid ? 'Valid URL' : 'Invalid URL'}
                </span>
              </div>
              <input
                id={`rpc-${chainMeta.id}`}
                type="url"
                value={currentUrl}
                onChange={(e) => setRpcUrl(chainMeta.id, e.target.value)}
                placeholder={chainMeta.defaultRpcUrl}
                className={`w-full px-3 py-2 text-xs font-mono bg-slate-950 border rounded-md text-slate-200 focus:outline-none ${
                  valid
                    ? 'border-slate-800 focus:border-sky-500'
                    : 'border-rose-500/70 focus:border-rose-400'
                }`}
              />
            </div>
          )
        })}
      </div>
    </section>
  )
}
