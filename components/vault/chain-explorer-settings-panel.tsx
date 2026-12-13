// components/vault/chain-explorer-settings-panel.tsx — Per-chain explorer API settings (base URL, key env name, test before save) and capability chips
'use client'

import { useState } from 'react'
import { ActivityCapabilityBadges } from '@/components/vault/activity-capability-badges'
import { getAllRegistryChains } from '@/lib/chains/registry'
import { selectCustomChains, useWalletStore } from '@/store/wallets'
import { Check, CheckCircle2, ExternalLink, Globe, Loader2, Save, Wrench } from 'lucide-react'

interface ChainExplorerConfig {
  baseUrl: string
  keyEnvName: string
  tested: boolean
  lastTestedAt?: number
}

const DEFAULT_EXPLORER_CONFIGS: Record<string, ChainExplorerConfig> = {
  ethereum: { baseUrl: 'https://api.etherscan.io/v2/api', keyEnvName: 'ETHERSCAN_API_KEY', tested: true },
  bnb: { baseUrl: 'https://api.bscscan.com/api', keyEnvName: 'BSCSCAN_API_KEY', tested: false },
  polygon: { baseUrl: 'https://api.polygonscan.com/api', keyEnvName: 'POLYGONSCAN_API_KEY', tested: true },
  arbitrum: { baseUrl: 'https://api.arbiscan.io/api', keyEnvName: 'ARBISCAN_API_KEY', tested: true },
  base: { baseUrl: 'https://api.basescan.org/api', keyEnvName: 'BASESCAN_API_KEY', tested: false },
  optimism: { baseUrl: 'https://api-optimistic.etherscan.io/api', keyEnvName: 'OPTIMISMSCAN_API_KEY', tested: true },
  avalanche: { baseUrl: 'https://api.snowtrace.io/api', keyEnvName: 'SNOWTRACE_API_KEY', tested: true },
  bitcoin: { baseUrl: 'https://mempool.space/api', keyEnvName: 'MEMPOOL_API_KEY', tested: true },
  solana: { baseUrl: 'https://api.mainnet-beta.solana.com', keyEnvName: 'SOLANA_RPC_KEY', tested: true },
}

export const ChainExplorerSettingsPanel = (): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains)
  const allChains = getAllRegistryChains(customChains)

  const [configs, setConfigs] = useState<Record<string, ChainExplorerConfig>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('vault_explorer_settings')
        if (saved) return { ...DEFAULT_EXPLORER_CONFIGS, ...JSON.parse(saved) }
      } catch {}
    }
    return DEFAULT_EXPLORER_CONFIGS
  })

  const [testingChain, setTestingChain] = useState<string | null>(null)
  const [testStatus, setTestStatus] = useState<Record<string, { ok: boolean; message: string }>>({})
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false)

  const persistExplorerConfigs = (next: Record<string, ChainExplorerConfig>): void => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('vault_explorer_settings', JSON.stringify(next)) } catch {}
    }
  }

  const handleUpdate = (chainId: string, field: 'baseUrl' | 'keyEnvName', val: string): void => {
    setConfigs((prev) => {
      const next = {
        ...prev,
        [chainId]: {
          ...(prev[chainId] ?? { baseUrl: '', keyEnvName: '', tested: false }),
          [field]: val,
          tested: false,
        },
      }
      persistExplorerConfigs(next)
      return next
    })
  }

  const handleTest = async (chainId: string): Promise<void> => {
    setTestingChain(chainId)
    setTestStatus((prev) => ({ ...prev, [chainId]: { ok: false, message: 'Testing endpoint...' } }))
    try {
      const cfg = configs[chainId] ?? DEFAULT_EXPLORER_CONFIGS[chainId]
      const res = await fetch(`/api/explorer?action=coverage&chain=${chainId}&chainId=1`, { method: 'GET' })
      const data = await res.json()
      if (res.ok && data.ok) {
        setTestStatus((prev) => ({ ...prev, [chainId]: { ok: true, message: `Connected! Mode: ${data.coverageMode ?? 'OK'}` } }))
        setConfigs((prev) => {
          const next = { ...prev, [chainId]: { ...(prev[chainId] ?? cfg), tested: true, lastTestedAt: Date.now() } }
          persistExplorerConfigs(next)
          return next
        })
      } else {
        setTestStatus((prev) => ({ ...prev, [chainId]: { ok: false, message: data.message || 'Probe returned error' } }))
      }
    } catch (e: unknown) {
      setTestStatus((prev) => ({ ...prev, [chainId]: { ok: false, message: e instanceof Error ? e.message : 'Network error' } }))
    } finally {
      setTestingChain(null)
    }
  }

  const handleSave = (): void => {
    persistExplorerConfigs(configs)
    setSavedSuccess(true)
    setTimeout(() => setSavedSuccess(false), 2500)
  }

  return (
    <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-400" />
            <span>Per-Chain Explorer API &amp; Capabilities</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure upstream explorer endpoints and server key environment variables for transaction history lookups.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 cursor-pointer"
        >
          {savedSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
          <span>{savedSuccess ? 'Saved!' : 'Save Settings'}</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400 text-[11px] font-semibold">
              <th className="py-2 px-2">Network</th>
              <th className="py-2 px-2">Capabilities</th>
              <th className="py-2 px-2">Native Spec</th>
              <th className="py-2 px-2">Explorer API Base URL</th>
              <th className="py-2 px-2">Key Env Name</th>
              <th className="py-2 px-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {allChains.map((c) => {
              const cfg = configs[c.id] ?? DEFAULT_EXPLORER_CONFIGS[c.id] ?? { baseUrl: '', keyEnvName: '', tested: false }
              const stat = testStatus[c.id]
              return (
                <tr key={c.id} className="hover:bg-slate-900/40 transition-colors">
                  <td className="py-2.5 px-2 font-medium text-slate-200">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                      <span>{c.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-2">
                    <ActivityCapabilityBadges capabilities={c.capabilities} />
                  </td>
                  <td className="py-2.5 px-2 font-mono text-[11px] text-slate-300">
                    {c.symbol} · {c.decimals} dec
                  </td>
                  <td className="py-2.5 px-2">
                    <input
                      type="text"
                      value={cfg.baseUrl}
                      onChange={(e) => handleUpdate(c.id, 'baseUrl', e.target.value)}
                      placeholder={c.explorerUrl}
                      className="bg-slate-950 border border-slate-800 text-slate-300 text-base sm:text-[11px] rounded px-2 py-1 font-mono w-48 focus:border-sky-500 focus:outline-none"
                    />
                  </td>
                  <td className="py-2.5 px-2">
                    <input
                      type="text"
                      value={cfg.keyEnvName}
                      onChange={(e) => handleUpdate(c.id, 'keyEnvName', e.target.value)}
                      placeholder="e.g. ETHERSCAN_API_KEY"
                      className="bg-slate-950 border border-slate-800 text-slate-300 text-base sm:text-[11px] rounded px-2 py-1 font-mono w-36 focus:border-sky-500 focus:outline-none"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      {stat && (
                        <span className={`text-[10px] ${stat.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {stat.message}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleTest(c.id)}
                        disabled={testingChain === c.id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50"
                      >
                        {testingChain === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wrench className="w-3 h-3 text-sky-400" />}
                        <span>Test</span>
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
