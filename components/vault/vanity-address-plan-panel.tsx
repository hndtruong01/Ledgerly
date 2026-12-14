// components/vault/vanity-address-plan-panel.tsx — Collapsible Address plan panel with searchable 1-line expandable rows, 25/page pagination, and plan run actions
'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Layers, Play, Plus } from 'lucide-react'
import { VanityAddressPlanCard } from '@/components/vault/vanity-address-plan-card'
import { VanityAddressPlanDefaultTypes } from '@/components/vault/vanity-address-plan-default-types'
import { VanityAddressPlanPasteInput } from '@/components/vault/vanity-address-plan-paste-input'
import { VanityAddressPlanToolbar } from '@/components/vault/vanity-address-plan-toolbar'
import { WalletPickerSection } from '@/components/vault/wallet-picker-section'
import { usePickableWallets } from '@/hooks/use-pickable-wallets'
import type { PickableWalletOption } from '@/lib/pickable-wallets'
import {
  ADDRESS_PLAN_ROWS_PER_PAGE, applyAddressesToPlanState, applyKindsToAllConfigs, buildPlan,
  createDefaultAddressPlanConfig, filterPlanAddresses, MAX_PLAN_ADDRESSES, MAX_PLAN_PATTERNS,
  paginatePlanAddresses, parseStoredPlanDefaultKinds, PLAN_DEFAULT_KINDS_STORAGE_KEY,
  removeAddressesFromPlanState,
  type AddressPlanItemConfig, type AddressPlanRowStatusFilter, type VanityPlanKind, type VanityPlanRunMode,
} from '@/lib/vanity-plan'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export interface VanityAddressPlanDraftSlice {
  addresses: string[]; configs: Record<string, AddressPlanItemConfig>
  defaultKinds: VanityPlanKind[]; groupByAddress: boolean
}

export interface VanityAddressPlanPanelProps {
  effectiveSpeed: number; attemptsCap?: number; planRunMode: VanityPlanRunMode
  onChangePlanRunMode: (mode: VanityPlanRunMode) => void
  dropFulfilledPatterns: boolean; onChangeDropFulfilledPatterns: (drop: boolean) => void
  onApplyPatterns: (patterns: VanityPatternInput[], targetGroups?: VanityTargetGroup[]) => void
  onAppendPatterns?: (patterns: VanityPatternInput[], targetGroups?: VanityTargetGroup[]) => { addedCount: number; totalCount: number; capped: boolean }
  onStartPlanRun: (patterns: VanityPatternInput[], mode: VanityPlanRunMode, dropFulfilled: boolean, targetGroups?: VanityTargetGroup[]) => void
  draftPlan?: VanityAddressPlanDraftSlice; draftSyncNonce?: number
  onChangeDraftPlan?: (next: VanityAddressPlanDraftSlice) => void
  disabled?: boolean
}

export const VanityAddressPlanPanel = ({
  effectiveSpeed, attemptsCap = 50_000_000, planRunMode, onChangePlanRunMode,
  dropFulfilledPatterns, onChangeDropFulfilledPatterns, onApplyPatterns, onAppendPatterns, onStartPlanRun,
  draftPlan, draftSyncNonce = 0, onChangeDraftPlan, disabled = false,
}: VanityAddressPlanPanelProps): React.ReactElement => {
  const [addresses, setAddresses] = useState<string[]>(() => draftPlan?.addresses ?? [])
  const [configs, setConfigs] = useState<Record<string, AddressPlanItemConfig>>(() => draftPlan?.configs ?? {})
  const [defaultKinds, setDefaultKinds] = useState<VanityPlanKind[]>(() => draftPlan?.defaultKinds ?? [])
  const [groupByAddress, setGroupByAddress] = useState<boolean>(() => Boolean(draftPlan?.groupByAddress))
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null)
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<AddressPlanRowStatusFilter>('all')
  const [expandedAddresses, setExpandedAddresses] = useState<Set<string>>(() => new Set())
  const [rowPage, setRowPage] = useState<number>(1)
  const lastSyncRef = useRef<number>(draftSyncNonce), suppressEmitRef = useRef<boolean>(false)

  const { allOptions: knownOwnWallets, totalBeforeListCount } = usePickableWallets({ evmOnly: true, includeSheet: false, sourceFilter: 'mongodb', open: false })
  const knownLabelByAddr = useMemo(() => new Map(knownOwnWallets.map((w) => [w.address.trim().toLowerCase(), w.label])), [knownOwnWallets])
  const planResult = useMemo(() => buildPlan(addresses, configs, { speed: effectiveSpeed, attemptsCap, allWallets: addresses, groupByAddress }), [addresses, configs, effectiveSpeed, attemptsCap, groupByAddress])
  const filterResult = useMemo(() => filterPlanAddresses(addresses, configs, searchQuery, statusFilter), [addresses, configs, searchQuery, statusFilter])
  const pageData = useMemo(() => paginatePlanAddresses(filterResult.filtered, rowPage, ADDRESS_PLAN_ROWS_PER_PAGE), [filterResult.filtered, rowPage])

  useEffect(() => {
    if (draftSyncNonce === lastSyncRef.current || !draftPlan) return
    lastSyncRef.current = draftSyncNonce; suppressEmitRef.current = true
    setAddresses(draftPlan.addresses); setConfigs(draftPlan.configs); setDefaultKinds(draftPlan.defaultKinds); setGroupByAddress(draftPlan.groupByAddress)
    setRowPage(1)
  }, [draftSyncNonce, draftPlan])

  useEffect(() => {
    if (draftPlan && draftPlan.defaultKinds.length > 0) return
    try {
      const stored = parseStoredPlanDefaultKinds(window.localStorage.getItem(PLAN_DEFAULT_KINDS_STORAGE_KEY))
      if (stored !== null) setDefaultKinds(stored)
    } catch { /* ignore storage errors */ }
  }, [draftPlan])

  useEffect(() => {
    if (suppressEmitRef.current) { suppressEmitRef.current = false; return }
    onChangeDraftPlan?.({ addresses, configs, defaultKinds, groupByAddress })
  }, [addresses, configs, defaultKinds, groupByAddress, onChangeDraftPlan])

  const updateDefaultKinds = (next: VanityPlanKind[]): void => {
    setDefaultKinds(next)
    try { window.localStorage.setItem(PLAN_DEFAULT_KINDS_STORAGE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  }

  const removeAddressAndConfig = (rawAddr: string): void => {
    const lower = rawAddr.trim().toLowerCase()
    setAddresses((prev) => prev.filter((x) => x.toLowerCase() !== lower))
    setConfigs((prev) => { if (!(lower in prev)) return prev; const rest = { ...prev }; delete rest[lower]; return rest })
    setExpandedAddresses((prev) => { if (!prev.has(lower)) return prev; const next = new Set(prev); next.delete(lower); return next })
  }

  const handlePickWallet = (picked: PickableWalletOption): void => {
    const clean = picked.address.trim(), lower = clean.toLowerCase()
    if (addresses.some((a) => a.toLowerCase() === lower)) { removeAddressAndConfig(clean); return }
    setAddresses((prev) => [...prev, clean])
    setConfigs((prev) => ({ ...prev, [lower]: createDefaultAddressPlanConfig(picked.label, defaultKinds) }))
  }

  const handleAddPastedAddresses = (validAddresses: readonly string[]): void => {
    if (validAddresses.length === 0) return
    const next = applyAddressesToPlanState({ addressesToAdd: validAddresses, prevAddresses: addresses, prevConfigs: configs, knownLabels: knownLabelByAddr, defaultKinds })
    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
  }

  const handleBulkSelectWallets = (pickedWallets: readonly PickableWalletOption[]): void => {
    if (pickedWallets.length === 0) return
    const labels = new Map(knownLabelByAddr)
    for (const w of pickedWallets) labels.set(w.address.trim().toLowerCase(), w.label)
    const next = applyAddressesToPlanState({ addressesToAdd: pickedWallets.map((w) => w.address), prevAddresses: addresses, prevConfigs: configs, knownLabels: labels, defaultKinds })
    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
  }

  const handleToggleRowExpanded = (addr: string): void => {
    const lower = addr.toLowerCase()
    setExpandedAddresses((prev) => { const next = new Set(prev); if (next.has(lower)) next.delete(lower); else next.add(lower); return next })
  }
  const handleClearAllAddresses = (): void => { setAddresses([]); setConfigs({}); setExpandedAddresses(new Set()); setSearchQuery(''); setStatusFilter('all'); setRowPage(1) }
  const handleRemoveFilteredAddresses = (toRemove: readonly string[]): void => {
    const next = removeAddressesFromPlanState({ addressesToRemove: toRemove, prevAddresses: addresses, prevConfigs: configs })
    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
  }
  const flashNotice = (msg: string): void => { setAppliedNotice(msg); setTimeout(() => setAppliedNotice(null), 3000) }
  const handleApplyKindsToAll = (): void => {
    setConfigs((prev) => applyKindsToAllConfigs(addresses, prev, defaultKinds))
    flashNotice(defaultKinds.length === 0 ? `Cleared types on ${addresses.length} address(es)` : `Applied ${defaultKinds.length} type(s) to ${addresses.length} address(es)`)
  }
  const handleApplyToRows = (): void => { if (planResult.patterns.length === 0) return; onApplyPatterns(planResult.patterns, planResult.targetGroups); flashNotice(`Applied ${planResult.patterns.length} pattern(s) to rows`) }
  const handleAppendToRows = (): void => {
    if (!onAppendPatterns || planResult.patterns.length === 0) return
    const res = onAppendPatterns(planResult.patterns, planResult.targetGroups)
    flashNotice(res.addedCount > 0 ? `Appended ${res.addedCount} pattern(s) (${res.totalCount}/${MAX_PLAN_PATTERNS})` : res.capped ? `At ${MAX_PLAN_PATTERNS} pattern limit` : 'All plan patterns already in rows')
  }

  const hardest = planResult.combined.hardestPattern
  const hardestEtaShort = hardest ? hardest.feasibility.formattedTime : '—'
  const hardestEtaText = hardest ? `${hardest.feasibility.formattedTime} (~${hardest.feasibility.tries.toLocaleString()} tries)` : '—'
  const combinedText = planResult.combined.combinedExpectedAttempts > 0 ? `~1 in ${planResult.combined.combinedExpectedAttempts.toLocaleString()} (${planResult.combined.combinedFormattedTime})` : '—'

  return (
    <div className="p-3.5 rounded-lg border border-sky-500/30 bg-slate-950/70 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 min-h-[44px] sm:min-h-0 min-w-0 pt-1 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded">
          {isCollapsed ? <ChevronRight className="w-4 h-4 text-sky-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" />}
          <h3 className="text-xs font-semibold text-slate-100 group-hover:text-sky-300 transition-colors">Address plan</h3>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums break-words min-w-0">
            MongoDB ({totalBeforeListCount}) · {addresses.length} selected · {planResult.cappedCount}/{MAX_PLAN_PATTERNS} patterns{isCollapsed && hardest ? ` · ETA ${hardestEtaShort}` : ''}
          </span>
        </button>
        <div className="flex flex-wrap items-start gap-2 w-full sm:w-auto min-w-0">
          <VanityAddressPlanPasteInput selectedAddresses={addresses} disabled={disabled} onAddAddresses={handleAddPastedAddresses} />
        </div>
      </div>

      {!isCollapsed && (
        <>
          <WalletPickerSection
            selectedAddresses={addresses}
            maxSelect={Number.isFinite(MAX_PLAN_ADDRESSES) ? MAX_PLAN_ADDRESSES : undefined}
            disabled={disabled}
            onToggleAddress={handlePickWallet}
            onBulkSelect={handleBulkSelectWallets}
            onRemoveAddresses={handleRemoveFilteredAddresses}
            onClearSelection={handleClearAllAddresses}
          />

          <VanityAddressPlanDefaultTypes defaultKinds={defaultKinds} selectedAddressCount={addresses.length} disabled={disabled} onChangeDefaultKinds={updateDefaultKinds} onApplyToAllSelected={handleApplyKindsToAll} />

          {addresses.length === 0 ? (
            <p className="text-xs text-slate-400 font-mono py-1">
              Choose which type(s) to use above (none by default), then pick wallets from MongoDB or paste 0x address(es).
            </p>
          ) : (
            <div className="space-y-2">
              <VanityAddressPlanToolbar
                searchQuery={searchQuery} onChangeSearchQuery={(q) => { setSearchQuery(q); setRowPage(1) }}
                statusFilter={statusFilter} onChangeStatusFilter={(f) => { setStatusFilter(f); setRowPage(1) }}
                counts={filterResult.counts} expandedCount={expandedAddresses.size} visibleCount={pageData.items.length} disabled={disabled}
                onExpandVisible={() => setExpandedAddresses((prev) => { const next = new Set(prev); for (const a of pageData.items) next.add(a.toLowerCase()); return next })}
                onCollapseAllRows={() => setExpandedAddresses(new Set())} onClearAllAddresses={handleClearAllAddresses}
              />

              {filterResult.filtered.length === 0 ? (
                <div className="px-3 py-3 rounded-md border border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                  <span>No picked addresses match your current search or filter.</span>
                  <button type="button" onClick={() => { setSearchQuery(''); setStatusFilter('all'); setRowPage(1) }} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Clear filter</button>
                </div>
              ) : (
                <div className="rounded-md border border-slate-800 bg-slate-950/90 overflow-hidden">
                  <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-800/80">
                    {pageData.items.map((addr) => {
                      const lower = addr.toLowerCase()
                      return (
                        <VanityAddressPlanCard
                          key={lower} address={addr} config={configs[lower] ?? createDefaultAddressPlanConfig(undefined, defaultKinds)}
                          chipFeasibility={planResult.chipFeasibilityByAddress[lower]} expanded={expandedAddresses.has(lower)} disabled={disabled}
                          onToggleExpanded={handleToggleRowExpanded}
                          onChangeConfig={(a, next) => setConfigs((p) => ({ ...p, [a.toLowerCase()]: next }))}
                          onRemoveAddress={removeAddressAndConfig}
                        />
                      )
                    })}
                  </div>
                  {pageData.totalPages > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-slate-800 bg-slate-900/70 text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Showing {pageData.startIndex + 1}–{pageData.startIndex + pageData.items.length} of {filterResult.filtered.length}</span>
                      <div className="flex items-center gap-1.5">
                        <button type="button" disabled={pageData.currentPage <= 1} onClick={() => setRowPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><ChevronLeft className="w-3 h-3" /><span>Prev</span></button>
                        <span className="text-sky-300 px-1.5">Page {pageData.currentPage}/{pageData.totalPages}</span>
                        <button type="button" disabled={pageData.currentPage >= pageData.totalPages} onClick={() => setRowPage((p) => Math.min(pageData.totalPages, p + 1))} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><span>Next</span><ChevronRight className="w-3 h-3" /></button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="px-3 py-2 rounded bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-slate-300">
                Patterns: <strong className="text-sky-300">{planResult.cappedCount}/{MAX_PLAN_PATTERNS}</strong>
                {planResult.wasCapped && <span className="text-amber-300 ml-1">(capped from {planResult.dedupedCount}, easiest kept)</span>}
                {addresses.length > 0 && planResult.patterns.length === 0 && <span className="text-slate-400 ml-1.5">(select type(s) above or expand a row)</span>}
              </span>
              <span className="text-slate-300">Hardest ETA: <strong className="text-amber-300">{hardestEtaText}</strong></span>
              <span className="text-slate-300">Combined chance: <strong className="text-emerald-300">{combinedText}</strong></span>
            </div>
            {appliedNotice && <span className="text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{appliedNotice}</span>}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div role="group" aria-label="Plan run mode" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5 text-xs">
                <button type="button" onClick={() => onChangePlanRunMode('together')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${planRunMode === 'together' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>Together</button>
                <button type="button" onClick={() => onChangePlanRunMode('one-by-one')} className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded font-medium cursor-pointer ${planRunMode === 'one-by-one' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}>One-by-one (One by one)</button>
              </div>
              <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={dropFulfilledPatterns} onChange={(e) => onChangeDropFulfilledPatterns(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Drop patterns that met their goal</span></label>
              <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none"><input type="checkbox" checked={groupByAddress} onChange={(e) => setGroupByAddress(e.target.checked)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /><span>Group each address as Target (AND)</span></label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleApplyToRows} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded text-xs font-semibold bg-slate-800 text-sky-300 border border-sky-500/40 hover:bg-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Layers className="w-3.5 h-3.5" /><span>Apply to pattern rows</span></button>
              {onAppendPatterns && <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={handleAppendToRows} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded text-xs font-semibold bg-slate-900 text-slate-200 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Plus className="w-3.5 h-3.5 text-sky-400" /><span>Append to rows</span></button>}
              <button type="button" disabled={disabled || planResult.patterns.length === 0} onClick={() => onStartPlanRun(planResult.patterns, planRunMode, dropFulfilledPatterns, planResult.targetGroups)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded text-xs font-semibold bg-emerald-400 text-slate-950 hover:bg-emerald-300 disabled:opacity-40 cursor-pointer whitespace-nowrap"><Play className="w-3.5 h-3.5" /><span>Run Plan ({planRunMode === 'one-by-one' ? 'One by one' : 'Together'})</span></button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
