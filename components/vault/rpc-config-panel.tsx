// components/vault/rpc-config-panel.tsx — Registry-backed RPC URL editor, Test RPC, Reset Defaults, and Add custom EVM chain verified by eth_chainId
'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, CheckCircle2, Globe, Loader2, Plus, RotateCcw, Trash2, Wifi } from 'lucide-react'
import { getEvmRegistryChains } from '@/lib/chains/registry'
import {
  DEFAULT_CHAIN_RPC_URLS,
  isValidRpcUrl,
  mergeRpcUrlsWithDefaults,
  testChainRpcConnectivity,
} from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, useWalletStore } from '@/store/wallets'
import type { ChainConnectivityResult } from '@/types/wallet'

export const RpcConfigPanel = (): React.ReactElement => {
  const rpcUrls = useWalletStore(selectRpcUrls)
  const customChains = useWalletStore(selectCustomChains)
  const setRpcUrl = useWalletStore((s) => s.setRpcUrl)
  const resetRpcUrls = useWalletStore((s) => s.resetRpcUrls)
  const addCustomChain = useWalletStore((s) => s.addCustomChain)
  const removeCustomChain = useWalletStore((s) => s.removeCustomChain)

  const allChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>({})
  const [savedChain, setSavedChain] = useState<string | null>(null)
  const [testingChain, setTestingChain] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<Record<string, ChainConnectivityResult>>({})
  const [errorByChain, setErrorByChain] = useState<Record<string, string | null>>({})

  const [newName, setNewName] = useState<string>('')
  const [newChainId, setNewChainId] = useState<string>('')
  const [newSymbol, setNewSymbol] = useState<string>('ETH')
  const [newRpc, setNewRpc] = useState<string>('')
  const [newExplorer, setNewExplorer] = useState<string>('https://etherscan.io')
  const [customLoading, setCustomLoading] = useState<boolean>(false)
  const [customError, setCustomError] = useState<string | null>(null)

  useEffect(() => {
    const initial: Record<string, string> = {}
    for (const c of allChains) {
      initial[c.id] = mergeRpcUrlsWithDefaults(c.id, rpcUrls[c.id], customChains).join('\n')
    }
    setDraftUrls(initial)
  }, [rpcUrls, allChains, customChains])

  const handleSave = (chainKey: string): void => {
    const raw = (draftUrls[chainKey] ?? '').trim()
    const lines = raw.split(/[\n,]+/).map((u) => u.trim()).filter(Boolean)
    if (lines.length === 0 || lines.some((u) => !isValidRpcUrl(u))) {
      setErrorByChain((prev) => ({ ...prev, [chainKey]: 'Every line must be a valid HTTP/HTTPS URL' }))
      return
    }
    setErrorByChain((prev) => ({ ...prev, [chainKey]: null }))
    setRpcUrl(chainKey, lines.join('\n'))
    setSavedChain(chainKey)
    setTimeout(() => setSavedChain((cur) => (cur === chainKey ? null : cur)), 1800)
  }

  const handleTest = async (chainKey: string, expectedChainId: number): Promise<void> => {
    const raw = (draftUrls[chainKey] ?? rpcUrls[chainKey] ?? '').trim()
    const firstUrl = raw.split(/[\n,]+/).map((u) => u.trim()).find(Boolean) ?? ''
    setTestingChain(chainKey)
    const res = await testChainRpcConnectivity({ rpcUrl: firstUrl, expectedChainId })
    setTestResults((prev) => ({ ...prev, [chainKey]: res }))
    setTestingChain(null)
  }

  const handleReset = (): void => {
    resetRpcUrls()
    setErrorByChain({})
    setTestResults({})
  }

  const handleAddChain = async (): Promise<void> => {
    const name = newName.trim()
    const chainId = parseInt(newChainId.trim(), 10)
    const symbol = newSymbol.trim().toUpperCase() || 'ETH'
    const defaultRpcUrl = newRpc.trim()
    const explorerUrl = newExplorer.trim() || 'https://etherscan.io'
    if (!name) { setCustomError('Chain name is required'); return }
    if (!Number.isInteger(chainId) || chainId <= 0) { setCustomError('Valid numeric Chain ID is required'); return }
    if (!isValidRpcUrl(defaultRpcUrl)) { setCustomError('Valid HTTP/HTTPS RPC URL is required'); return }
    if (!isValidRpcUrl(explorerUrl)) { setCustomError('Valid HTTP/HTTPS Explorer URL is required'); return }

    setCustomLoading(true)
    setCustomError(null)
    const verify = await testChainRpcConnectivity({ rpcUrl: defaultRpcUrl, expectedChainId: chainId })
    setCustomLoading(false)
    if (!verify.ok) {
      setCustomError(verify.error ?? `RPC eth_chainId verification failed for chainId ${chainId}`)
      return
    }
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    addCustomChain({ id, name, family: 'evm', chainId, symbol, decimals: 18, defaultRpcUrl, rpcUrls: [defaultRpcUrl], explorerUrl })
    setNewName(''); setNewChainId(''); setNewSymbol('ETH'); setNewRpc(''); setNewExplorer('https://etherscan.io')
  }

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-emerald-400" />
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Registry Chain RPC Endpoints &amp; Custom EVM Chains</h3>
            <p className="text-xs text-zinc-400">One HTTP/HTTPS URL per line. Failover and 429 cooldown apply across all endpoints in order.</p>
          </div>
        </div>
        <button type="button" onClick={handleReset} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-300 hover:bg-zinc-800 cursor-pointer">
          <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {allChains.map((c) => {
          const test = testResults[c.id]
          const err = errorByChain[c.id]
          const defaultsCount = (DEFAULT_CHAIN_RPC_URLS[c.id] ?? c.rpcUrls).length
          return (
            <div key={c.id} className="rounded-lg border border-zinc-800/60 bg-zinc-950/60 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                  <span className="text-xs font-medium text-zinc-200">{c.name}</span>
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                    ID {c.chainId} · {c.symbol} · {defaultsCount} RPCs
                  </span>
                </div>
                {c.isCustom ? (
                  <button type="button" onClick={() => removeCustomChain(c.id)} className="text-zinc-500 hover:text-red-400 cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <textarea
                rows={3}
                value={draftUrls[c.id] ?? ''}
                onChange={(e) => setDraftUrls((p) => ({ ...p, [c.id]: e.target.value }))}
                placeholder="One RPC URL per line"
                className="mb-2 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-base sm:text-xs text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px]">
                  {err ? <span className="text-red-400">{err}</span> : null}
                  {!err && test ? (
                    <span className={test.ok ? 'text-emerald-400' : 'text-red-400'}>
                      {test.ok ? `OK · chainId ${test.chainIdNumber} · Block #${test.blockNumber.toLocaleString()} (${test.latencyMs}ms)` : test.error}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" disabled={testingChain === c.id} onClick={() => void handleTest(c.id, c.chainId)} className="inline-flex h-7 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer">
                    {testingChain === c.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />} Test RPC
                  </button>
                  <button type="button" onClick={() => handleSave(c.id)} className="inline-flex h-7 items-center rounded border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-200 hover:border-emerald-500/40 cursor-pointer">
                    {savedChain === c.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-4 rounded-lg border border-zinc-800/70 bg-zinc-950/50 p-3.5">
        <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Add Custom EVM Chain (Verified by live eth_chainId)
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name (e.g. Linea)" className="min-h-[44px] sm:h-8 sm:min-h-0 rounded border border-zinc-800 bg-zinc-900 px-2.5 text-base sm:text-xs text-zinc-100" />
          <input value={newChainId} onChange={(e) => setNewChainId(e.target.value)} placeholder="Chain ID (e.g. 59144)" className="min-h-[44px] sm:h-8 sm:min-h-0 rounded border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-base sm:text-xs text-zinc-100" />
          <input value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} placeholder="Symbol (ETH)" className="min-h-[44px] sm:h-8 sm:min-h-0 rounded border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-base sm:text-xs text-zinc-100" />
          <input value={newRpc} onChange={(e) => setNewRpc(e.target.value)} placeholder="https://rpc..." className="min-h-[44px] sm:h-8 sm:min-h-0 rounded border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-base sm:text-xs text-zinc-100" />
          <input value={newExplorer} onChange={(e) => setNewExplorer(e.target.value)} placeholder="https://lineascan.build" className="min-h-[44px] sm:h-8 sm:min-h-0 rounded border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-base sm:text-xs text-zinc-100" />
          <button type="button" disabled={customLoading} onClick={() => void handleAddChain()} className="inline-flex h-8 items-center justify-center gap-1 rounded bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer">
            {customLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Verify &amp; Add
          </button>
        </div>
        {customError ? (
          <p className="mt-1.5 text-xs text-red-400">{customError}</p>
        ) : (
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-500">
            <CheckCircle2 className="h-3 w-3 text-emerald-500/80" /> Verifies live <code className="font-mono text-zinc-400">eth_chainId</code> &amp; <code className="font-mono text-zinc-400">eth_blockNumber</code> before saving.
          </p>
        )}
      </div>
    </div>
  )
}
