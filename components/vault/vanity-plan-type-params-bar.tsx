// components/vault/vanity-plan-type-params-bar.tsx — Inline steppers, style/mode selectors, custom 0-39 validation, and overlap control for Types on pick
'use client'

import React, { useState } from 'react'
import { VanityPlanInlineStepper } from '@/components/vault/vanity-plan-inline-stepper'
import {
  formatFixedSkipNote,
  parseCustomSlotList,
  type PlanFixedStyle,
  type PlanOverlapMode,
  type VanityPlanKind,
  type VanityPlanTypeParams,
} from '@/lib/vanity-plan'

export interface VanityPlanTypeParamsBarProps {
  defaultKinds: readonly VanityPlanKind[]
  params: VanityPlanTypeParams
  disabled?: boolean
  onChangeParams: (next: VanityPlanTypeParams) => void
}

const FIXED_STYLES: ReadonlyArray<{ id: PlanFixedStyle; label: string }> = [
  { id: 'inner', label: 'inner' },
  { id: 'spread', label: 'spread' },
  { id: 'random', label: 'random' },
  { id: 'custom', label: 'custom' },
]

export const VanityPlanTypeParamsBar = ({
  defaultKinds, params, disabled = false, onChangeParams,
}: VanityPlanTypeParamsBarProps): React.ReactElement => {
  const [customInput, setCustomInput] = useState<string>(() => params.fixedManualSlots.join(', '))
  const [customError, setCustomError] = useState<string | null>(null)
  const [prevSlotsKey, setPrevSlotsKey] = useState<string>(() => params.fixedManualSlots.join(','))

  const slotsKey = params.fixedManualSlots.join(',')
  if (slotsKey !== prevSlotsKey) {
    setPrevSlotsKey(slotsKey)
    if (!customError) setCustomInput(params.fixedManualSlots.join(', '))
  }

  const update = (patch: Partial<VanityPlanTypeParams>): void => {
    onChangeParams({ ...params, ...patch })
  }

  const handleCustomChange = (raw: string): void => {
    setCustomInput(raw)
    const parsed = parseCustomSlotList(raw)
    setCustomError(parsed.invalidTokens.length > 0 ? `Invalid slot(s): ${parsed.invalidTokens.join(', ')} (use 0–39)` : null)
    setPrevSlotsKey(parsed.slots.join(','))
    update({ fixedManualSlots: parsed.slots })
  }

  const hasPrefix = defaultKinds.includes('prefix')
  const hasSuffix = defaultKinds.includes('suffix')
  const hasBoth = defaultKinds.includes('both')
  const hasFixed = defaultKinds.includes('fixed-positions')
  const hasContains = defaultKinds.includes('contains')
  const overlapOptions: ReadonlyArray<{ id: PlanOverlapMode; label: string }> = [
    { id: 'avoid', label: 'Avoid' },
    { id: 'up-to', label: 'Up to N%' },
    { id: 'allow', label: 'Allow' },
  ]

  return (
    <div className="space-y-2 pt-2 border-t border-slate-800/80">
      <div className="flex flex-wrap items-center gap-2">
        {hasPrefix && (
          <VanityPlanInlineStepper label="Prefix" ariaLabel="Default prefix length" value={params.prefixLen} min={1} max={12} disabled={disabled} onChange={(prefixLen) => update({ prefixLen })} />
        )}
        {hasSuffix && (
          <VanityPlanInlineStepper label="Suffix" ariaLabel="Default suffix length" value={params.suffixLen} min={1} max={12} disabled={disabled} onChange={(suffixLen) => update({ suffixLen })} />
        )}
        {hasBoth && (
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <VanityPlanInlineStepper label="Both P" ariaLabel="Default Both prefix length" value={params.bothPrefixLen} min={1} max={6} disabled={disabled} onChange={(bothPrefixLen) => update({ bothPrefixLen })} />
            <VanityPlanInlineStepper label="Both S" ariaLabel="Default Both suffix length" value={params.bothSuffixLen} min={1} max={6} disabled={disabled} onChange={(bothSuffixLen) => update({ bothSuffixLen })} />
          </div>
        )}
        {hasContains && (
          <div className="inline-flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded px-1.5 py-0.5">
            <VanityPlanInlineStepper label="Contains" ariaLabel="Default contains length" value={params.containsLen} min={1} max={12} disabled={disabled} onChange={(containsLen) => update({ containsLen })} />
            <select
              aria-label="Default contains mode" disabled={disabled} value={params.containsMode}
              onChange={(e) => update({ containsMode: e.target.value === 'random' ? 'random' : 'middle' })}
              className="min-h-[44px] bg-slate-900 border border-slate-800 rounded px-2 text-base font-mono text-slate-100"
            >
              <option value="middle">middle</option>
              <option value="random">random</option>
            </select>
            {params.containsMode === 'random' && (
              <label className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400">
                <span>Seed</span>
                <input
                  type="number" min={0} max={999999999} disabled={disabled} aria-label="Contains seed" value={params.containsSeed}
                  onChange={(e) => update({ containsSeed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  className="w-24 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-2 text-base font-mono tabular-nums text-slate-100"
                />
              </label>
            )}
          </div>
        )}
      </div>

      {hasFixed && (
        <div className="p-2 rounded border border-emerald-500/25 bg-slate-950/70 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <VanityPlanInlineStepper label="Fixed" ariaLabel="Default fixed positions count" value={params.fixedCount} min={1} max={9} disabled={disabled} onChange={(fixedCount) => update({ fixedCount })} />
            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
              <span>Style</span>
              <select
                aria-label="Default fixed style" disabled={disabled} value={params.fixedStrategy}
                onChange={(e) => update({ fixedStrategy: FIXED_STYLES.find((s) => s.id === e.target.value)?.id ?? 'inner' })}
                className="min-h-[44px] bg-slate-900 border border-slate-800 rounded px-2 text-base font-mono text-slate-100"
              >
                {FIXED_STYLES.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
              </select>
            </label>
            {params.fixedStrategy === 'random' && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                <span>Seed</span>
                <input
                  type="number" min={0} max={999999999} disabled={disabled} aria-label="Default fixed seed" value={params.fixedSeed}
                  onChange={(e) => update({ fixedSeed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  className="w-24 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-2 text-base font-mono tabular-nums text-slate-100"
                />
              </label>
            )}
            {(params.fixedStrategy === 'custom' || params.fixedStrategy === 'manual') && (
              <label className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                <span>Slots (0–39)</span>
                <input
                  type="text" disabled={disabled} aria-label="Default custom slots 0 to 39" placeholder="2, 5, 34, 37"
                  value={customInput} onChange={(e) => handleCustomChange(e.target.value)}
                  className={`w-44 min-h-[44px] bg-slate-900 border rounded px-2 text-base font-mono text-slate-100 ${customError ? 'border-rose-500' : 'border-slate-800'}`}
                />
              </label>
            )}
          </div>
          {customError && <p role="alert" className="text-xs font-mono text-rose-300">{customError}</p>}
          <p className="text-[11px] font-mono text-emerald-300/90" data-testid="fixed-skip-note">{formatFixedSkipNote(defaultKinds, params)}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
        <span className="text-slate-400">Overlap:</span>
        <div role="group" aria-label="Overlap policy" className="inline-flex flex-wrap rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
          {overlapOptions.map((opt) => {
            const active = params.overlapMode === opt.id
            return (
              <button
                key={opt.id} type="button" disabled={disabled} aria-pressed={active} onClick={() => update({ overlapMode: opt.id })}
                className={`min-h-[44px] px-3 py-1 rounded text-xs font-mono cursor-pointer transition-colors disabled:opacity-40 ${
                  active ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
        {params.overlapMode === 'up-to' && (
          <label className="inline-flex items-center gap-1 text-slate-300">
            <span>Max %</span>
            <input
              type="number" min={0} max={100} disabled={disabled} aria-label="Overlap max percentage" value={params.overlapMaxPercent}
              onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) update({ overlapMaxPercent: Math.max(0, Math.min(100, Math.floor(n))) }) }}
              className="w-16 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-2 text-base font-mono tabular-nums text-right text-slate-100"
            />
          </label>
        )}
      </div>
    </div>
  )
}
