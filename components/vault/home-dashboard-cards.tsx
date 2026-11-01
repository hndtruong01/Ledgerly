// components/vault/home-dashboard-cards.tsx — Secondary cards for the Home dashboard (Recent Wordlist batches, Last 5 Vanity runs, RPC endpoint health, Security checklist)
'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { Activity, ExternalLink, History, Layers, Server, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { WordlistBatchRunSummary } from '@/components/vault/batch-generator-section'
import type { VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export interface RpcEndpointHealthItem {
  chain: string
  endpoint: string
  status: 'Healthy' | 'Cooling Down' | 'Configured (Idle)'
  lastBlock: number | null
  latencyMs: number | null
  checkedAt: string | null
}

export interface SecurityChecklistState {
  loginOn: boolean
  vaultOn: boolean
  backupExists: boolean
  rpcListCustomised: boolean
}

export interface WordlistBatchGroupItem {
  tag: string
  count: number
  latestCreatedAt: string
}

export const HomeDashboardBottomGrid = ({
  wordlistBatches,
  wordlistRuns,
  vanityRuns,
  rpcHealth,
  securityChecklist,
}: {
  wordlistBatches: WordlistBatchGroupItem[]
  wordlistRuns: WordlistBatchRunSummary[]
  vanityRuns: VanityRunHistoryEntry[]
  rpcHealth: RpcEndpointHealthItem[]
  securityChecklist: SecurityChecklistState
}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const savedCountByRunId = useMemo(() => {
    const map = new Map<string, Set<string>>()
    const add = (runId: string | undefined, addr: string): void => {
      if (!runId) return
      const s = map.get(runId) ?? new Set<string>()
      s.add(addr.toLowerCase())
      map.set(runId, s)
    }
    for (const w of wallets) { add(w.runId, w.address); add(w.batchId, w.address) }
    for (const t of trackedAddresses) { add(t.runId, t.address); add(t.batchId, t.address) }
    const out = new Map<string, number>()
    for (const [k, s] of map.entries()) out.set(k, s.size)
    return out
  }, [wallets, trackedAddresses])

  const checklistRows = [
    { key: 'login', label: 'Login on (APP_ACCESS_KEY session gate)', ok: securityChecklist.loginOn, href: '/settings' },
    { key: 'vault', label: 'Vault on (Master password PBKDF2 + AES-GCM)', ok: securityChecklist.vaultOn, href: '/settings' },
    { key: 'backup', label: 'Backup exists (Encrypted JSON exported)', ok: securityChecklist.backupExists, href: '/settings' },
    { key: 'rpc', label: 'RPC list customised (Custom endpoints or chains)', ok: securityChecklist.rpcListCustomised, href: '/settings' },
  ]
  const passedCount = checklistRows.filter((r) => r.ok).length

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Recent Wordlist Batches & Last 5 Vanity Runs */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">Recent Wordlist Batches &amp; Last 5 Vanity Runs</h2>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Link href="/wordlist" className="text-sky-400 hover:text-sky-300">Wordlist →</Link>
            <span className="text-slate-700">·</span>
            <Link href="/vanity" className="text-sky-400 hover:text-sky-300">Vanity →</Link>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Recent Wordlist Batches</h3>
          {wordlistRuns.length === 0 && wordlistBatches.length === 0 ? (
            <p className="text-xs text-slate-500 font-mono">No stored Wordlist batches yet.</p>
          ) : (
            <div className="space-y-1.5">
              {wordlistRuns.slice(0, 3).map((run) => {
                const savedCount = savedCountByRunId.get(run.id) ?? 0
                return (
                  <div key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded bg-slate-950 border border-slate-800/80 text-xs font-mono tabular-nums">
                    <span className="text-slate-200 truncate">{run.labelPrefix} ({run.runMode}) · {run.valid.toLocaleString()} valid</span>
                    {savedCount > 0 ? (
                      <Link href={`/wallets?v=1&runId=${encodeURIComponent(run.id)}`} className="inline-flex items-center gap-1 font-sans text-sky-400 hover:text-sky-300 underline underline-offset-2 shrink-0">
                        <span>View {savedCount} wallet{savedCount === 1 ? '' : 's'} saved from this run</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </Link>
                    ) : (
                      <span className="font-sans text-slate-500 shrink-0">0 wallets saved</span>
                    )}
                  </div>
                )
              })}
              {wordlistBatches.slice(0, 4).map((b) => (
                <div key={b.tag} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-slate-950/70 border border-slate-800/60 text-xs font-mono tabular-nums">
                  <span className="text-slate-300 truncate">Saved Batch: <strong className="text-slate-100">{b.tag}</strong></span>
                  <span className="text-emerald-300 shrink-0">{b.count} wallet{b.count === 1 ? '' : 's'} · {new Date(b.latestCreatedAt).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-violet-400" />
            <span>Last 5 Vanity Runs</span>
          </h3>
          {vanityRuns.length === 0 ? (
            <p className="text-xs text-slate-500 font-mono">No stored Vanity runs yet.</p>
          ) : (
            <div className="space-y-1.5">
              {vanityRuns.slice(0, 5).map((vr) => {
                const savedCount = savedCountByRunId.get(vr.id) ?? 0
                return (
                  <div key={vr.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded bg-slate-950 border border-slate-800/80 text-xs font-mono tabular-nums">
                    <span className="text-violet-300 truncate max-w-[180px]" title={vr.patternSummary}>{vr.patternSummary || 'Pattern run'} ({vr.matchCount})</span>
                    {savedCount > 0 ? (
                      <Link href={`/wallets?v=1&runId=${encodeURIComponent(vr.id)}`} className="inline-flex items-center gap-1 font-sans text-sky-400 hover:text-sky-300 underline underline-offset-2 shrink-0">
                        <span>View {savedCount} wallet{savedCount === 1 ? '' : 's'} saved from this run</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </Link>
                    ) : (
                      <span className="font-sans text-slate-500 shrink-0">0 wallets saved</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* RPC Endpoint Health & Security Checklist */}
      <div className="space-y-5">
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-slate-100">RPC Endpoint Health (From Last Checks)</h2>
            </div>
            <span className="text-[11px] font-mono text-slate-400">Zero network calls on load</span>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {rpcHealth.map((ep, idx) => (
              <div key={`${ep.chain}-${ep.endpoint}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-slate-950 border border-slate-800/80 text-xs font-mono tabular-nums">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${ep.status === 'Healthy' ? 'bg-emerald-400' : ep.status === 'Cooling Down' ? 'bg-amber-400' : 'bg-slate-500'}`} />
                  <span className="text-slate-300 uppercase text-[10px] font-semibold shrink-0">{ep.chain}</span>
                  <span className="text-slate-400 truncate" title={ep.endpoint}>{ep.endpoint}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[11px]">
                  {ep.lastBlock ? <span className="text-sky-300">#{ep.lastBlock}</span> : null}
                  {ep.latencyMs ? <span className="text-emerald-300">{ep.latencyMs}ms</span> : null}
                  <span className={ep.status === 'Healthy' ? 'text-emerald-400' : ep.status === 'Cooling Down' ? 'text-amber-300' : 'text-slate-500'}>
                    {ep.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-100">Security Checklist</h2>
            </div>
            <span className="px-2 py-0.5 text-xs font-mono font-semibold rounded bg-slate-950 border border-slate-800 text-sky-300 tabular-nums">
              {passedCount} / {checklistRows.length} Active
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {checklistRows.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-md border text-xs transition-colors ${
                  item.ok
                    ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200 hover:bg-emerald-950/35'
                    : 'border-amber-500/40 bg-amber-950/20 text-amber-200 hover:bg-amber-950/35'
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {item.ok ? <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" /> : <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />}
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="font-mono text-[10px] uppercase font-bold shrink-0">
                  {item.ok ? 'ON' : 'ACTION'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
