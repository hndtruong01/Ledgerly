// components/vault/wordlist-run-history-bar.tsx — Wordlist Run History table with 'View N wallets saved from this run' link to Wallets URL state
'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { ExternalLink, History, Trash2 } from 'lucide-react'
import type { WordlistBatchRunSummary } from '@/components/vault/batch-generator-section'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export const WordlistRunHistoryBar = ({
  runs,
  onClearRuns,
}: {
  runs: readonly WordlistBatchRunSummary[]
  onClearRuns: () => void
}): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)

  const savedCountByRunId = useMemo(() => {
    const map = new Map<string, Set<string>>()
    const record = (runId: string | undefined, addr: string): void => {
      if (!runId) return
      const set = map.get(runId) ?? new Set<string>()
      set.add(addr.toLowerCase())
      map.set(runId, set)
    }
    for (const w of wallets) {
      record(w.runId, w.address)
      record(w.batchId, w.address)
    }
    for (const t of trackedAddresses) {
      record(t.runId, t.address)
      record(t.batchId, t.address)
    }
    const counts = new Map<string, number>()
    for (const [k, s] of map.entries()) counts.set(k, s.size)
    return counts
  }, [wallets, trackedAddresses])

  if (runs.length === 0) return null

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <History className="w-3.5 h-3.5 text-sky-400" />
          <span>Wordlist Run History ({runs.length})</span>
        </div>
        <button
          type="button"
          onClick={onClearRuns}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-300 bg-slate-900 border border-slate-800 rounded hover:bg-rose-950/40 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          <span>Clear History</span>
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {runs.slice(0, 6).map((run) => {
          const savedCount = savedCountByRunId.get(run.id) ?? 0
          return (
            <div
              key={run.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-slate-800/80 bg-slate-900/60 text-xs font-mono tabular-nums"
            >
              <div className="min-w-0">
                <div className="text-slate-100 font-semibold truncate">
                  {run.labelPrefix} ({run.runMode} · {run.secretType})
                </div>
                <div className="text-[11px] text-slate-400">
                  {run.valid.toLocaleString()} valid / {run.generated.toLocaleString()} tries · {(run.elapsedMs / 1000).toFixed(1)}s
                </div>
              </div>
              <div className="text-right shrink-0 font-sans">
                {savedCount > 0 ? (
                  <Link
                    href={`/wallets?v=1&runId=${encodeURIComponent(run.id)}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300 underline underline-offset-2"
                  >
                    <span>View {savedCount} wallet{savedCount === 1 ? '' : 's'} saved from this run</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                ) : (
                  <span className="text-xs text-slate-500">0 wallets saved</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
