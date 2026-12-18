// components/vault/partial-key-recovery-shards.tsx — Shard distribution display for worker index ranges
'use client'

import React from 'react'
import type { KeyRecoveryShard } from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryShardsProps {
  shards: readonly KeyRecoveryShard[]
}

export const PartialKeyRecoveryShards = ({
  shards,
}: PartialKeyRecoveryShardsProps): React.ReactElement | null => {
  if (shards.length === 0) return null

  return (
    <div className="space-y-1 pt-1 font-mono text-[11px]">
      <span className="text-slate-400">
        Shards Distribution (non-overlapping index ranges)
      </span>
      <div className="max-h-32 overflow-y-auto rounded border border-slate-800 divide-y divide-slate-800/60">
        {shards.map((s) => (
          <div
            key={s.shardIndex}
            className="flex items-center justify-between px-2.5 py-1 bg-slate-950/60"
          >
            <span className="text-sky-300 font-semibold">Shard #{s.shardIndex + 1}</span>
            <span className="text-slate-400 tabular-nums">
              [{s.startIndex.toString()} … {s.endIndex.toString()})
            </span>
            <span className="text-slate-200 tabular-nums">
              {s.totalKeys.toString()} keys
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
