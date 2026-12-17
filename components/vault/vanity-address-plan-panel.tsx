// components/vault/vanity-address-plan-panel.tsx — Collapsible Address plan panel with Type params, 40-slot rows, pagination, and memoized list
'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { VanityAddressPlanCard } from '@/components/vault/vanity-address-plan-card'
import { VanityAddressPlanDefaultTypes } from '@/components/vault/vanity-address-plan-default-types'
import { VanityAddressPlanPasteInput } from '@/components/vault/vanity-address-plan-paste-input'
import { VanityAddressPlanToolbar } from '@/components/vault/vanity-address-plan-toolbar'
import { VanityPlanFooter } from '@/components/vault/vanity-plan-footer'
import { WalletPickerSection } from '@/components/vault/wallet-picker-section'
import { usePickableWallets } from '@/hooks/use-pickable-wallets'
import type { PickableWalletOption } from '@/lib/pickable-wallets'
import {
  ADDRESS_PLAN_ROWS_PER_PAGE, applyAddressesToPlanState, applySettingsToConfigs, buildPlan,
  createDefaultAddressPlanConfig, createDefaultPlanTypeParams, filterPlanAddresses,
  MAX_PLAN_ADDRESSES, MAX_PLAN_PATTERNS, paginatePlanAddresses, parseStoredPlanDefaultSettings,
  PLAN_DEFAULT_KINDS_STORAGE_KEY, PLAN_DEFAULT_SETTINGS_STORAGE_KEY, removeAddressesFromPlanState,
  type AddressPlanItemConfig, type AddressPlanRowStatusFilter, type VanityPlanKind,
  type VanityPlanRunMode, type VanityPlanTypeParams,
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
  onChangeDraftPlan?: (next: VanityAddressPlanDraftSlice) => void; disabled?: boolean
}

const persistDefaults = (kinds: VanityPlanKind[], params: VanityPlanTypeParams): void => {
  try {
    window.localStorage.setItem(PLAN_DEFAULT_KINDS_STORAGE_KEY, JSON.stringify(kinds))
    window.localStorage.setItem(PLAN_DEFAULT_SETTINGS_STORAGE_KEY, JSON.stringify({ defaultKinds: kinds, params }))
  } catch { /* ignore */ }
}

export const VanityAddressPlanPanel = ({
  effectiveSpeed, attemptsCap = 50_000_000, planRunMode, onChangePlanRunMode,
  dropFulfilledPatterns, onChangeDropFulfilledPatterns, onApplyPatterns, onAppendPatterns, onStartPlanRun,
  draftPlan, draftSyncNonce = 0, onChangeDraftPlan, disabled = false,
}: VanityAddressPlanPanelProps): React.ReactElement => {
  const [addresses, setAddresses] = useState<string[]>(() => draftPlan?.addresses ?? [])
  const [configs, setConfigs] = useState<Record<string, AddressPlanItemConfig>>(() => draftPlan?.configs ?? {})
  const [defaultKinds, setDefaultKinds] = useState<VanityPlanKind[]>(() => draftPlan?.defaultKinds ?? [])
  const [defaultParams, setDefaultParams] = useState<VanityPlanTypeParams>(() => createDefaultPlanTypeParams())
  const [groupByAddress, setGroupByAddress] = useState<boolean>(() => Boolean(draftPlan?.groupByAddress))
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null)
  const [defaultsSavedNotice, setDefaultsSavedNotice] = useState<boolean>(false)
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<AddressPlanRowStatusFilter>('all')
  const [expandedAddresses, setExpandedAddresses] = useState<Set<string>>(() => new Set())
  const [selectedRowAddresses, setSelectedRowAddresses] = useState<Set<string>>(() => new Set())
  const [rowPage, setRowPage] = useState<number>(1)
  const lastSyncRef = useRef<number>(draftSyncNonce), suppressEmitRef = useRef<boolean>(false)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { allOptions: knownOwnWallets, totalBeforeListCount } = usePickableWallets({ evmOnly: true, includeSheet: false, sourceFilter: 'mongodb', open: false })
  const knownLabelByAddr = useMemo(() => new Map(knownOwnWallets.map((w) => [w.address.trim().toLowerCase(), w.label])), [knownOwnWallets])
  const planResult = useMemo(() => buildPlan(addresses, configs, { speed: effectiveSpeed, attemptsCap, allWallets: addresses, groupByAddress }), [addresses, configs, effectiveSpeed, attemptsCap, groupByAddress])
  const filterResult = useMemo(() => filterPlanAddresses(addresses, configs, searchQuery, statusFilter), [addresses, configs, searchQuery, statusFilter])
  const pageData = useMemo(() => paginatePlanAddresses(filterResult.filtered, rowPage, ADDRESS_PLAN_ROWS_PER_PAGE), [filterResult.filtered, rowPage])

  useEffect(() => () => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
  }, [])

  useEffect(() => {
    if (draftSyncNonce === lastSyncRef.current || !draftPlan) return
    lastSyncRef.current = draftSyncNonce; suppressEmitRef.current = true
    setAddresses(draftPlan.addresses); setConfigs(draftPlan.configs); setDefaultKinds(draftPlan.defaultKinds); setGroupByAddress(draftPlan.groupByAddress); setRowPage(1)
  }, [draftSyncNonce, draftPlan])

  useEffect(() => {
    try {
      const stored = parseStoredPlanDefaultSettings(window.localStorage.getItem(PLAN_DEFAULT_SETTINGS_STORAGE_KEY), window.localStorage.getItem(PLAN_DEFAULT_KINDS_STORAGE_KEY))
      if (!stored) return
      if (!draftPlan || draftPlan.defaultKinds.length === 0) setDefaultKinds(stored.defaultKinds)
      setDefaultParams(stored.params)
    } catch { /* ignore */ }
  }, [draftPlan])

  useEffect(() => {
    if (suppressEmitRef.current) { suppressEmitRef.current = false; return }
    onChangeDraftPlan?.({ addresses, configs, defaultKinds, groupByAddress })
  }, [addresses, configs, defaultKinds, groupByAddress, onChangeDraftPlan])

  const updateDefaultKinds = useCallback((next: VanityPlanKind[]): void => { setDefaultKinds(next); persistDefaults(next, defaultParams) }, [defaultParams])
  const updateDefaultParams = useCallback((next: VanityPlanTypeParams): void => { setDefaultParams(next); persistDefaults(defaultKinds, next) }, [defaultKinds])
  const handleSaveDefaults = useCallback((): void => {
    persistDefaults(defaultKinds, defaultParams)
    setDefaultsSavedNotice(true)
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    savedTimerRef.current = setTimeout(() => setDefaultsSavedNotice(false), 2000)
  }, [defaultKinds, defaultParams])

  const removeAddressAndConfig = useCallback((rawAddr: string): void => {
    const lower = rawAddr.trim().toLowerCase()
    setAddresses((prev) => prev.filter((x) => x.toLowerCase() !== lower))
    setConfigs((prev) => { if (!(lower in prev)) return prev; const rest = { ...prev }; delete rest[lower]; return rest })
    setExpandedAddresses((prev) => { if (!prev.has(lower)) return prev; const next = new Set(prev); next.delete(lower); return next })
    setSelectedRowAddresses((prev) => { if (!prev.has(lower)) return prev; const next = new Set(prev); next.delete(lower); return next })
  }, [])

  const handlePickWallet = (picked: PickableWalletOption): void => {
    const clean = picked.address.trim(), lower = clean.toLowerCase()
    if (addresses.some((a) => a.toLowerCase() === lower)) { removeAddressAndConfig(clean); return }
    setAddresses((prev) => [...prev, clean])
    setConfigs((prev) => ({ ...prev, [lower]: { ...createDefaultAddressPlanConfig(picked.label, defaultKinds), ...defaultParams } }))
  }
  const handleAddPastedAddresses = (validAddresses: readonly string[]): void => {
    if (validAddresses.length === 0) return
    const next = applyAddressesToPlanState({ addressesToAdd: validAddresses, prevAddresses: addresses, prevConfigs: configs, knownLabels: knownLabelByAddr, defaultKinds, defaultParams })
    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
  }
  const handleBulkSelectWallets = (pickedWallets: readonly PickableWalletOption[]): void => {
    if (pickedWallets.length === 0) return
    const labels = new Map(knownLabelByAddr)
    for (const w of pickedWallets) labels.set(w.address.trim().toLowerCase(), w.label)
    const next = applyAddressesToPlanState({ addressesToAdd: pickedWallets.map((w) => w.address), prevAddresses: addresses, prevConfigs: configs, knownLabels: labels, defaultKinds, defaultParams })
    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
  }

  const handleToggleRowExpanded = useCallback((addr: string): void => {
    const lower = addr.toLowerCase()
    setExpandedAddresses((prev) => { const next = new Set(prev); if (next.has(lower)) next.delete(lower); else next.add(lower); return next })
  }, [])
  const handleToggleRowSelected = useCallback((addr: string): void => {
    const lower = addr.toLowerCase()
    setSelectedRowAddresses((prev) => { const next = new Set(prev); if (next.has(lower)) next.delete(lower); else next.add(lower); return next })
  }, [])
  const handleChangeRowConfig = useCallback((a: string, next: AddressPlanItemConfig): void => {
    setConfigs((p) => ({ ...p, [a.toLowerCase()]: next }))
  }, [])

  const handleClearAllAddresses = (): void => { setAddresses([]); setConfigs({}); setExpandedAddresses(new Set()); setSelectedRowAddresses(new Set()); setSearchQuery(''); setStatusFilter('all'); setRowPage(1) }
  const handleRemoveFilteredAddresses = (toRemove: readonly string[]): void => {
    const next = removeAddressesFromPlanState({ addressesToRemove: toRemove, prevAddresses: addresses, prevConfigs: configs })
    setAddresses(next.nextAddresses); setConfigs(next.nextConfigs)
  }
  const flashNotice = (msg: string): void => {
    setAppliedNotice(msg)
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => setAppliedNotice(null), 3000)
  }
  const handleApplyKindsToAll = (): void => { setConfigs((prev) => applySettingsToConfigs(addresses, prev, defaultKinds, defaultParams)); flashNotice(`Applied types & params to ${addresses.length} address(es)`) }
  const handleApplyToCheckedRows = (): void => {
    const targets = addresses.filter((a) => selectedRowAddresses.has(a.toLowerCase()))
    if (targets.length === 0) return
    setConfigs((prev) => applySettingsToConfigs(targets, prev, defaultKinds, defaultParams)); flashNotice(`Applied types & params to ${targets.length} selected row(s)`)
  }
  const handleApplyToRows = (): void => { if (planResult.patterns.length === 0) return; onApplyPatterns(planResult.patterns, planResult.targetGroups); flashNotice(`Applied ${planResult.patterns.length} pattern(s) to rows`) }
  const handleAppendToRows = (): void => {
    if (!onAppendPatterns || planResult.patterns.length === 0) return
    const res = onAppendPatterns(planResult.patterns, planResult.targetGroups)
    flashNotice(res.addedCount > 0 ? `Appended ${res.addedCount} pattern(s) (${res.totalCount}/${MAX_PLAN_PATTERNS})` : res.capped ? `At ${MAX_PLAN_PATTERNS} pattern limit` : 'All plan patterns already in rows')
  }

  const hardest = planResult.combined.hardestPattern
  const defaultRowFallback = useMemo(() => createDefaultAddressPlanConfig(undefined, defaultKinds), [defaultKinds])

  return (
    <div className="p-3.5 rounded-lg border border-sky-500/30 bg-slate-950/70 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="flex flex-wrap items-center gap-2 min-h-[44px] min-w-0 pt-1 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded">
          {isCollapsed ? <ChevronRight className="w-4 h-4 text-sky-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" />}
          <h3 className="text-xs font-semibold text-slate-100 group-hover:text-sky-300 transition-colors">Address plan</h3>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums break-words min-w-0">
            MongoDB ({totalBeforeListCount}) · {addresses.length} selected · {planResult.cappedCount}/{MAX_PLAN_PATTERNS} patterns{isCollapsed && hardest ? ` · ETA ${hardest.feasibility.formattedTime}` : ''}
          </span>
        </button>
        <div className="flex flex-wrap items-start gap-2 w-full sm:w-auto min-w-0">
          <VanityAddressPlanPasteInput selectedAddresses={addresses} disabled={disabled} onAddAddresses={handleAddPastedAddresses} />
        </div>
      </div>

      {!isCollapsed && (
        <>
          <WalletPickerSection selectedAddresses={addresses} maxSelect={Number.isFinite(MAX_PLAN_ADDRESSES) ? MAX_PLAN_ADDRESSES : undefined} disabled={disabled} onToggleAddress={handlePickWallet} onBulkSelect={handleBulkSelectWallets} onRemoveAddresses={handleRemoveFilteredAddresses} onClearSelection={handleClearAllAddresses} />
          <VanityAddressPlanDefaultTypes
            defaultKinds={defaultKinds} defaultParams={defaultParams} selectedAddressCount={addresses.length}
            checkedRowCount={selectedRowAddresses.size} willCreateCount={planResult.cappedCount}
            skippedDuplicatesCount={planResult.droppedCount} defaultsSavedNotice={defaultsSavedNotice} disabled={disabled}
            onChangeDefaultKinds={updateDefaultKinds} onChangeDefaultParams={updateDefaultParams}
            onApplyToAllSelected={handleApplyKindsToAll} onApplyToCheckedRows={handleApplyToCheckedRows} onSaveAsDefaults={handleSaveDefaults}
          />
          {addresses.length === 0 ? (
            <p className="text-xs text-slate-400 font-mono py-1">Choose which type(s) to use above, then pick wallets from MongoDB or paste 0x address(es).</p>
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
                  <button type="button" onClick={() => { setSearchQuery(''); setStatusFilter('all'); setRowPage(1) }} className="min-h-[44px] px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-sky-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap">Clear filter</button>
                </div>
              ) : (
                <div className="rounded-md border border-slate-800 bg-slate-950/90 overflow-hidden">
                  <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-800/80">
                    {pageData.items.map((addr) => {
                      const lower = addr.toLowerCase()
                      return (
                        <VanityAddressPlanCard
                          key={lower} address={addr} config={configs[lower] ?? defaultRowFallback}
                          chipFeasibility={planResult.chipFeasibilityByAddress[lower]} slotAllocation={planResult.slotAllocationByAddress[lower]}
                          perAddressOdds={planResult.perAddressOddsByAddress[lower]} expanded={expandedAddresses.has(lower)}
                          selected={selectedRowAddresses.has(lower)} disabled={disabled}
                          onToggleExpanded={handleToggleRowExpanded} onToggleSelected={handleToggleRowSelected}
                          onChangeConfig={handleChangeRowConfig} onRemoveAddress={removeAddressAndConfig}
                        />
                      )
                    })}
                  </div>
                  {pageData.totalPages > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-slate-800 bg-slate-900/70 text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Showing {pageData.startIndex + 1}–{pageData.startIndex + pageData.items.length} of {filterResult.filtered.length}</span>
                      <div className="flex items-center gap-1.5">
                        <button type="button" disabled={pageData.currentPage <= 1} onClick={() => setRowPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 min-h-[44px] px-2.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><ChevronLeft className="w-3 h-3" /><span>Prev</span></button>
                        <span className="text-sky-300 px-1.5">Page {pageData.currentPage}/{pageData.totalPages}</span>
                        <button type="button" disabled={pageData.currentPage >= pageData.totalPages} onClick={() => setRowPage((p) => Math.min(pageData.totalPages, p + 1))} className="inline-flex items-center gap-1 min-h-[44px] px-2.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"><span>Next</span><ChevronRight className="w-3 h-3" /></button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <VanityPlanFooter
            planResult={planResult} planRunMode={planRunMode} dropFulfilledPatterns={dropFulfilledPatterns}
            groupByAddress={groupByAddress} appliedNotice={appliedNotice} hasAppend={Boolean(onAppendPatterns)} disabled={disabled}
            onChangePlanRunMode={onChangePlanRunMode} onChangeDropFulfilledPatterns={onChangeDropFulfilledPatterns}
            onChangeGroupByAddress={setGroupByAddress} onApplyToRows={handleApplyToRows} onAppendToRows={handleAppendToRows}
            onStartPlanRun={() => onStartPlanRun(planResult.patterns, planRunMode, dropFulfilledPatterns, planResult.targetGroups)}
          />
        </>
      )}
    </div>
  )
}
