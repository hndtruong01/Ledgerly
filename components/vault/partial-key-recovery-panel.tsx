// components/vault/partial-key-recovery-panel.tsx — Synced Partial Key Recovery workbench with batched-affine workers and 4Hz Live Worker Activity Log
'use client'

import React from 'react'
import { Cpu, KeyRound, ShieldCheck } from 'lucide-react'
import { PartialKeyRecoveryActivityLog } from '@/components/vault/partial-key-recovery-activity-log'
import { PartialKeyRecoveryGrid } from '@/components/vault/partial-key-recovery-grid'
import { PartialKeyRecoveryMatchCard } from '@/components/vault/partial-key-recovery-match-card'
import { PartialKeyRecoveryProgress } from '@/components/vault/partial-key-recovery-progress'
import { PartialKeyRecoveryShards } from '@/components/vault/partial-key-recovery-shards'
import { PartialKeyRecoveryStats } from '@/components/vault/partial-key-recovery-stats'
import { usePartialKeyRecovery } from '@/components/vault/use-partial-key-recovery'

export interface PartialKeyRecoveryPanelProps {
  readonly defaultWorkerCount?: number
  readonly autoSaveMatches?: boolean
  readonly getLiveAutoSaveToggle?: () => boolean
}

export const PartialKeyRecoveryPanel = ({
  defaultWorkerCount = 4,
  autoSaveMatches = false,
  getLiveAutoSaveToggle = () => false,
}: PartialKeyRecoveryPanelProps): React.ReactElement => {
  const rec = usePartialKeyRecovery({
    syncedWorkerCount: defaultWorkerCount,
    autoSaveMatches,
    getLiveAutoSaveToggle,
  })
  const isRunningOrPaused = rec.status === 'running' || rec.status === 'paused'

  const handleJumpToMatches = (): void => {
    const el = typeof document !== 'undefined' ? document.getElementById('pkr-matches-section') : null
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="p-3.5 sm:p-5 rounded-lg border border-sky-500/30 bg-slate-950/80 space-y-4 text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-sky-400 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-100">Partial Key Recovery</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>In-memory keys · zero network search</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className={autoSaveMatches ? 'text-emerald-300' : 'text-amber-300'}>
            Auto-Save {autoSaveMatches ? 'ON' : 'OFF'}
          </span>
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

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-8 space-y-1">
          <label htmlFor="pkr-target-address" className="block text-xs text-slate-300">
            Optional Target EVM Address (stops all cores on match; blank scans your Vault addresses)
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
          <span className="flex items-center gap-1.5 text-xs text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <span>Vanity Core Sync</span>
          </span>
          <div className="min-h-[44px] px-3 py-2 rounded-md border border-slate-800 bg-slate-900/70 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-slate-200">{rec.workerCount} {rec.workerCount === 1 ? 'core' : 'cores'} · {rec.workerCount} {rec.workerCount === 1 ? 'shard' : 'shards'}</span>
            <span className="text-sky-300">
              {rec.resumedWorkers !== null ? `Resumed (${rec.resumedWorkers})` : 'Synced'}
            </span>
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

      <PartialKeyRecoveryActivityLog
        snapshot={rec.workerLog.snapshot}
        onTogglePauseLog={rec.workerLog.toggleLogPause}
        onClearLog={rec.workerLog.clearLog}
        onJumpToMatches={handleJumpToMatches}
      />

      {rec.matches.length > 0 && (
        <section id="pkr-matches-section" className="space-y-2 scroll-mt-4">
          <h3 className="text-xs font-semibold text-emerald-300">Recovered Matches ({rec.matches.length})</h3>
          {rec.matches.map((m) => (
            <PartialKeyRecoveryMatchCard
              key={m.id}
              match={m}
              onResolveSecret={rec.resolveSecret}
              onSaveMatch={rec.saveMatchManually}
            />
          ))}
        </section>
      )}

      <PartialKeyRecoveryShards shards={rec.shards} />
    </div>
  )
}
