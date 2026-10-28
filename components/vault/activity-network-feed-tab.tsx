// components/vault/activity-network-feed-tab.tsx — Activity network feed scanning last N blocks with type filter, batch resolution, and AI Explain modal
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { ActivityFeedControls, type AddressTypeFilter, type DirectionFilter } from '@/components/vault/activity-feed-controls'
import { ActivityTransferRow } from '@/components/vault/activity-transfer-row'
import { AiExplainModal, type AiExplainTarget } from '@/components/vault/ai-explain-modal'
import { fetchBatchAddressTypes, getCachedAddressType } from '@/lib/address-type-cache'
import {
  fetchNetworkFeedSnapshot,
  validateActivityBlockDepth,
  type ActivityBlockDepth,
  type NetworkFeedSnapshot,
} from '@/lib/activity-rpc'
import { getEvmRegistryChains } from '@/lib/chains/registry'
import { getKnownAddressLabel } from '@/lib/known-labels'
import {
  selectCustomChains,
  selectRpcUrls,
  selectTrackedAddresses,
  selectWallets,
  useWalletStore,
} from '@/store/wallets'

const POLL_INTERVAL_MS = 12_000
const AUTO_STOP_SEC = 300
const PAGE_SIZE = 25

export const ActivityNetworkFeedTab = ({
  onLookupAddress,
}: {
  onLookupAddress?: (addr: string, chain: string) => void
}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const userRpcMap = useWalletStore(selectRpcUrls)
  const toggleTracked = useWalletStore((s) => s.toggleTrackedAddress)

  const [chain, setChain] = useState<string>('ethereum')
  const [blockDepth, setBlockDepth] = useState<ActivityBlockDepth>(5)
  const [direction, setDirection] = useState<DirectionFilter>('all')
  const [typeFilter, setTypeFilter] = useState<AddressTypeFilter>('all')
  const [mineOnly, setMineOnly] = useState<boolean>(false)
  const [hideCalls, setHideCalls] = useState<boolean>(false)
  const [page, setPage] = useState<number>(1)
  const [snapshot, setSnapshot] = useState<NetworkFeedSnapshot | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
  const [isLive, setIsLive] = useState<boolean>(false)
  const [secRemaining, setSecRemaining] = useState<number>(AUTO_STOP_SEC)
  const [explainTarget, setExplainTarget] = useState<AiExplainTarget | null>(null)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const allChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const currentChain = useMemo(() => allChains.find((c) => c.id === chain) ?? allChains[0], [allChains, chain])
  const myMap = useMemo(
    () => new Map([...wallets, ...trackedAddresses].map((w) => [w.address.toLowerCase(), w.label])),
    [wallets, trackedAddresses]
  )

  const loadFeed = useCallback(async (): Promise<void> => {
    setIsLoading(true)
    try {
      const validatedDepth: ActivityBlockDepth = validateActivityBlockDepth(blockDepth)
      const snap = await fetchNetworkFeedSnapshot({
        chain,
        blockDepth: validatedDepth,
        userRpcMap,
      })
      setSnapshot(snap)
      setPage(1)
    } finally {
      setIsLoading(false)
    }
  }, [chain, blockDepth, userRpcMap])

  useEffect(() => {
    void loadFeed()
  }, [loadFeed])

  useEffect(() => {
    if (!isLive) {
      if (timerRef.current) clearInterval(timerRef.current)
      return
    }
    setSecRemaining(AUTO_STOP_SEC)
    timerRef.current = setInterval(() => {
      setSecRemaining((prev) => {
        if (prev <= 1) {
          setIsLive(false)
          return 0
        }
        return prev - 1
      })
      void loadFeed()
    }, POLL_INTERVAL_MS)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [isLive, loadFeed])

  const filteredTxs = useMemo(() => {
    if (!snapshot) return []
    return snapshot.transfers.filter((tx) => {
      if (hideCalls && tx.txType !== 'eth_transfer') return false
      const fromMine = myMap.has(tx.from.toLowerCase())
      const toMine = tx.to ? myMap.has(tx.to.toLowerCase()) : false
      if (mineOnly && !fromMine && !toMine) return false
      if (direction === 'in' && !toMine) return false
      if (direction === 'out' && !fromMine) return false
      if (typeFilter !== 'all') {
        const fromType = getCachedAddressType(chain, tx.from)
        const toType = tx.to ? getCachedAddressType(chain, tx.to) : null
        const fromKnown = getKnownAddressLabel(tx.from)
        const toKnown = tx.to ? getKnownAddressLabel(tx.to) : null
        if (typeFilter === 'eoa' && fromType !== 'eoa' && toType !== 'eoa') return false
        if (typeFilter === 'contract' && fromType !== 'contract' && toType !== 'contract') return false
        if (typeFilter === 'labeled' && !fromKnown && !toKnown) return false
      }
      return true
    })
  }, [snapshot, hideCalls, myMap, mineOnly, direction, typeFilter, chain])

  const totalPages = Math.max(1, Math.ceil(filteredTxs.length / PAGE_SIZE))
  const pageTxs = useMemo(() => filteredTxs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filteredTxs, page])

  const handleCheckVisibleTypes = async (): Promise<void> => {
    setIsCheckingTypes(true)
    try {
      const addrs = pageTxs.flatMap((t) => [t.from, ...(t.to ? [t.to] : [])])
      await fetchBatchAddressTypes(chain, addrs, 25)
      setSnapshot((s) => (s ? { ...s } : s))
    } finally {
      setIsCheckingTypes(false)
    }
  }

  return (
    <div className="space-y-4">
      <ActivityFeedControls
        chains={allChains}
        selectedChain={chain}
        onSelectChain={setChain}
        currentChainEntry={currentChain}
        blockDepth={blockDepth}
        onSelectBlockDepth={(nextDepth) => setBlockDepth(validateActivityBlockDepth(nextDepth))}
        directionFilter={direction}
        onSelectDirection={setDirection}
        typeFilter={typeFilter}
        onSelectTypeFilter={setTypeFilter}
        mineOnly={mineOnly}
        onToggleMineOnly={setMineOnly}
        hideContractCalls={hideCalls}
        onToggleHideContractCalls={setHideCalls}
        isLive={isLive}
        onToggleLive={() => setIsLive((v) => !v)}
        secondsRemaining={secRemaining}
        onCheckVisibleTypes={() => void handleCheckVisibleTypes()}
        isCheckingTypes={isCheckingTypes}
      />

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/40">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-900/80">
              <th className="py-2.5 px-2">Age</th>
              <th className="py-2.5 px-2">Tx Hash</th>
              <th className="py-2.5 px-2">Dir</th>
              <th className="py-2.5 px-2">From</th>
              <th className="py-2.5 px-2">To</th>
              <th className="py-2.5 px-2 text-right">Value</th>
              <th className="py-2.5 px-2">Type</th>
              <th className="py-2.5 px-2 text-right">Gwei</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {isLoading && !snapshot ? (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-400" />Scanning blocks...</td></tr>
            ) : pageTxs.length === 0 ? (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">No transfers match current filters.</td></tr>
            ) : (
              pageTxs.map((tx) => (
                <ActivityTransferRow
                  key={`${tx.hash}-${tx.from}-${tx.to}`}
                  tx={tx}
                  chain={chain}
                  direction={myMap.has(tx.from.toLowerCase()) ? (tx.to && myMap.has(tx.to.toLowerCase()) ? 'SELF' : 'OUT') : (tx.to && myMap.has(tx.to.toLowerCase()) ? 'IN' : 'EXTERNAL')}
                  fromMineLabel={myMap.get(tx.from.toLowerCase()) ?? null}
                  toMineLabel={tx.to ? myMap.get(tx.to.toLowerCase()) ?? null : null}
                  isFromTracked={trackedAddresses.some((t) => t.address.toLowerCase() === tx.from.toLowerCase())}
                  isToTracked={Boolean(tx.to && trackedAddresses.some((t) => t.address.toLowerCase() === tx.to!.toLowerCase()))}
                  shortAddressesOnNarrow={true}
                  onCopyText={(txt) => void navigator.clipboard.writeText(txt)}
                  onAddToWatchlist={(addr) => toggleTracked({ address: addr, chain, label: `Feed ${addr.slice(0, 6)}`, derivationPath: 'watch:Feed' })}
                  onLookupAddress={(addr) => onLookupAddress?.(addr, chain)}
                  onExplain={setExplainTarget}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span>Page {page} of {totalPages} ({filteredTxs.length} transfers)</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="p-1 rounded bg-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-1 rounded bg-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      <AiExplainModal target={explainTarget} onClose={() => setExplainTarget(null)} />
    </div>
  )
}
