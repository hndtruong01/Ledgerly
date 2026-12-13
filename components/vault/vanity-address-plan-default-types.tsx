// components/vault/vanity-address-plan-default-types.tsx — User-controlled default pattern types applied when picking/pasting addresses into Address Plan
'use client'

import React from 'react'
import { CheckCheck, SlidersHorizontal } from 'lucide-react'
import {
  ALL_VANITY_PLAN_KINDS,
  PLAN_KIND_LABELS,
  togglePlanKind,
  type VanityPlanKind,
} from '@/lib/vanity-plan'

export interface VanityAddressPlanDefaultTypesProps {
  defaultKinds: readonly VanityPlanKind[]
  selectedAddressCount: number
  disabled?: boolean
  onChangeDefaultKinds: (next: VanityPlanKind[]) => void
  onApplyToAllSelected: () => void
}

export const VanityAddressPlanDefaultTypes = ({
  defaultKinds,
  selectedAddressCount,
  disabled = false,
  onChangeDefaultKinds,
  onApplyToAllSelected,
}: VanityAddressPlanDefaultTypesProps): React.ReactElement => {
  const allSelected = defaultKinds.length === ALL_VANITY_PLAN_KINDS.length
  const noneSelected = defaultKinds.length === 0

  return (
    <div className="px-3 py-2 rounded-md border border-slate-800/90 bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300 mr-1">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Types on pick:</span>
        </span>
        {ALL_VANITY_PLAN_KINDS.map((kind) => {
          const active = defaultKinds.includes(kind)
          return (
            <button
              key={kind}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChangeDefaultKinds(togglePlanKind(defaultKinds, kind))}
              className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer disabled:opacity-40 ${
                active
                  ? 'border-sky-400 bg-sky-950/70 text-sky-200 font-semibold'
                  : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {PLAN_KIND_LABELS[kind]}
            </button>
          )
        })}
        {noneSelected && (
          <span className="text-[11px] font-mono text-slate-500 ml-1">
            (none auto-selected)
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
        <button
          type="button"
          disabled={disabled || allSelected}
          onClick={() => onChangeDefaultKinds([...ALL_VANITY_PLAN_KINDS])}
          className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
        >
          All
        </button>
        <button
          type="button"
          disabled={disabled || noneSelected}
          onClick={() => onChangeDefaultKinds([])}
          className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
        >
          None
        </button>
        {selectedAddressCount > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={onApplyToAllSelected}
            title="Set these types on every currently picked address in the plan"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded border border-sky-500/40 bg-slate-900 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <CheckCheck className="w-3 h-3" />
            <span>Apply to all ({selectedAddressCount})</span>
          </button>
        )}
      </div>
    </div>
  )
}
