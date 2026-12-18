// components/vault/partial-key-recovery-panel.tsx — Partial Key Recovery workbench with 64-slot hex grid, progress controls, and 15s match reveal
'use client'

import React from 'react'
import { Cpu, KeyRound, ShieldCheck } from 'lucide-react'
import { PartialKeyRecoveryGrid } from '@/components/vault/partial-key-recovery-grid'
import { PartialKeyRecoveryMatchCard } from '@/components/vault/partial-key-recovery-match-card'
import { PartialKeyRecoveryProgress } from '@/components/vault/partial-key-recovery-progress'
import { PartialKeyRecoveryShards } from '@/components/vault/partial-key-recovery-shards'
import { PartialKeyRecoveryStats } from '@/components/vault/partial-key-recovery-stats'
import { usePartialKeyRecovery } from '@/components/vault/use-partial-key-recovery'

export interface PartialKeyRecoveryPanelProps {
  defaultWorkerCount?: number
}

export const PartialKeyRecoveryPanel = ({
  defaultWorkerCount = 4,
}: PartialKeyRecoveryPanelProps): React.ReactElement => {
  const rec = usePartialKeyRecovery(defaultWorkerCount)
  const isRunningOrPaused = rec.status === 'running' || rec.status === 'paused'

  return (
    <div className="p-3.5 sm:p-5 rounded-lg border border-sky-500/30 bg-slate-950/80 space-y-4 text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-sky-400 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-100">Partial Key Recovery</h2>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-mono">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>In-memory keys · zero network search</span>
        </div>
      </div>

      <PartialKeyRecoveryGrid
        template={rec.template}
        granularity={rec.granularity}
        disabled={isRunningOrPaused}
        error={rec.parsed.error}
        onChangeTemplate={rec.setTemplate}
      />

      <PartialKeyRecoveryStats
        granularity={rec.granularity}
        disabled={isRunningOrPaused}
        onGranularityChange={rec.setGranularity}
        parsed={rec.parsed}
        estimate={rec.estimate}
      />

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-8 space-y-1">
          <label htmlFor="pkr-target-address" className="block text-xs text-slate-300">
            Optional Target EVM Address (stops pool on match; blank scans against your saved Vault addresses without bulk-saving candidates)
          </label>
          <input
            id="pkr-target-address"
            type="text"
            disabled={isRunningOrPaused}
            value={rec.targetAddress}
            onChange={(e) => rec.setTargetAddress(e.target.value)}
            placeholder="0x... (optional)"
            className={`w-full min-h-[44px] bg-slate-950 border rounded-md px-3 py-2 text-base font-mono text-slate-100 focus:outline-none ${
              rec.isTargetInvalid ? 'border-rose-500' : 'border-slate-800 focus:border-sky-500'
            }`}
          />
          {rec.isTargetInvalid && (
            <p role="alert" className="text-xs font-mono text-rose-400">
              Enter a valid 40-hex 0x EVM address or leave blank.
            </p>
          )}
        </div>

        <div className="md:col-span-4 space-y-1">
          <label htmlFor="pkr-workers" className="flex items-center gap-1.5 text-xs text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <span>Worker Shards (1–16)</span>
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isRunningOrPaused || rec.workerCount <= 1}
              onClick={() => rec.setWorkerCount((c) => Math.max(1, c - 1))}
              className="min-h-[44px] min-w-[44px] rounded-md border border-slate-800 bg-slate-950 text-slate-200 font-mono text-base hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              −
            </button>
            <input
              id="pkr-workers"
              type="number"
              min={1}
              max={16}
              disabled={isRunningOrPaused}
              value={rec.workerCount}
              onChange={(e) => rec.setWorkerCount(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
              className="flex-1 min-h-[44px] bg-slate-950 border border-slate-800 rounded-md px-2 text-base text-center font-mono text-slate-100"
            />
            <button
              type="button"
              disabled={isRunningOrPaused || rec.workerCount >= 16}
              onClick={() => rec.setWorkerCount((c) => Math.min(16, c + 1))}
              className="min-h-[44px] min-w-[44px] rounded-md border border-slate-800 bg-slate-950 text-slate-200 font-mono text-base hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {rec.errorMsg && <p role="alert" className="text-xs font-mono text-rose-400">{rec.errorMsg}</p>}

      <PartialKeyRecoveryProgress
        status={rec.status}
        startDisabled={!rec.parsed.isValid || rec.isTargetInvalid}
        hasMatchingSavedOffset={Boolean(rec.matchingSaved)}
        savedTestedCount={rec.matchingSaved?.testedCount ?? 0}
        testedCount={rec.testedCount}
        totalCombinations={rec.parsed.totalCombinations}
        evaluatedOffsetCount={rec.evaluatedOffsetCount}
        ratePerSec={rec.ratePerSec}
        elapsedMs={rec.elapsedMs}
        etaSeconds={rec.estimate?.estimatedSeconds ?? 0}
        onStart={() => rec.launchPool(false)}
        onResumeSaved={() => rec.launchPool(true)}
        onPause={rec.handlePause}
        onResume={rec.handleResume}
        onCancel={rec.handleCancel}
        onClearSaved={rec.clearSaved}
      />

      {rec.matches.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-emerald-300">Recovered Matches ({rec.matches.length})</h3>
          {rec.matches.map((m) => (
            <PartialKeyRecoveryMatchCard key={m.id} match={m} onResolveSecret={rec.resolveSecret} />
          ))}
        </div>
      )}

      <PartialKeyRecoveryShards shards={rec.shards} />
    </div>
  )
}
