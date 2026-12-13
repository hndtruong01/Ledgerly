// components/markets/market-watchlist-tab.tsx — Market Watchlist manager (max 30 pairs, custom notes, reorder controls, and live ticker stats)
'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, Plus, Star, Trash2 } from 'lucide-react'
import { formatCompactVolume, formatUsdPrice, type MarketCoinItem } from '@/lib/market-client'
import { MARKET_SYMBOL_ALLOWLIST } from '@/lib/markets-data'
import {
  loadMarketWatchlist,
  MAX_MARKET_WATCHLIST,
  saveMarketWatchlist,
  type MarketWatchlistItem,
} from '@/lib/markets-storage'

interface MarketWatchlistTabProps {
  coins: MarketCoinItem[]
}

export const MarketWatchlistTab = ({ coins }: MarketWatchlistTabProps): React.ReactElement => {
  const [items, setItems] = useState<MarketWatchlistItem[]>(() => loadMarketWatchlist())
  const [selectedSymbol, setSelectedSymbol] = useState<string>('AVAX')
  const [noteInput, setNoteInput] = useState<string>('')
  const [selectedRows, setSelectedRows] = useState<Set<string>>(() => new Set())

  const coinMap = useMemo(() => new Map(coins.map((c) => [c.symbol.toUpperCase(), c])), [coins])

  const allSelected = items.length > 0 && items.every((it) => selectedRows.has(it.symbol))
  const toggleSelectAll = (): void => {
    setSelectedRows(allSelected ? new Set() : new Set(items.map((it) => it.symbol)))
  }
  const toggleRow = (sym: string): void => {
    setSelectedRows((prev) => {
      const next = new Set(prev)
      if (next.has(sym)) next.delete(sym)
      else next.add(sym)
      return next
    })
  }
  const handleRemoveSelected = (): void => {
    const next = saveMarketWatchlist(items.filter((it) => !selectedRows.has(it.symbol)))
    setItems(next)
    setSelectedRows(new Set())
  }

  const handleAdd = (): void => {
    if (items.length >= MAX_MARKET_WATCHLIST) return
    const sym = selectedSymbol.trim().toUpperCase()
    if (items.some((it) => it.symbol === sym)) return

    const next = saveMarketWatchlist([
      ...items,
      {
        symbol: sym,
        note: noteInput.trim() || 'Tracked spot pair',
        order: items.length,
        addedAt: Date.now(),
      },
    ])
    setItems(next)
    setNoteInput('')
  }

  const handleRemove = (symbol: string): void => {
    const next = saveMarketWatchlist(items.filter((it) => it.symbol !== symbol))
    setItems(next)
    setSelectedRows((prev) => {
      const copy = new Set(prev)
      copy.delete(symbol)
      return copy
    })
  }

  const handleMove = (index: number, direction: -1 | 1): void => {
    const targetIdx = index + direction
    if (targetIdx < 0 || targetIdx >= items.length) return
    const copy = [...items]
    const [moved] = copy.splice(index, 1)
    copy.splice(targetIdx, 0, moved)
    setItems(saveMarketWatchlist(copy))
  }

  const handleNoteChange = (symbol: string, note: string): void => {
    const next = saveMarketWatchlist(items.map((it) => (it.symbol === symbol ? { ...it, note } : it)))
    setItems(next)
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400" />
              <span>Market Watchlist ({items.length}/{MAX_MARKET_WATCHLIST})</span>
            </h3>
            <p className="text-xs text-slate-400">
              Save up to 30 spot pairs with custom thesis notes and custom priority ordering.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {items.length > 0 && (
              <button type="button" onClick={toggleSelectAll} className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
                {allSelected ? 'Deselect all' : `Select all (${items.length})`}
              </button>
            )}
            {selectedRows.size > 0 && (
              <button type="button" onClick={handleRemoveSelected} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" /><span>Remove selected ({selectedRows.size})</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <select
            value={selectedSymbol}
            onChange={(e) => setSelectedSymbol(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-base sm:text-xs text-slate-200 font-mono"
          >
            {MARKET_SYMBOL_ALLOWLIST.map((sym) => (
              <option key={sym} value={sym}>{sym}/USDT</option>
            ))}
          </select>

          <input
            type="text" maxLength={140} value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Custom thesis or support/resistance note..."
            className="sm:col-span-2 bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-base sm:text-xs text-slate-200"
          />

          <button
            type="button" onClick={handleAdd}
            disabled={items.length >= MAX_MARKET_WATCHLIST || items.some((i) => i.symbol === selectedSymbol)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /><span>Add to Watchlist</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/80 font-sans">
              <th className="py-2.5 px-3 w-8">
                <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label="Select all watchlist items" className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
              </th>
              <th className="py-2.5 px-3 w-20">Order</th>
              <th className="py-2.5 px-3">Pair</th>
              <th className="py-2.5 px-3 text-right">Price</th>
              <th className="py-2.5 px-3 text-right">24h %</th>
              <th className="py-2.5 px-3 text-right">24h Volume</th>
              <th className="py-2.5 px-3">Note</th>
              <th className="py-2.5 px-3 text-right">Remove</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {items.map((item, idx) => {
              const coin = coinMap.get(item.symbol)
              const change = coin?.change24h ?? 0
              return (
                <tr key={item.symbol} className={selectedRows.has(item.symbol) ? 'bg-sky-950/25 hover:bg-sky-950/40' : 'hover:bg-slate-900/50'}>
                  <td className="py-2 px-3 w-8">
                    <input type="checkbox" checked={selectedRows.has(item.symbol)} onChange={() => toggleRow(item.symbol)} aria-label={`Select ${item.symbol}`} className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
                  </td>
                  <td className="py-2 px-3">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => handleMove(idx, -1)} disabled={idx === 0} className="p-1 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200 disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3 h-3" /></button>
                      <button type="button" onClick={() => handleMove(idx, 1)} disabled={idx === items.length - 1} className="p-1 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200 disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3 h-3" /></button>
                    </div>
                  </td>
                  <td className="py-2 px-3 font-bold">
                    <Link href={`/markets/${item.symbol}`} className="text-sky-400 hover:underline">{item.symbol}/USDT</Link>
                  </td>
                  <td className="py-2 px-3 text-right text-slate-100">{coin ? formatUsdPrice(coin.price) : '—'}</td>
                  <td className={`py-2 px-3 text-right font-semibold ${change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {coin ? `${change >= 0 ? '+' : ''}${change.toFixed(2)}%` : '—'}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-300">{coin ? formatCompactVolume(coin.quoteVolume) : '—'}</td>
                  <td className="py-2 px-3 font-sans">
                    <input
                      type="text" value={item.note}
                      onChange={(e) => handleNoteChange(item.symbol, e.target.value)}
                      className="w-full bg-slate-950/70 border border-slate-800 rounded px-2 py-1 text-base sm:text-xs text-slate-200"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button type="button" onClick={() => handleRemove(item.symbol)} className="p-1 text-rose-400 hover:text-rose-200 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
