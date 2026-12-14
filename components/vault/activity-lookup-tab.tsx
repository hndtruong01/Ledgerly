// components/vault/activity-lookup-tab.tsx — Address Lookup tab supporting EVM + Bitcoin with balance, contract/EOA type, first/last tx time, and last 50 txs
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, Code2, Coins, Copy, Plus, Search, Wallet as WalletIcon } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import { type AddressLookupReport, inspectAddressOnChain } from '@/lib/activity-rpc'
import { getActivityCapableChains } from '@/lib/chains/registry'
import { ETHERSCAN_V2_FREE_TIER_CHAIN_IDS, type ExplorerTransactionItem } from '@/lib/explorer-proxy'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

type LookupSortCol = 'hash' | 'block' | 'time' | 'from' | 'amount'
const LOOKUP_SORT_COLS: readonly LookupSortCol[] = ['hash', 'block', 'time', 'from', 'amount']

interface ActivityLookupTabProps {
  initialAddress?: string
  initialChain?: string
  lookupNonce?: number
  sortParam?: string
  onSortParamChange?: (next: string) => void
}

export const ActivityLookupTab = ({
  initialAddress,
  initialChain,
  lookupNonce,
  sortParam,
  onSortParamChange,
}: ActivityLookupTabProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), tracked = useWalletStore(selectTrackedAddresses), customChains = useWalletStore(selectCustomChains)
  const rpcUrls = useWalletStore(selectRpcUrls), tokens = useWalletStore(selectTokens)
  const addWatchAddress = useWalletStore((s) => s.addWatchAddress)

  const [addressInput, setAddressInput] = useState<string>(initialAddress ?? '')
  const [chain, setChain] = useState<string>(initialChain ?? 'ethereum')
  const [isLoading, setIsLoading] = useState<boolean>(false), [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<AddressLookupReport | null>(null), [addedMsg, setAddedMsg] = useState<string | null>(null)
  const [activeSubTab, setActiveSubTab] = useState<'txlist' | 'tokentx'>('txlist')
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [copiedSelected, setCopiedSelected] = useState<boolean>(false)

  const allChains = useMemo(() => getActivityCapableChains(customChains).filter((c) => c.capabilities.lookup), [customChains])
  const alreadySaved = Boolean(
    report &&
      [...wallets, ...tracked].some(
        (w) => w.chain.toLowerCase() === report.chain.toLowerCase() && w.address.toLowerCase() === report.address.toLowerCase()
      )
  )

  const runLookup = useCallback(async (targetAddress: string, targetChain: string): Promise<void> => {
    const clean = targetAddress.trim()
    if (!clean) return
    setIsLoading(true); setError(null); setAddedMsg(null); setSelectedKeys(new Set())
    try {
      const res = await inspectAddressOnChain({ address: clean, chain: targetChain, userRpcMap: rpcUrls, tokens })
      setReport(res)
      if (res.transactions.length === 0 && res.tokenTransfers.length > 0) setActiveSubTab('tokentx')
      else setActiveSubTab('txlist')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Lookup failed')
    } finally { setIsLoading(false) }
  }, [rpcUrls, tokens])

  useEffect(() => {
    if (initialAddress) {
      setAddressInput(initialAddress)
      const nextChain = initialChain ?? 'ethereum'
      setChain(nextChain)
      void runLookup(initialAddress, nextChain)
    }
  }, [initialAddress, initialChain, lookupNonce, runLookup])

  const handleLookup = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!addressInput.trim() || isLoading) return
    await runLookup(addressInput, chain)
  }

  const handleAddToWallets = async (): Promise<void> => {
    if (!report || alreadySaved) return
    try {
      await addWatchAddress({
        label: `${report.isContract ? 'Contract' : 'Watch'} ${report.address.slice(0, 6)}`,
        chain: report.chain, address: report.address, batchTag: 'Lookup', track: true, isInternalBatch: false,
        balance: report.balanceSnapshot,
      })
      setAddedMsg('Added to Watchlist & synced to /api/addresses')
    } catch (err: unknown) {
      setAddedMsg(err instanceof Error ? err.message : 'Could not add to Wallets')
    }
  }

  const rawItems = useMemo(() => (report ? (activeSubTab === 'txlist' ? report.transactions : report.tokenTransfers) : []), [report, activeSubTab])
  const lookupColumns = useMemo<ReadonlyArray<SortableColumnDef<ExplorerTransactionItem, LookupSortCol>>>(() => [
    { key: 'hash', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.hash },
    { key: 'block', kind: 'number', defaultDirection: 'desc', getValue: (tx) => tx.blockNumber },
    { key: 'time', kind: 'number', defaultDirection: 'desc', getValue: (tx) => Number(tx.timeStamp) || 0 },
    { key: 'from', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.from },
    { key: 'amount', kind: 'number', defaultDirection: 'desc', getValue: (tx) => tx.formattedValue },
  ], [])
  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, LOOKUP_SORT_COLS, { column: 'time', direction: 'desc' }) : undefined, [sortParam])
  const { sortedRows: sortedItems, sort: activeSort, toggleSort } = useSortableTable({
    rows: rawItems,
    columns: lookupColumns,
    defaultSort: { column: 'time', direction: 'desc' },
    externalSort,
    onSortChange: (next) => onSortParamChange?.(serializeSortParam(next)),
  })

  const rowKey = (tx: ExplorerTransactionItem, idx: number): string => `${activeSubTab}-${tx.hash}-${idx}`
  const allSelected = sortedItems.length > 0 && sortedItems.every((tx, idx) => selectedKeys.has(rowKey(tx, idx)))
  const toggleSelectAll = (): void => setSelectedKeys(allSelected ? new Set() : new Set(sortedItems.map((tx, idx) => rowKey(tx, idx))))
  const toggleRow = (key: string): void => setSelectedKeys((prev) => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n })

  const handleCopySelected = async (): Promise<void> => {
    const hashes = sortedItems.filter((tx, idx) => selectedKeys.has(rowKey(tx, idx))).map((tx) => tx.hash)
    if (hashes.length === 0) return
    await navigator.clipboard.writeText(hashes.join('\n'))
    setCopiedSelected(true)
    setTimeout(() => setCopiedSelected(false), 1800)
  }

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => void handleLookup(e)} className="flex flex-wrap items-center gap-2.5 sm:gap-3 p-3.5 sm:p-4 rounded-lg border border-slate-800 bg-slate-900/60">
        <select value={chain} onChange={(e) => setChain(e.target.value)} className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100">
          {allChains.map((c) => {
            if (c.family === 'bitcoin') return <option key={c.id} value={c.id}>{c.name} ({c.symbol} · Esplora API)</option>
            const v2 = Boolean(c.chainId && ETHERSCAN_V2_FREE_TIER_CHAIN_IDS.has(c.chainId))
            return <option key={c.id} value={c.id}>{c.name} ({c.symbol} · #{c.chainId} · {v2 ? 'Etherscan V2' : 'RPC-only'})</option>
          })}
        </select>
        <input
          type="text" value={addressInput} onChange={(e) => setAddressInput(e.target.value)}
          placeholder={chain === 'bitcoin' ? 'Paste Bitcoin address (bc1q..., 1..., 3...)...' : 'Paste any 0x EVM address (wallet or contract)...'} spellCheck={false}
          className="w-full sm:flex-1 min-w-0 sm:min-w-[200px] min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
        />
        <PickFromWallets
          inline
          value={addressInput} evmOnly={chain !== 'bitcoin'} chainFilter={chain} disabled={isLoading}
          onSelect={(w) => {
            setAddressInput(w.address)
            const nextChain = allChains.some((c) => c.id === w.chain) ? w.chain : chain
            setChain(nextChain); void runLookup(w.address, nextChain)
          }}
        />
        <button type="submit" disabled={isLoading || !addressInput.trim()} className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
          <Search className="w-3.5 h-3.5" /><span>{isLoading ? 'Inspecting...' : 'Lookup Address'}</span>
        </button>
      </form>

      {addressInput.trim().length >= 12 && <div className="flex items-center gap-2 text-xs"><LookalikeBadge address={addressInput.trim()} /></div>}
      {error && <div className="p-3 rounded-md border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300 font-mono">{error}</div>}

      {report && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg border border-slate-800 bg-slate-950/80">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs sm:text-sm font-semibold text-sky-400 break-all"><Eip8117Address address={report.address} /></span>
                <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-slate-900 border border-slate-700 text-slate-300">{report.explorerSource}</span>
                {!alreadySaved && <LookalikeBadge address={report.address} />}
              </div>
              <p className="text-[11px] font-mono text-slate-400">Endpoint: {report.endpointUsed} {report.blockNumber ? `· Block #${report.blockNumber}` : ''} · {report.coverageNote}</p>
            </div>
            <div className="flex items-center gap-2">
              {addedMsg && <span className="text-xs text-emerald-400 font-mono">{addedMsg}</span>}
              <button type="button" disabled={alreadySaved} onClick={() => void handleAddToWallets()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md cursor-pointer">
                {alreadySaved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{alreadySaved ? 'In Wallets' : 'Add to Wallets'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>On-Chain Balance</span><Coins className="w-4 h-4 text-emerald-400" /></div>
              <div className="text-lg font-bold font-mono text-emerald-300 tabular-nums">{report.nativeFormatted} {report.symbol}</div>
              <div className="text-xs font-mono text-slate-300 tabular-nums">{report.chain === 'bitcoin' ? 'UTXO confirmed + mempool' : `USDT: ${report.usdtFormatted} · USDC: ${report.usdcFormatted}`}</div>
            </div>
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>{report.chain === 'bitcoin' ? 'Address Type' : 'Type (eth_getCode)'}</span>{report.isContract ? <Code2 className="w-4 h-4 text-violet-400" /> : <WalletIcon className="w-4 h-4 text-sky-400" />}</div>
              <div className="text-lg font-bold font-mono text-slate-100">{report.chain === 'bitcoin' ? 'Bitcoin Address' : report.isContract ? 'Smart Contract' : 'EOA Wallet'}</div>
              <div className="text-xs font-mono text-slate-400">{report.chain === 'bitcoin' ? `Total Txs: ${report.txNonce}` : `${report.isContract ? `Bytecode: ${report.bytecodeBytes} bytes` : 'No contract bytecode (0x)'} · Nonce: ${report.txNonce}`}</div>
            </div>
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400"><span>First &amp; Last Tx Time</span><Clock className="w-4 h-4 text-amber-400" /></div>
              <div className="text-xs font-mono text-slate-200">First: <span className="text-sky-300">{report.firstTxTime ? new Date(report.firstTxTime).toLocaleString() : 'None in window'}</span></div>
              <div className="text-xs font-mono text-slate-200">Last: <span className="text-emerald-300">{report.lastTxTime ? new Date(report.lastTxTime).toLocaleString() : 'None in window'}</span></div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900/70">
              <div className="inline-flex p-0.5 rounded bg-slate-950 border border-slate-800 text-xs">
                <button type="button" onClick={() => { setActiveSubTab('txlist'); setSelectedKeys(new Set()) }} className={`px-3 py-1 rounded font-medium cursor-pointer ${activeSubTab === 'txlist' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'}`}>Last 50 Transactions ({report.transactions.length})</button>
                <button type="button" onClick={() => { setActiveSubTab('tokentx'); setSelectedKeys(new Set()) }} className={`px-3 py-1 rounded font-medium cursor-pointer ${activeSubTab === 'tokentx' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'}`}>Last 50 Token Transfers ({report.tokenTransfers.length})</button>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {sortedItems.length > 0 && <button type="button" onClick={toggleSelectAll} className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">{allSelected ? 'Deselect all' : `Select all (${sortedItems.length})`}</button>}
                {selectedKeys.size > 0 && <button type="button" onClick={() => void handleCopySelected()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30 cursor-pointer"><Copy className="w-3 h-3" /><span>{copiedSelected ? 'Copied!' : `Copy selected (${selectedKeys.size})`}</span></button>}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-slate-950">
                    <th className="py-2.5 px-3 w-8"><input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label="Select all lookup rows" className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" /></th>
                    <SortableColumnHeader column="hash" label="Tx Hash" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                    <SortableColumnHeader column="block" label="Block" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                    <SortableColumnHeader column="time" label="Time" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                    <SortableColumnHeader column="from" label="From → To" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                    <SortableColumnHeader column="amount" label="Amount" align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {sortedItems.map((tx, idx) => {
                    const key = rowKey(tx, idx)
                    return (
                      <tr key={key} className={selectedKeys.has(key) ? 'bg-sky-950/25 hover:bg-sky-950/40' : 'hover:bg-slate-900/60'}>
                        <td className="py-2 px-3 w-8"><input type="checkbox" checked={selectedKeys.has(key)} onChange={() => toggleRow(key)} aria-label={`Select transaction ${tx.hash}`} className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" /></td>
                        <td className="py-2 px-3 text-sky-400">{tx.hash.slice(0, 10)}…{tx.hash.slice(-6)}</td>
                        <td className="py-2 px-3 text-slate-300">#{tx.blockNumber}</td>
                        <td className="py-2 px-3 text-slate-400">{Number(tx.timeStamp) > 0 ? new Date(Number(tx.timeStamp) * 1000).toLocaleTimeString() : '—'}</td>
                        <td className="py-2 px-3 text-slate-300"><Eip8117Address address={tx.from} short /><ArrowRight className="inline w-3 h-3 mx-1 text-slate-500" />{tx.to ? <Eip8117Address address={tx.to} short /> : <span>Contract</span>}</td>
                        <td className="py-2 px-3 text-right font-semibold text-emerald-300 tabular-nums">{tx.formattedValue} {tx.tokenSymbol ?? report.symbol}</td>
                      </tr>
                    )
                  })}
                  {sortedItems.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-slate-500">No {activeSubTab === 'txlist' ? 'transactions' : 'token transfers'} returned for this address window.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
