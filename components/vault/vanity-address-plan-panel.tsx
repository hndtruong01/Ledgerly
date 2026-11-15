// components/vault/vanity-address-plan-panel.tsx — Address plan panel: Pick own wallets (up to 10), per-address kind chips, summary, Apply to pattern rows, and Together / One-by-one run modes
'use client'

import React, { useMemo, useState } from 'react'
import { CheckCircle2, Layers, Play, Sparkles } from 'lucide-react'
import { PickFromWallets, type PickableWalletOption } from '@/components/vault/pick-from-wallets'
import { VanityAddressPlanCard } from '@/components/vault/vanity-address-plan-card'
import { VanityAddressPlanPasteInput } from '@/components/vault/vanity-address-plan-paste-input'
import { usePickableWallets } from '@/hooks/use-pickable-wallets'
import {
  applyAddressesToPlanState, buildPlan, createDefaultAddressPlanConfig, MAX_PLAN_ADDRESSES, MAX_PLAN_PATTERNS,
  type AddressPlanItemConfig, type VanityPlanRunMode,
} from '@/lib/vanity-plan'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export interface VanityAddressPlanPanelProps {
  effectiveSpeed: number; attemptsCap?: number; planRunMode: VanityPlanRunMode
  onChangePlanRunMode: (mode: VanityPlanRunMode) => void
  dropFulfilledPatterns: boolean; onChangeDropFulfilledPatterns: (drop: boolean) => void
  onApplyPatterns: (patterns: VanityPatternInput[], targetGroups?: VanityTargetGroup[]) => void
  onStartPlanRun: (patterns: VanityPatternInput[], mode: VanityPlanRunMode, dropFulfilled: boolean, targetGroups?: VanityTargetGroup[]) => void
  disabled?: boolean
}

export const VanityAddressPlanPanel = ({
  effectiveSpeed, attemptsCap = 50_000_000, planRunMode, onChangePlanRunMode,
  dropFulfilledPatterns, onChangeDropFulfilledPatterns, onApplyPatterns, onStartPlanRun, disabled = false,
}: VanityAddressPlanPanelProps): React.ReactElement => {
  const [addresses, setAddresses] = useState<string[]>([])
  const [configs, setConfigs] = useState<Record<string, AddressPlanItemConfig>>({})
  const [groupByAddress, setGroupByAddress] = useState<boolean>(false)
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null)
  const { allOptions: knownOwnWallets, totalBeforeListCount } = usePickableWallets({
    evmOnly: true, ownWalletsOnly: true, includeSheet: false, sourceFilter: 'mongodb', open: false,
  })
  const knownLabelByAddr = useMemo(() => new Map(knownOwnWallets.map((w) => [w.address.trim().toLowerCase(), w.label])), [knownOwnWallets])
  const planResult = useMemo(
    () => buildPlan(addresses, configs, { speed: effectiveSpeed, attemptsCap, allWallets: addresses, groupByAddress }),
    [addresses, configs, effectiveSpeed, attemptsCap, groupByAddress]
  )

  const handlePickWallet = (picked: PickableWalletOption): void => {
    const clean = picked.address.trim(), lower = clean.toLowerCase()
    setAddresses((prev) => {
      if (prev.some((a) => a.toLowerCase() === lower)) return prev.filter((a) => a.toLowerCase() !== lower)
      return prev.length >= MAX_PLAN_ADDRESSES ? prev : [...prev, clean]
    })
    setConfigs((prev) => (prev[lower] ? prev : { ...prev, [lower]: createDefaultAddressPlanConfig(picked.label) }))
  }

  const handleAddPastedAddresses = (validAddresses: readonly string[]): void => {
    if (validAddresses.length === 0) return
    const next = applyAddressesToPlanState({
      addressesToAdd: validAddresses, prevAddresses: addresses, prevConfigs: configs,
      maxAddresses: MAX_PLAN_ADDRESSES, knownLabels: knownLabelByAddr,
    })
    setAddresses(next.nextAddresses)
    setConfigs(next.nextConfigs)
  }

  const handleApplyToRows = (): void => {
    if (planResult.patterns.length === 0) return
    onApplyPatterns(planResult.patterns, planResult.targetGroups)
    setAppliedNotice(`Applied ${planResult.patterns.length} pattern(s) to rows`)
    setTimeout(() => setAppliedNotice(null), 3000)
  }

  const hardest = planResult.combined.hardestPattern
  const hardestEtaText = hardest ? `${hardest.feasibility.formattedTime} (~${hardest.feasibility.tries.toLocaleString()} tries)` : '—'
  const combinedText = planResult.combined.combinedExpectedAttempts > 0
    ? `~1 in ${planResult.combined.combinedExpectedAttempts.toLocaleString()} (${planResult.combined.combinedFormattedTime})`
    : '—'

  return (
    <div className="p-3.5 rounded-lg border border-sky-500/30 bg-slate-950/70 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-xs font-semibold text-slate-100">Address plan</h3>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            MongoDB ({totalBeforeListCount}) · Pasted 0x · {addresses.length}/{MAX_PLAN_ADDRESSES} selected · {MAX_PLAN_PATTERNS} pattern cap · 9-pos limit
          </span>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <PickFromWallets
            ownWalletsOnly evmOnly mongoOnly multiSelect maxSelect={MAX_PLAN_ADDRESSES}
            selectedAddresses={addresses} disabled={disabled} buttonLabel="Pick from Wallets" onSelect={handlePickWallet}
          />
          <VanityAddressPlanPasteInput
            selectedAddresses={addresses} maxAddresses={MAX_PLAN_ADDRESSES}
            disabled={disabled} onAddAddresses={handleAddPastedAddresses}
          />
        </div>
      </div>

      {addresses.length === 0 ? (
        <p className="text-xs text-slate-400 font-mono py-1">
          Pick wallets from MongoDB via Pick from Wallets, or paste 0x address(es) to build up to {MAX_PLAN_ADDRESSES} targets.
        </p>
      ) : (
        <div className="space-y-2">
          {addresses.map((addr) => {
            const lower = addr.toLowerCase()
            return (
              <VanityAddressPlanCard
                key={lower} address={addr} config={configs[lower] ?? createDefaultAddressPlanConfig()}
                chipFeasibility={planResult.chipFeasibilityByAddress[lower]} disabled={disabled}
                onChangeConfig={(a, next) => setConfigs((p) => ({ ...p, [a.toLowerCase()]: next }))}
                onRemoveAddress={(a) => setAddresses((p) => p.filter((x) => x.toLowerCase() !== a.toLowerCase()))}
              />
            )
          })}
        </div>
      )}

      <div className="px-3 py-2 rounded bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-300">
            Patterns: <strong className="text-sky-300">{planResult.cappedCount}/{MAX_PLAN_PATTERNS}</strong>
            {planResult.wasCapped && <span className="text-amber-300 ml-1">(capped from {planResult.dedupedCount}, easiest kept)</span>}
          </span>
          <span className="text-slate-300">Hardest ETA: <strong className="text-amber-300">{hardestEtaText}</strong></span>
          <span className="text-slate-300">Combined chance: <strong className="text-emerald-300">{combinedText}</strong></span>
        </div>
        {appliedNotice && <span className="text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{appliedNotice}</span>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Plan run mode" className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-xs">
            <button type="button" onClick={() => onChangePlanRunMode('together')} className={`px-2.5 py-1 rounded font-medium cursor-pointer ${planRunMode === 'together' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>Together</button>
            <button type="button" onClick={() => onChangePlanRunMode('one-by-one')} className={`px-2.5 py-1 rounded font-medium cursor-pointer ${planRunMode === 'one-by-one' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>One-by-one (One by one)</button>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={dropFulfilledPatterns} onChange={(e) => onChangeDropFulfilledPatterns(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
            <span>Drop patterns that met their goal</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={groupByAddress} onChange={(e) => setGroupByAddress(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
            <span>Group each address as Target (AND)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleApplyToRows} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-slate-800 text-sky-300 border border-sky-500/40 hover:bg-slate-700 disabled:opacity-40 cursor-pointer">
            <Layers className="w-3.5 h-3.5" /><span>Apply to pattern rows</span>
          </button>
          <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={() => onStartPlanRun(planResult.patterns, planRunMode, dropFulfilledPatterns, planResult.targetGroups)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-emerald-400 text-slate-950 hover:bg-emerald-300 disabled:opacity-40 cursor-pointer">
            <Play className="w-3.5 h-3.5" /><span>Run Plan ({planRunMode === 'one-by-one' ? 'One by one' : 'Together'})</span>
          </button>
        </div>
      </div>
    </div>
  )
}
