// components/vault/partial-key-recovery-panel.tsx — Partial Key Recovery UI with live combinations, non-blocking ETA, and shard distribution
'use client'

import React, { useMemo, useState } from 'react'
import { Cpu, KeyRound, Layers, ShieldCheck } from 'lucide-react'
import { PartialKeyRecoveryShards } from '@/components/vault/partial-key-recovery-shards'
import { PartialKeyRecoveryStats } from '@/components/vault/partial-key-recovery-stats'
import {
  computeSpeedEstimate,
  createRecoveryShards,
  parseKeyTemplate,
  type KeyGranularity,
} from '@/lib/partial-key-recovery'

const SAMPLE_TEMPLATE =
  '1234567890abcdef1234567890abcdef________________1234567890abcdef'

export const PartialKeyRecoveryPanel = (): React.ReactElement => {
  const [template, setTemplate] = useState<string>(SAMPLE_TEMPLATE)
  const [granularity, setGranularity] = useState<KeyGranularity>('nibble')
  const [shardCount, setShardCount] = useState<number>(4)
  const [speedKeysPerSec, setSpeedKeysPerSec] = useState<number>(500_000)
  const [savedOffsetStr, setSavedOffsetStr] = useState<string>('0')

  const parsed = useMemo(
    () => parseKeyTemplate(template, granularity),
    [template, granularity],
  )

  const savedOffset = useMemo(() => {
    try {
      const clean = savedOffsetStr.trim()
      return clean ? BigInt(clean) : BigInt(0)
    } catch {
      return BigInt(0)
    }
  }, [savedOffsetStr])

  const shards = useMemo(() => {
    if (!parsed.isValid || parsed.totalCombinations === BigInt(0)) return []
    return createRecoveryShards(parsed.totalCombinations, shardCount)
  }, [parsed.isValid, parsed.totalCombinations, shardCount])

  const estimate = useMemo(() => {
    if (!parsed.isValid) return null
    return computeSpeedEstimate(
      parsed.totalCombinations,
      savedOffset,
      speedKeysPerSec,
    )
  }, [parsed.isValid, parsed.totalCombinations, savedOffset, speedKeysPerSec])

  return (
    <div className="p-3.5 rounded-lg border border-sky-500/30 bg-slate-950/80 space-y-3 font-mono text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-sky-400" />
          <h3 className="text-xs font-semibold text-slate-100 tracking-wide">
            Partial Key Recovery
          </h3>
          <span className="text-[10px] bg-sky-950/80 text-sky-300 border border-sky-800/80 px-2 py-0.5 rounded">
            Combinadic Mode
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>In-memory only · zero network</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-[11px] text-slate-400">
          64-Hex-Character Private Key Template (use _ or ? for blanks)
        </label>
        <textarea
          rows={2}
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          placeholder="e.g. 0123...____...cdef"
          className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-base font-mono text-slate-100 focus:outline-none focus:border-sky-500 break-all"
        />
        {parsed.error && (
          <p role="alert" className="text-xs text-rose-400">
            {parsed.error}
          </p>
        )}
      </div>

      <PartialKeyRecoveryStats
        granularity={granularity}
        onGranularityChange={setGranularity}
        parsed={parsed}
        estimate={estimate}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
        <label className="flex items-center justify-between gap-2 p-2 rounded bg-slate-900/70 border border-slate-800/80">
          <span className="text-slate-400 flex items-center gap-1">
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <span>Worker Shards</span>
          </span>
          <input
            type="number"
            min={1}
            max={64}
            value={shardCount}
            onChange={(e) =>
              setShardCount(Math.max(1, Math.min(64, Number(e.target.value) || 1)))
            }
            className="w-16 min-h-[44px] bg-slate-950 border border-slate-800 rounded px-2 text-base text-right text-slate-100"
          />
        </label>

        <label className="flex items-center justify-between gap-2 p-2 rounded bg-slate-900/70 border border-slate-800/80">
          <span className="text-slate-400 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span>Resume Offset</span>
          </span>
          <input
            type="text"
            value={savedOffsetStr}
            onChange={(e) => setSavedOffsetStr(e.target.value)}
            className="w-32 min-h-[44px] bg-slate-950 border border-slate-800 rounded px-2 text-base text-right font-mono text-slate-100"
          />
        </label>
      </div>

      <PartialKeyRecoveryShards shards={shards} />
    </div>
  )
}
