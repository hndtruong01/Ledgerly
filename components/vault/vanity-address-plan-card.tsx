// components/vault/vanity-address-plan-card.tsx — Compact 1-line Address Plan row that expands inline for pattern-kind toggles and parameters
'use client'

import React from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import {
  ALL_VANITY_PLAN_KINDS,
  formatShortPlanAddress,
  PLAN_KIND_LABELS,
  summarizeAddressPlanRow,
  type AddressPlanItemConfig,
  type VanityPlanKind,
} from '@/lib/vanity-plan'
import type { FeasibilityResult, PositionStrategy } from '@/lib/vanity-positions'

export interface VanityAddressPlanCardProps {
  address: string
  config: AddressPlanItemConfig
  chipFeasibility: Record<VanityPlanKind, FeasibilityResult> | undefined
  expanded?: boolean
  disabled?: boolean
  onToggleExpanded?: (address: string) => void
  onChangeConfig: (address: string, next: AddressPlanItemConfig) => void
  onRemoveAddress: (address: string) => void
}

const parseStrategy = (val: string): PositionStrategy => {
  if (val === 'ends' || val === 'spread' || val === 'block' || val === 'random' || val === 'manual') return val
  return 'smart'
}

export const VanityAddressPlanCard = ({
  address,
  config,
  chipFeasibility,
  expanded = false,
  disabled = false,
  onToggleExpanded,
  onChangeConfig,
  onRemoveAddress,
}: VanityAddressPlanCardProps): React.ReactElement => {
  const shortAddr = formatShortPlanAddress(address)
  const summary = summarizeAddressPlanRow(config, chipFeasibility)
  const goalCount = config.targetMatches ?? 1

  const handleToggleKind = (kind: VanityPlanKind): void => {
    if (disabled) return
    const exists = config.enabledKinds.includes(kind)
    const nextKinds = exists ? config.enabledKinds.filter((k) => k !== kind) : [...config.enabledKinds, kind]
    onChangeConfig(address, { ...config, enabledKinds: nextKinds })
  }

  const etaColorCls =
    summary.band === 'red'
      ? 'text-rose-300'
      : summary.band === 'yellow'
        ? 'text-amber-300'
        : summary.band === 'green'
          ? 'text-emerald-300'
          : 'text-slate-500'

  return (
    <div className="bg-slate-950/90">
      <div className="flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 hover:bg-slate-900/60 transition-colors">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => onToggleExpanded?.(address)}
          className="flex flex-1 items-center gap-2 min-h-[44px] sm:min-h-0 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded"
        >
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          )}
          <span className="text-xs font-medium text-slate-100 truncate max-w-[120px] sm:max-w-[190px]">
            {config.addressLabel || 'Own Wallet'}
          </span>
          <span className="font-mono text-[11px] text-sky-300 tabular-nums shrink-0">{shortAddr}</span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
          <span className={`font-mono text-[11px] truncate hidden sm:inline ${summary.enabledCount > 0 ? 'text-slate-200' : 'text-slate-500'}`}>
            {summary.activeLabelsText}
          </span>
          <span className="text-slate-600 hidden md:inline" aria-hidden="true">·</span>
          <span className={`font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0 hidden md:inline ${etaColorCls}`}>
            {summary.etaText}
          </span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
            {summary.enabledCount > 0 ? `${summary.enabledCount} type${summary.enabledCount === 1 ? '' : 's'} · ×${goalCount}` : `×${goalCount}`}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation()
              onRemoveAddress(address)
            }}
            title={`Remove ${shortAddr} from plan`}
            aria-label={`Remove ${shortAddr} from plan`}
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-rose-300 rounded hover:bg-slate-800 cursor-pointer disabled:opacity-40"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-3 py-2.5 bg-slate-900/50 border-t border-slate-800/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_VANITY_PLAN_KINDS.map((kind) => {
                const feas = chipFeasibility?.[kind]
                const band = feas?.band ?? 'green'
                const isRed = band === 'red' || (feas?.positionCount ?? 0) > 9
                const active = config.enabledKinds.includes(kind)
                const colorCls = active
                  ? isRed
                    ? 'border-rose-400 bg-rose-950/70 text-rose-200 font-semibold'
                    : band === 'yellow'
                      ? 'border-amber-400 bg-amber-950/70 text-amber-200 font-semibold'
                      : 'border-emerald-400 bg-emerald-950/70 text-emerald-200 font-semibold'
                  : isRed
                    ? 'border-rose-500/40 bg-rose-950/20 text-rose-300/80 hover:border-rose-400'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                return (
                  <button
                    key={kind}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => handleToggleKind(kind)}
                    title={isRed ? `${PLAN_KIND_LABELS[kind]} · High compute warning (~${feas?.formattedTime ?? 'long'}, ${feas?.positionCount ?? 0} pos)` : `${PLAN_KIND_LABELS[kind]} · ETA ${feas?.formattedTime ?? 'instant'} (${feas?.positionCount ?? 0} pos)`}
                    className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${colorCls}`}
                  >
                    <span>{PLAN_KIND_LABELS[kind]}</span>
                    <span className="text-[10px] opacity-80">{feas?.formattedTime ?? '—'}</span>
                  </button>
                )
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 font-mono shrink-0">
              <span className="text-slate-400">Goal</span>
              <input
                type="number"
                min={1}
                max={50}
                disabled={disabled}
                value={goalCount}
                onChange={(e) => onChangeConfig(address, { ...config, targetMatches: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })}
                className="w-14 sm:w-12 min-h-[40px] sm:min-h-0 px-1.5 py-0.5 text-base sm:text-[11px] font-mono tabular-nums bg-slate-950 border border-slate-800 rounded text-right text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1.5 border-t border-slate-800/60 text-[11px] font-mono text-slate-300">
            <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
              <span className="text-slate-400">Pre len</span>
              <input type="number" min={1} max={10} disabled={disabled} value={config.prefixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, prefixLen: Number(e.target.value) || 4 })} className="w-14 sm:w-11 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[11px] text-right tabular-nums text-slate-100" />
            </label>
            <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
              <span className="text-slate-400">Suf len</span>
              <input type="number" min={1} max={10} disabled={disabled} value={config.suffixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, suffixLen: Number(e.target.value) || 4 })} className="w-14 sm:w-11 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[11px] text-right tabular-nums text-slate-100" />
            </label>
            <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
              <span className="text-slate-400">Both P/S</span>
              <span className="inline-flex items-center gap-1 sm:gap-0.5">
                <input type="number" min={1} max={6} disabled={disabled} value={config.bothPrefixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothPrefixLen: Number(e.target.value) || 2 })} className="w-12 sm:w-9 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[11px] text-right tabular-nums text-slate-100" />
                <input type="number" min={1} max={6} disabled={disabled} value={config.bothSuffixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothSuffixLen: Number(e.target.value) || 2 })} className="w-12 sm:w-9 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[11px] text-right tabular-nums text-slate-100" />
              </span>
            </label>
            <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
              <span className="text-slate-400">Fixed</span>
              <span className="inline-flex items-center gap-1">
                <input type="number" min={1} max={10} disabled={disabled} value={config.fixedCount ?? 4} onChange={(e) => onChangeConfig(address, { ...config, fixedCount: Number(e.target.value) || 4 })} className="w-12 sm:w-9 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[11px] text-right tabular-nums text-slate-100" />
                <select aria-label="Fixed position strategy" disabled={disabled} value={config.fixedStrategy ?? 'smart'} onChange={(e) => onChangeConfig(address, { ...config, fixedStrategy: parseStrategy(e.target.value) })} className="min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[10px] text-slate-200">
                  <option value="smart">smart</option>
                  <option value="ends">ends</option>
                  <option value="spread">spread</option>
                  <option value="block">block</option>
                  <option value="random">random</option>
                </select>
              </span>
            </label>
            <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
              <span className="text-slate-400">Cnt len</span>
              <input type="number" min={1} max={10} disabled={disabled} value={config.containsLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, containsLen: Number(e.target.value) || 4 })} className="w-14 sm:w-11 min-h-[38px] sm:min-h-0 bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-base sm:text-[11px] text-right tabular-nums text-slate-100" />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
