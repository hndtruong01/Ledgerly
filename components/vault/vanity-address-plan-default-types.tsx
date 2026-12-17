// components/vault/vanity-address-plan-default-types.tsx — Types on pick chips with inline params, overlap, live preview, Apply to all/selected, and default saving
'use client'

import React from 'react'
import { CheckCheck, CheckSquare, Save, SlidersHorizontal } from 'lucide-react'
import { VanityPlanTypeParamsBar } from '@/components/vault/vanity-plan-type-params-bar'
import {
  ALL_VANITY_PLAN_KINDS,
  createDefaultPlanTypeParams,
  formatPlanChipSummary,
  MAX_PLAN_PATTERNS,
  PLAN_KIND_LABELS,
  togglePlanKind,
  type VanityPlanKind,
  type VanityPlanTypeParams,
} from '@/lib/vanity-plan'

export interface VanityAddressPlanDefaultTypesProps {
  defaultKinds: readonly VanityPlanKind[]
  defaultParams?: VanityPlanTypeParams
  selectedAddressCount: number
  checkedRowCount?: number
  willCreateCount?: number
  skippedDuplicatesCount?: number
  defaultsSavedNotice?: boolean
  disabled?: boolean
  onChangeDefaultKinds: (next: VanityPlanKind[]) => void
  onChangeDefaultParams?: (next: VanityPlanTypeParams) => void
  onApplyToAllSelected: () => void
  onApplyToCheckedRows?: () => void
  onSaveAsDefaults?: () => void
}

export const VanityAddressPlanDefaultTypes = ({
  defaultKinds,
  defaultParams = createDefaultPlanTypeParams(),
  selectedAddressCount,
  checkedRowCount = 0,
  willCreateCount = 0,
  skippedDuplicatesCount = 0,
  defaultsSavedNotice = false,
  disabled = false,
  onChangeDefaultKinds,
  onChangeDefaultParams,
  onApplyToAllSelected,
  onApplyToCheckedRows,
  onSaveAsDefaults,
}: VanityAddressPlanDefaultTypesProps): React.ReactElement => {
  const allSelected = defaultKinds.length === ALL_VANITY_PLAN_KINDS.length
  const noneSelected = defaultKinds.length === 0
  const showParamBar = defaultKinds.some((k) => k !== 'traits')

  return (
    <div className="px-3 py-2.5 rounded-md border border-slate-800/90 bg-slate-900/60 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300 mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Types on pick:</span>
          </span>
          {ALL_VANITY_PLAN_KINDS.map((kind) => {
            const active = defaultKinds.includes(kind)
            const chipText = active ? formatPlanChipSummary(kind, defaultParams) : PLAN_KIND_LABELS[kind]
            return (
              <button
                key={kind} type="button" disabled={disabled} aria-pressed={active}
                data-type-chip={kind}
                onClick={() => onChangeDefaultKinds(togglePlanKind(defaultKinds, kind))}
                className={`min-h-[44px] px-2.5 py-1 rounded text-xs font-mono border transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  active
                    ? 'border-sky-400 bg-sky-950/70 text-sky-100 font-semibold'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {chipText}
              </button>
            )
          })}
          {noneSelected && (
            <span className="text-[11px] font-mono text-slate-500 ml-1">(none auto-selected)</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
          <button
            type="button" disabled={disabled || allSelected}
            onClick={() => onChangeDefaultKinds([...ALL_VANITY_PLAN_KINDS])}
            className="min-h-[44px] px-3 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
          >
            All
          </button>
          <button
            type="button" disabled={disabled || noneSelected}
            onClick={() => onChangeDefaultKinds([])}
            className="min-h-[44px] px-3 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700 disabled:opacity-40 cursor-pointer"
          >
            None
          </button>
          {selectedAddressCount > 0 && (
            <button
              type="button" disabled={disabled} onClick={onApplyToAllSelected}
              title="Apply current types and parameters to every address in the plan"
              className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1 rounded border border-sky-500/40 bg-slate-900 text-sky-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Apply to all ({selectedAddressCount})</span>
            </button>
          )}
          {selectedAddressCount > 0 && onApplyToCheckedRows && (
            <button
              type="button" disabled={disabled || checkedRowCount === 0} onClick={onApplyToCheckedRows}
              title="Apply current types and parameters to checked rows in the plan"
              className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1 rounded border border-emerald-500/40 bg-slate-900 text-emerald-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Apply to selected ({checkedRowCount})</span>
            </button>
          )}
          {onSaveAsDefaults && (
            <button
              type="button" disabled={disabled} onClick={onSaveAsDefaults}
              className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 text-sky-400" />
              <span>{defaultsSavedNotice ? 'Saved defaults' : 'Save defaults'}</span>
            </button>
          )}
        </div>
      </div>

      {showParamBar && onChangeDefaultParams && (
        <VanityPlanTypeParamsBar
          defaultKinds={defaultKinds}
          params={defaultParams}
          disabled={disabled}
          onChangeParams={onChangeDefaultParams}
        />
      )}

      <div className="text-[11px] font-mono tabular-nums text-slate-300" data-testid="plan-live-preview-count">
        will create <strong className="text-sky-300">{willCreateCount}</strong> patterns / {MAX_PLAN_PATTERNS},{' '}
        <strong className="text-amber-300">{skippedDuplicatesCount}</strong> duplicates skipped
      </div>
    </div>
  )
}
