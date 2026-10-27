// components/vault/alerts-panel.tsx — Tracked wallet Alerts configuration (max 50), 15-min Cron trigger, and deduplicated Telegram alert history
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bell, ExternalLink, Play, Plus, Trash2 } from 'lucide-react'
import { buildUnifiedRows } from '@/components/vault/wallet-balance-types'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

interface AlertRuleRow {
  id: string
  walletId: string
  address: string
  chain: string
  label: string
  enabled: boolean
  mode: 'any_increase' | 'threshold'
  thresholdAmount: number
  lastBalanceFormatted: string | null
  lastCheckedAt: string | null
}

interface AlertHistoryRow {
  id: string
  address: string
  chain: string
  label: string
  previousBalance: string
  newBalance: string
  deltaFormatted: string
  symbol: string
  explorerUrl: string
  telegramSent: boolean
  triggeredAt: string
}

export const AlertsPanel = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const unifiedRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])
  const trackedCandidates = useMemo(() => unifiedRows.filter((r) => r.isTracked).slice(0, 50), [unifiedRows])

  const [rules, setRules] = useState<AlertRuleRow[]>([])
  const [history, setHistory] = useState<AlertHistoryRow[]>([])
  const [selectedRowKey, setSelectedRowKey] = useState<string>('')
  const [mode, setMode] = useState<'any_increase' | 'threshold'>('any_increase')
  const [threshold, setThreshold] = useState<string>('0.1')
  const [busy, setBusy] = useState<boolean>(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const loadAlerts = useCallback(async (): Promise<void> => {
    try {
      await fetch('/api/auth/session', { method: 'GET', credentials: 'include' }).catch(() => null)
      const res = await fetch('/api/alerts', { method: 'GET', credentials: 'include' })
      if (!res.ok) return
      const data = (await res.json()) as { rules?: AlertRuleRow[]; history?: AlertHistoryRow[] }
      if (Array.isArray(data.rules)) setRules(data.rules)
      if (Array.isArray(data.history)) setHistory(data.history)
    } catch {}
  }, [])

  useEffect(() => {
    void loadAlerts()
  }, [loadAlerts])

  const handleAddRule = async (): Promise<void> => {
    const candidate = trackedCandidates.find((c) => c.rowKey === selectedRowKey) ?? trackedCandidates[0]
    if (!candidate) return
    setBusy(true)
    setStatusMsg(null)
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'upsert_rule',
          walletId: candidate.walletId ?? candidate.trackedId ?? candidate.rowKey,
          address: candidate.address,
          chain: candidate.chain,
          label: candidate.label,
          enabled: true,
          mode,
          thresholdAmount: mode === 'threshold' ? Math.max(0, parseFloat(threshold) || 0) : 0,
        }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok) throw new Error(json.error || 'Failed to save rule')
      setStatusMsg(`Saved alert rule for ${candidate.label}`)
      await loadAlerts()
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Error saving alert rule')
    } finally {
      setBusy(false)
    }
  }

  const handleToggleRule = async (rule: AlertRuleRow): Promise<void> => {
    await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'upsert_rule',
        walletId: rule.walletId,
        address: rule.address,
        chain: rule.chain,
        label: rule.label,
        enabled: !rule.enabled,
        mode: rule.mode,
        thresholdAmount: rule.thresholdAmount,
        lastBalanceFormatted: rule.lastBalanceFormatted,
      }),
    })
    await loadAlerts()
  }

  const handleDeleteRule = async (id: string): Promise<void> => {
    await fetch(`/api/alerts?id=${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'include' })
    await loadAlerts()
  }

  const handleRunCronNow = async (): Promise<void> => {
    setBusy(true)
    setStatusMsg(null)
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'run_now' }),
      })
      const data = (await res.json()) as { checked?: number; triggered?: number; telegramSent?: number; error?: string }
      if (!res.ok) throw new Error(data.error || 'Cron check failed')
      setStatusMsg(`Checked ${data.checked ?? 0} alert rule(s) · Triggered: ${data.triggered ?? 0} · Telegram sent: ${data.telegramSent ?? 0}`)
      await loadAlerts()
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Cron check failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-400" />
              <span>Tracked Wallet Alerts (Max 50 · Vercel Cron 15m + Telegram Bot)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Checks enabled alert wallets through the hardened RPC queue (cap 50/run), compares against the last snapshot, and dispatches Telegram alerts with dedupe.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || rules.length === 0}
            onClick={() => void handleRunCronNow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run Alert Check Now</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800">
          <select
            value={selectedRowKey || trackedCandidates[0]?.rowKey || ''}
            onChange={(e) => setSelectedRowKey(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
          >
            {trackedCandidates.length === 0 ? (
              <option value="">No tracked wallets (star a wallet first)</option>
            ) : (
              trackedCandidates.map((c) => (
                <option key={c.rowKey} value={c.rowKey}>
                  {c.label} ({c.chain} · {c.address.slice(0, 8)}…)
                </option>
              ))
            )}
          </select>

          <select
            value={mode}
            onChange={(e) => setMode(e.target.value === 'threshold' ? 'threshold' : 'any_increase')}
            className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
          >
            <option value="any_increase">Notify on any balance increase</option>
            <option value="threshold">Incoming transfer above threshold</option>
          </select>

          <input
            type="number"
            step="any"
            min="0"
            disabled={mode !== 'threshold'}
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="Min native delta (e.g. 0.1)"
            className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200 disabled:opacity-40"
          />

          <button
            type="button"
            disabled={busy || trackedCandidates.length === 0 || rules.length >= 50}
            onClick={() => void handleAddRule()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 rounded-md disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Rule ({rules.length}/50)</span>
          </button>
        </div>

        {statusMsg && <div className="text-xs font-mono text-sky-300">{statusMsg}</div>}

        <div className="divide-y divide-slate-800 text-xs">
          {rules.map((r) => (
            <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-100">
                  {r.label} <span className="font-mono text-slate-400">({r.chain} · {r.address})</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  Rule: {r.mode === 'any_increase' ? 'Any balance increase' : `Delta >= ${r.thresholdAmount}`} · Last snapshot: {r.lastBalanceFormatted ?? 'None'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleRule(r)}
                  className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${
                    r.enabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {r.enabled ? 'Enabled' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteRule(r.id)}
                  className="p-1.5 text-rose-400 hover:bg-rose-950/50 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Deduplicated Alert History</h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500 font-mono">No balance increase alerts triggered yet.</p>
        ) : (
          <div className="divide-y divide-slate-800 text-xs font-mono">
            {history.map((h) => (
              <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-slate-100 font-semibold">{h.label}</span>{' '}
                  <span className="text-emerald-400">+{h.deltaFormatted} {h.symbol}</span>{' '}
                  <span className="text-slate-400">({h.previousBalance} → {h.newBalance})</span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-400">
                  <span>{h.telegramSent ? 'Telegram Sent' : 'Logged'}</span>
                  <span>{new Date(h.triggeredAt).toLocaleString()}</span>
                  <a href={h.explorerUrl} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline inline-flex items-center gap-1">
                    <span>Explorer</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
