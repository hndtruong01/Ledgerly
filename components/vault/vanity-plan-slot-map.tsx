// components/vault/vanity-plan-slot-map.tsx — 40-slot hex map colored by prefix, suffix, both, contains, fixed, and free slots
'use client'

import React from 'react'
import type { AddressPlanPerAddressOdds, AddressPlanSlotAllocation, PlanSlotRole } from '@/lib/vanity-plan'

export interface VanityPlanSlotMapProps {
  allocation: AddressPlanSlotAllocation | undefined
  odds: AddressPlanPerAddressOdds | undefined
}

const ROLE_STYLES: Record<PlanSlotRole, string> = {
  prefix: 'border-sky-400/80 bg-sky-500/25 text-sky-100',
  suffix: 'border-violet-400/80 bg-violet-500/25 text-violet-100',
  both: 'border-cyan-400/80 bg-cyan-500/25 text-cyan-100',
  contains: 'border-amber-400/80 bg-amber-500/25 text-amber-100',
  fixed: 'border-emerald-400/80 bg-emerald-500/25 text-emerald-100',
  free: 'border-slate-800 bg-slate-900/80 text-slate-500',
}

const ROLE_LABELS: Record<PlanSlotRole, string> = {
  prefix: 'Prefix',
  suffix: 'Suffix',
  both: 'Both',
  contains: 'Contains',
  fixed: 'Fixed',
  free: 'Free',
}

const SLOT_ROLES: ReadonlyArray<PlanSlotRole> = ['prefix', 'suffix', 'both', 'contains', 'fixed', 'free']

export const VanityPlanSlotMap = ({ allocation, odds }: VanityPlanSlotMapProps): React.ReactElement | null => {
  if (!allocation) return null
  return (
    <div className="p-2 rounded border border-slate-800/80 bg-slate-950/80 space-y-1.5" data-testid="vanity-plan-slot-map">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <span className="text-slate-300">
          40-slot map · <span className="text-slate-400">{allocation.freeSlots.length} free</span>
          {odds && odds.expectedAttempts > 0 && (
            <span className="text-sky-300 ml-2">
              · Odds ~1 in {odds.expectedAttempts.toLocaleString()} ({odds.formattedTime})
            </span>
          )}
        </span>
        {(allocation.clampNote || allocation.skipNote) && (
          <span className={allocation.clampNote ? 'text-amber-300' : 'text-emerald-300/90'}>
            {allocation.clampNote ?? allocation.skipNote}
          </span>
        )}
      </div>

      <div className="grid grid-cols-10 sm:grid-cols-[repeat(20,minmax(0,1fr))] gap-1">
        {allocation.slots.map((cell) => (
          <div
            key={cell.slot}
            data-slot={cell.slot}
            data-slot-role={cell.role}
            title={`Slot ${cell.slot} ('${cell.char}'): ${ROLE_LABELS[cell.role]}`}
            className={`px-0.5 py-0.5 rounded border text-center font-mono leading-tight ${ROLE_STYLES[cell.role]}`}
          >
            <div className="text-[8px] opacity-70 tabular-nums">{cell.slot}</div>
            <div className="text-[11px] font-semibold">{cell.char}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400">
        {SLOT_ROLES.map((r) => (
          <span key={r} className="inline-flex items-center gap-1">
            <span className={`inline-block w-2.5 h-2.5 rounded-sm border ${ROLE_STYLES[r]}`} />
            <span>{ROLE_LABELS[r]}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
