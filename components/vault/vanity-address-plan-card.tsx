// components/vault/vanity-address-plan-card.tsx — Single-address plan card with toggleable pattern-kind chips, live feasibility colors, and parameters
'use client'

import React from 'react'
import { X } from 'lucide-react'
import { ALL_VANITY_PLAN_KINDS, formatShortPlanAddress, type AddressPlanItemConfig, type VanityPlanKind } from '@/lib/vanity-plan'
import type { FeasibilityResult, PositionStrategy } from '@/lib/vanity-positions'

export interface VanityAddressPlanCardProps {
  address: string
  config: AddressPlanItemConfig
  chipFeasibility: Record<VanityPlanKind, FeasibilityResult> | undefined
  disabled?: boolean
  onChangeConfig: (address: string, next: AddressPlanItemConfig) => void
  onRemoveAddress: (address: string) => void
}

const KIND_LABELS: Record<VanityPlanKind, string> = {
  prefix: 'Prefix',
  suffix: 'Suffix',
  both: 'Both',
  'fixed-positions': 'Fixed Positions',
  contains: 'Contains',
  traits: 'Traits',
}

const parseStrategy = (val: string): PositionStrategy => {
  if (val === 'ends' || val === 'spread' || val === 'block' || val === 'random' || val === 'manual') return val
  return 'smart'
}

export const VanityAddressPlanCard = ({
  address, config, chipFeasibility, disabled = false, onChangeConfig, onRemoveAddress,
}: VanityAddressPlanCardProps): React.ReactElement => {
  const shortAddr = formatShortPlanAddress(address)

  const handleToggleKind = (kind: VanityPlanKind, isRed: boolean): void => {
    if (disabled || isRed) return
    const exists = config.enabledKinds.includes(kind)
    const nextKinds = exists ? config.enabledKinds.filter((k) => k !== kind) : [...config.enabledKinds, kind]
    onChangeConfig(address, { ...config, enabledKinds: nextKinds })
  }

  return (
    <div className="p-3 rounded-md border border-slate-800 bg-slate-950/90 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-slate-100 truncate">{config.addressLabel || 'Own Wallet'}</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-sky-300">{shortAddr}</span>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono">
            <span>Goal:</span>
            <input
              type="number" min={1} max={50} disabled={disabled} value={config.targetMatches ?? 1}
              onChange={(e) => onChangeConfig(address, { ...config, targetMatches: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })}
              className="w-12 px-1.5 py-0.5 text-[11px] font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
            />
          </label>
          <button
            type="button" disabled={disabled} onClick={() => onRemoveAddress(address)}
            title={`Remove ${shortAddr} from plan`}
            className="p-1 text-slate-400 hover:text-rose-300 rounded hover:bg-slate-900 cursor-pointer disabled:opacity-40"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Toggleable kind chips with live feasibility colors; red chips disabled */}
      <div className="flex flex-wrap items-center gap-1.5">
        {ALL_VANITY_PLAN_KINDS.map((kind) => {
          const feas = chipFeasibility?.[kind]
          const band = feas?.band ?? 'green'
          const isRed = band === 'red' || Boolean(feas?.blocked) || (feas?.positionCount ?? 0) > 9
          const active = config.enabledKinds.includes(kind) && !isRed
          const colorCls = isRed
            ? 'border-rose-500/40 bg-rose-950/30 text-rose-300/70 opacity-60 cursor-not-allowed'
            : active
              ? band === 'yellow'
                ? 'border-amber-400 bg-amber-950/70 text-amber-200 font-semibold'
                : 'border-emerald-400 bg-emerald-950/70 text-emerald-200 font-semibold'
              : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
          const dotCls = isRed ? 'bg-rose-400' : band === 'yellow' ? 'bg-amber-400' : 'bg-emerald-400'
          return (
            <button
              key={kind}
              type="button"
              disabled={disabled || isRed}
              onClick={() => handleToggleKind(kind, isRed)}
              title={isRed ? `${KIND_LABELS[kind]} disabled: exceeds 9-position or feasibility limit (${feas?.positionCount ?? 0} pos)` : `${KIND_LABELS[kind]} · ETA ${feas?.formattedTime ?? 'instant'} (${feas?.positionCount ?? 0} pos)`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${colorCls}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
              <span>{KIND_LABELS[kind]}</span>
              <span className="text-[10px] opacity-80">{isRed ? 'Blocked (>9)' : feas?.formattedTime ?? '—'}</span>
            </button>
          )
        })}
      </div>

      {/* Compact inline parameters for kind lengths and fixed-positions strategy */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 border-t border-slate-900 text-[11px] font-mono text-slate-300">
        <label className="flex items-center justify-between gap-1 bg-slate-900/60 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Pre len</span>
          <input type="number" min={1} max={10} disabled={disabled} value={config.prefixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, prefixLen: Number(e.target.value) || 4 })} className="w-11 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-right text-slate-100" />
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-900/60 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Suf len</span>
          <input type="number" min={1} max={10} disabled={disabled} value={config.suffixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, suffixLen: Number(e.target.value) || 4 })} className="w-11 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-right text-slate-100" />
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-900/60 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Both P/S</span>
          <span className="inline-flex items-center gap-0.5">
            <input type="number" min={1} max={6} disabled={disabled} value={config.bothPrefixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothPrefixLen: Number(e.target.value) || 2 })} className="w-9 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-right text-slate-100" />
            <input type="number" min={1} max={6} disabled={disabled} value={config.bothSuffixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothSuffixLen: Number(e.target.value) || 2 })} className="w-9 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-right text-slate-100" />
          </span>
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-900/60 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Fixed</span>
          <span className="inline-flex items-center gap-1">
            <input type="number" min={1} max={10} disabled={disabled} value={config.fixedCount ?? 4} onChange={(e) => onChangeConfig(address, { ...config, fixedCount: Number(e.target.value) || 4 })} className="w-9 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-right text-slate-100" />
            <select aria-label="Fixed position strategy" disabled={disabled} value={config.fixedStrategy ?? 'smart'} onChange={(e) => onChangeConfig(address, { ...config, fixedStrategy: parseStrategy(e.target.value) })} className="bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-[10px] text-slate-200">
              <option value="smart">smart</option>
              <option value="ends">ends</option>
              <option value="spread">spread</option>
              <option value="block">block</option>
              <option value="random">random</option>
            </select>
          </span>
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-900/60 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Cnt len</span>
          <input type="number" min={1} max={10} disabled={disabled} value={config.containsLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, containsLen: Number(e.target.value) || 4 })} className="w-11 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-right text-slate-100" />
        </label>
      </div>
    </div>
  )
}
