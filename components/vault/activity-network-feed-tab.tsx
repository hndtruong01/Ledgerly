// components/vault/activity-network-feed-tab.tsx — Network feed tab showing latest 10 blocks, largest transfers in newest block, and 12s Live toggle with 5m auto-stop
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, ArrowRight, Blocks, Flame, Radio, RefreshCw } from 'lucide-react'
import { fetchNetworkFeedSnapshot, type NetworkFeedSnapshot } from '@/lib/activity-rpc'
import { getAllChains } from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, useWalletStore } from '@/store/wallets'

const POLL_INTERVAL_MS = 12_000
const AUTO_STOP_DURATION_SEC = 300

export const ActivityNetworkFeedTab = (): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const [chain, setChain] = useState<string>('ethereum')
  const [snapshot, setSnapshot] = useState<NetworkFeedSnapshot | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [isLive, setIsLive] = useState<boolean>(false)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(AUTO_STOP_DURATION_SEC)
  const [autoStoppedNotice, setAutoStoppedNotice] = useState<string | null>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const allChains = getAllChains(customChains)

  const loadFeed = useCallback(async (targetChain: string): Promise<void> => {
    setIsLoading(true); setError(null)
    try {
      const data = await fetchNetworkFeedSnapshot({ chain: targetChain, userRpcMap: rpcUrls })
      setSnapshot(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load network feed')
    } finally { setIsLoading(false) }
  }, [rpcUrls])

  useEffect(() => {
    void loadFeed(chain)
  }, [chain, loadFeed])

  useEffect(() => {
    if (!isLive) {
      if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null }
      if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null }
      return
    }
    const startedMs = Date.now()
    setSecondsRemaining(AUTO_STOP_DURATION_SEC)
    setAutoStoppedNotice(null)

    pollTimerRef.current = setInterval(() => {
      void loadFeed(chain)
    }, POLL_INTERVAL_MS)

    countdownTimerRef.current = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - startedMs) / 1000)
      const left = AUTO_STOP_DURATION_SEC - elapsedSec
      if (left <= 0) {
        setIsLive(false)
        setSecondsRemaining(0)
        setAutoStoppedNotice('Live polling automatically stopped after 5 minutes.')
      } else {
        setSecondsRemaining(left)
      }
    }, 1000)

    return () => {
      if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null }
      if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null }
    }
  }, [isLive, chain, loadFeed])

  const formatCountdown = (sec: number): string => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg border border-slate-800 bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-3">
          <select value={chain} onChange={(e) => setChain(e.target.value)} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100">
            {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
          </select>
          <button
            type="button" disabled={isLoading} onClick={() => void loadFeed(chain)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Loading...' : 'Refresh Feed'}</span>
          </button>
          <button
            type="button" onClick={() => setIsLive((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border cursor-pointer ${
              isLive ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${isLive ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
            <span>{isLive ? `Live ON (12s · ${formatCountdown(secondsRemaining)})` : 'Live Poll (12s · 5m cap)'}</span>
          </button>
        </div>

        <div className="text-xs font-mono text-slate-400">
          {autoStoppedNotice ? (
            <span className="text-amber-300">{autoStoppedNotice}</span>
          ) : snapshot ? (
            <span>Endpoint: <strong className="text-slate-200">{snapshot.endpointUsed}</strong> · Head #{snapshot.newestBlockNumber}</span>
          ) : null}
        </div>
      </div>

      {error && <div className="p-3 rounded-md border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300 font-mono">{error}</div>}

      {snapshot && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/70">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <Blocks className="w-4 h-4 text-sky-400" />
                <span>Latest 10 Blocks ({snapshot.chain.toUpperCase()})</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">Updated {new Date(snapshot.fetchedAt).toLocaleTimeString()}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-slate-950">
                    <th className="py-2 px-3">Block</th><th className="py-2 px-3">Time</th><th className="py-2 px-3">Txs</th><th className="py-2 px-3">Gas Used</th><th className="py-2 px-3 text-right">Base Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {snapshot.blocks.map((b) => (
                    <tr key={b.number} className="hover:bg-slate-900/60">
                      <td className="py-2 px-3 text-sky-400 font-semibold">#{b.number}</td>
                      <td className="py-2 px-3 text-slate-400">{new Date(b.timestampSec * 1000).toLocaleTimeString()}</td>
                      <td className="py-2 px-3 text-slate-200 tabular-nums">{b.txCount}</td>
                      <td className="py-2 px-3 text-slate-300 tabular-nums">{b.gasUsedM}</td>
                      <td className="py-2 px-3 text-right text-amber-300 tabular-nums">{b.baseFeeGwei}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/70">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <Flame className="w-4 h-4 text-emerald-400" />
                <span>Largest Transfers in Block #{snapshot.newestBlockNumber}</span>
              </div>
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-slate-950">
                    <th className="py-2 px-3">Hash</th><th className="py-2 px-3">From → To</th><th className="py-2 px-3 text-right">Value ({snapshot.symbol})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {snapshot.largestTransfers.map((tx) => (
                    <tr key={tx.hash} className="hover:bg-slate-900/60">
                      <td className="py-2 px-3 text-sky-400">{tx.hash.slice(0, 10)}…</td>
                      <td className="py-2 px-3 text-slate-300">
                        <span>{tx.from.slice(0, 6)}…{tx.from.slice(-4)}</span>
                        <ArrowRight className="inline w-3 h-3 mx-1 text-slate-500" />
                        <span>{tx.to.startsWith('0x') ? `${tx.to.slice(0, 6)}…${tx.to.slice(-4)}` : tx.to}</span>
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-300 tabular-nums">
                        {tx.valueFormatted} {tx.symbol}
                      </td>
                    </tr>
                  ))}
                  {snapshot.largestTransfers.length === 0 && (
                    <tr><td colSpan={3} className="py-6 text-center text-slate-500">No native transfers in this block.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
