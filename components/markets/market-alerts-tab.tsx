// components/markets/market-alerts-tab.tsx — Market Alert Rules (max 50), manual rate-limited evaluation, and Alert History list
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Bell, CheckCircle2, Play, Plus, Trash2 } from 'lucide-react'
import { formatUsdPrice, type MarketCoinItem } from '@/lib/market-client'
import { MARKET_SYMBOL_ALLOWLIST } from '@/lib/markets-data'
import {
  evaluateMarketAlertsManually,
  loadMarketAlertHistory,
  loadMarketAlerts,
  MAX_MARKET_ALERTS,
  saveMarketAlerts,
  type MarketAlertCondition,
  type MarketAlertHistoryEntry,
  type MarketAlertRule,
} from '@/lib/markets-storage'

interface MarketAlertsTabProps {
  coins: MarketCoinItem[]
}

const CONDITION_LABELS: Record<MarketAlertCondition, string> = {
  price_above: 'Price Above ($)',
  price_below: 'Price Below ($)',
  pct_move: '24h % Move >=',
  rsi_cross_30: 'RSI Crosses <= 30 (Oversold)',
  rsi_cross_70: 'RSI Crosses >= 70 (Overbought)',
  volume_spike: '24h Volume Spike >= ($)',
}

export const MarketAlertsTab = ({ coins }: MarketAlertsTabProps): React.ReactElement => {
  const [rules, setRules] = useState<MarketAlertRule[]>(() => loadMarketAlerts())
  const [history, setHistory] = useState<MarketAlertHistoryEntry[]>(() => loadMarketAlertHistory())
  const [symbol, setSymbol] = useState<string>('BTC'), [condition, setCondition] = useState<MarketAlertCondition>('price_above')
  const [threshold, setThreshold] = useState<string>('70000'), [cooldownMin, setCooldownMin] = useState<string>('15')
  const [lastManualRunMs, setLastManualRunMs] = useState<number>(0), [statusBanner, setStatusBanner] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())

  const allSelected = rules.length > 0 && rules.every((r) => selectedIds.has(r.id))
  const toggleSelectAll = (): void => {
    setSelectedIds(allSelected ? new Set() : new Set(rules.map((r) => r.id)))
  }
  const toggleRow = (id: string): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const handleDeleteSelected = (): void => {
    setRules(saveMarketAlerts(rules.filter((r) => !selectedIds.has(r.id))))
    setSelectedIds(new Set())
  }

  const handleAddRule = (): void => {
    if (rules.length >= MAX_MARKET_ALERTS) return
    const numThreshold = Number(threshold)
    if (!Number.isFinite(numThreshold) && condition !== 'rsi_cross_30' && condition !== 'rsi_cross_70') return

    const newRule: MarketAlertRule = {
      id: `mrule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol, condition,
      threshold: condition === 'rsi_cross_30' ? 30 : condition === 'rsi_cross_70' ? 70 : numThreshold,
      cooldownMinutes: Math.max(1, parseInt(cooldownMin, 10) || 15),
      enabled: true, createdAt: Date.now(), lastTriggeredAt: null,
    }
    setRules(saveMarketAlerts([newRule, ...rules]))
    setStatusBanner(`Created alert rule for ${symbol}/USDT`)
  }

  const handleDeleteRule = (id: string): void => {
    setRules(saveMarketAlerts(rules.filter((r) => r.id !== id)))
    setSelectedIds((prev) => { const next = new Set(prev); next.delete(id); return next })
  }

  const handleRunManualCheck = async (): Promise<void> => {
    const now = Date.now()
    if (now - lastManualRunMs < 5000) {
      setStatusBanner('Rate limited: Please wait 5 seconds between manual alert checks.')
      return
    }
    setLastManualRunMs(now)
    const { updatedRules, newEvents } = evaluateMarketAlertsManually(coins, rules)
    setRules(updatedRules)
    setHistory(loadMarketAlertHistory())

    if (newEvents.length > 0) {
      setStatusBanner(`Manual check complete: ${newEvents.length} alert(s) triggered!`)
      try { await fetch('/api/cron/alerts?manual=1', { method: 'POST' }) } catch {}
    } else {
      setStatusBanner('Manual check complete: 0 rules triggered against current market snapshot.')
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" />
              <span>Market Alert Rules ({rules.length}/{MAX_MARKET_ALERTS}) — Manual Verification Mode</span>
            </h3>
            <p className="text-xs text-slate-400">
              Configure price, % move, RSI (30/70), and volume spike rules. Evaluated on-demand via manual check with deduplication and cooldowns.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {rules.length > 0 && (
              <button type="button" onClick={toggleSelectAll} className="px-2.5 py-1.5 rounded-md text-xs bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
                {allSelected ? 'Deselect all' : `Select all (${rules.length})`}
              </button>
            )}
            {selectedIds.size > 0 && (
              <button type="button" onClick={handleDeleteSelected} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" /><span>Delete selected ({selectedIds.size})</span>
              </button>
            )}
            <button type="button" onClick={() => void handleRunManualCheck()} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 cursor-pointer">
              <Play className="w-3.5 h-3.5" /><span>Run check now (Manual)</span>
            </button>
          </div>
        </div>

        {statusBanner && (
          <div className="flex items-center gap-2 text-xs text-sky-300 bg-sky-950/50 border border-sky-500/30 px-3 py-2 rounded-lg">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-sky-400" /><span>{statusBanner}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-base sm:text-xs text-slate-200 font-mono">
            {MARKET_SYMBOL_ALLOWLIST.map((s) => <option key={s} value={s}>{s}/USDT</option>)}
          </select>
          <select value={condition} onChange={(e) => setCondition(e.target.value as MarketAlertCondition)} className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-base sm:text-xs text-slate-200">
            {Object.entries(CONDITION_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <input
            type="number" step="any" disabled={condition === 'rsi_cross_30' || condition === 'rsi_cross_70'}
            value={condition === 'rsi_cross_30' ? '30' : condition === 'rsi_cross_70' ? '70' : threshold}
            onChange={(e) => setThreshold(e.target.value)} placeholder="Threshold..."
            className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-base sm:text-xs text-slate-200 font-mono disabled:opacity-50"
          />
          <input
            type="number" min="1" max="1440" value={cooldownMin}
            onChange={(e) => setCooldownMin(e.target.value)} placeholder="Cooldown (min)"
            className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-base sm:text-xs text-slate-200 font-mono"
          />
          <button type="button" onClick={handleAddRule} disabled={rules.length >= MAX_MARKET_ALERTS} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /><span>Add Alert</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-950/80 font-sans">
              <th className="py-2.5 px-3 w-8">
                <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label="Select all alert rules" className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
              </th>
              <th className="py-2.5 px-3">Pair</th>
              <th className="py-2.5 px-3">Condition</th>
              <th className="py-2.5 px-3 text-right">Threshold</th>
              <th className="py-2.5 px-3 text-right">Cooldown</th>
              <th className="py-2.5 px-3">Last Fired</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {rules.length === 0 ? (
              <tr><td colSpan={7} className="py-6 text-center text-slate-500 font-sans">No alert rules configured yet.</td></tr>
            ) : (
              rules.map((r) => (
                <tr key={r.id} className={selectedIds.has(r.id) ? 'bg-sky-950/25 hover:bg-sky-950/40' : 'hover:bg-slate-900/50'}>
                  <td className="py-2 px-3 w-8">
                    <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleRow(r.id)} aria-label={`Select alert rule for ${r.symbol}`} className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
                  </td>
                  <td className="py-2 px-3 font-bold"><Link href={`/markets/${r.symbol}`} className="text-sky-400 hover:underline">{r.symbol}/USDT</Link></td>
                  <td className="py-2 px-3 font-sans text-slate-200">{CONDITION_LABELS[r.condition]}</td>
                  <td className="py-2 px-3 text-right text-slate-100">{r.threshold}</td>
                  <td className="py-2 px-3 text-right text-slate-400">{r.cooldownMinutes}m</td>
                  <td className="py-2 px-3 text-slate-400">{r.lastTriggeredAt ? new Date(r.lastTriggeredAt).toLocaleTimeString() : 'Never'}</td>
                  <td className="py-2 px-3 text-right">
                    <button type="button" onClick={() => handleDeleteRule(r.id)} className="p-1 text-rose-400 hover:text-rose-200 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Alert Trigger History</h4>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No alerts have fired yet. Click &ldquo;Run check now (Manual)&rdquo; to evaluate active rules.</p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto font-mono text-xs">
            {history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800/80 px-3 py-2 rounded-lg">
                <div className="flex items-center gap-2">
                  <Link href={`/markets/${h.symbol}`} className="font-bold text-sky-400 hover:underline">{h.symbol}/USDT</Link>
                  <span className="text-slate-300 font-sans">{h.reasonFired}</span>
                </div>
                <span className="text-[11px] text-slate-400">{formatUsdPrice(h.priceAtTrigger)} · {new Date(h.firedAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
