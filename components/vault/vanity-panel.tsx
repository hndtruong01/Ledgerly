// components/vault/vanity-panel.tsx — 4-Tab Vanity generator (Search, Quick Start, Presets & History, Diagnostics) with collapsible live activity log and 4Hz throttled UI updates
'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { LowSpecialnessAutoSavePauseModal, StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { VanityActivityLog } from '@/components/vault/vanity-activity-log'
import { VanityAddressPlanPanel, type VanityAddressPlanDraftSlice } from '@/components/vault/vanity-address-plan-panel'
import { VanityBase58Panel } from '@/components/vault/vanity-base58-panel'
import { VanityLinkBar } from '@/components/vault/vanity-link-bar'
import { VanityPatternList } from '@/components/vault/vanity-pattern-list'
import { VanityResultsList, type VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { VanitySafeguardsBar } from '@/components/vault/vanity-safeguards-bar'
import { VanitySearchHeader } from '@/components/vault/vanity-search-header'
import { VanitySecondaryPanels } from '@/components/vault/vanity-secondary-panels'
import { VanitySectionTabs, type VanitySectionTab } from '@/components/vault/vanity-section-tabs'
import { VanitySeedControls, type VanitySecretGenerationMode } from '@/components/vault/vanity-seed-controls'
import { VanityStatsCard } from '@/components/vault/vanity-stats-card'
import { VanityStickyDock, type VanityJumpSectionId } from '@/components/vault/vanity-sticky-dock'
import { useVanityDraft } from '@/hooks/use-vanity-draft'
import { useVanityAutostart } from '@/components/vault/use-vanity-autostart'
import { useVanityAutoSave } from '@/components/vault/use-vanity-auto-save'
import { useVanitySharedPlan } from '@/components/vault/use-vanity-shared-plan'
import { useVanityWorkerLog } from '@/components/vault/use-vanity-worker-log'
import { setVanityRunActive } from '@/lib/app-runtime-guard'
import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, readCurrentHeapUsageMb, readRollingBufferCap, VANITY_AUTO_SAVE_KEY, writeStoredPref } from '@/lib/autostart-manager'
import { saveMeasuredVanitySpeed } from '@/lib/address-traits/speed-store'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { readStorageManagementConfig } from '@/lib/storage-management'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { addPatternToVanityList, compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatProbabilityReadout, getDefaultWorkerCount, MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPerPatternCounters, type VanityStopMode, type VanityStopReason, type VanityTargetGroup } from '@/lib/vanity'
import type { VanityDraftState } from '@/lib/vanity-draft-store'
import { mergePlanPatternsIntoRows, type VanityPlanRunMode } from '@/lib/vanity-plan'
import { runVanityBenchmark } from '@/lib/vanity-pool'
import { runVanitySeedBenchmark } from '@/lib/vanity-seed-pool'
import { startVanityPool } from '@/lib/vanity-runner'
import { getAddressesPerSeedForScanMode, type VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { clearInProgressVanityRun, loadVanityHistory, loadVanityPresets, saveInProgressVanityRun, saveVanityHistory, saveVanityPresets, type SavedVanityPreset, type VanityRunHistoryEntry, type VanitySyncStatus } from '@/lib/vanity-presets'
import { clearWorkingVanityState, createDefaultVanityPatterns, VANITY_DEFAULT_CHAIN_MODE, VANITY_DEFAULT_DROP_FULFILLED, VANITY_DEFAULT_GENERATION_MODE, VANITY_DEFAULT_HIST_SORT_PARAM, VANITY_DEFAULT_MAX_ATTEMPTS_CAP, VANITY_DEFAULT_MAX_RUN_MINUTES, VANITY_DEFAULT_PLAN_RUN_MODE, VANITY_DEFAULT_SEED_SCAN_MODE, VANITY_DEFAULT_SEED_WORD_COUNT, VANITY_DEFAULT_SORT_PARAM, VANITY_DEFAULT_STOP_MODE, VANITY_DEFAULT_TARGET_MATCHES, VANITY_DEFAULT_TARGET_SECONDS, type VanitySeedWordCount } from '@/lib/vanity-reset'
import { hydrateAndSyncVanityPersistence, writeThroughClearRuns, writeThroughClearVanityMatches, writeThroughCreatePresetResult, writeThroughDeletePreset, writeThroughDeleteRun, writeThroughRecordRun, writeThroughRenamePreset } from '@/lib/vanity-sync'
import { getLiveLogThrottleInterval, isPerformanceModeActive } from '@/lib/vanity-perf-mode'
type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'; export type { VanitySectionTab }
const DEFAULT_BASELINE_SPEED = 45000, DEFAULT_SEED_BASELINE_MAIN = 400
const EMPTY_PLAN_SLICE: VanityAddressPlanDraftSlice = { addresses: [], configs: {}, defaultKinds: [], groupByAddress: false }
export const VanityPanel = (): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<VanitySectionTab>('search'), [chainMode, setChainMode] = useState<'evm' | 'base58'>(VANITY_DEFAULT_CHAIN_MODE), [funnelNotice, setFunnelNotice] = useState<string | null>(null)
  const [patterns, setPatterns] = useState<VanityPatternInput[]>(createDefaultVanityPatterns), [targetGroups, setTargetGroups] = useState<VanityTargetGroup[]>([])
  const [planRunMode, setPlanRunMode] = useState<VanityPlanRunMode>(VANITY_DEFAULT_PLAN_RUN_MODE), [dropFulfilledPatterns, setDropFulfilledPatterns] = useState<boolean>(VANITY_DEFAULT_DROP_FULFILLED)
  const [generationMode, setGenerationMode] = useState<VanitySecretGenerationMode>(VANITY_DEFAULT_GENERATION_MODE), [seedScanMode, setSeedScanMode] = useState<VanitySeedScanMode>(VANITY_DEFAULT_SEED_SCAN_MODE), [seedWordCount, setSeedWordCount] = useState<VanitySeedWordCount>(VANITY_DEFAULT_SEED_WORD_COUNT)
  const [workerCount, setWorkerCount] = useState<number>(4), [stopMode, setStopMode] = useState<VanityStopMode>(VANITY_DEFAULT_STOP_MODE)
  const [targetMatches, setTargetMatches] = useState<number>(VANITY_DEFAULT_TARGET_MATCHES), [targetSeconds, setTargetSeconds] = useState<number>(VANITY_DEFAULT_TARGET_SECONDS), [maxRunMinutes, setMaxRunMinutes] = useState<number>(VANITY_DEFAULT_MAX_RUN_MINUTES), [maxAttemptsCap, setMaxAttemptsCap] = useState<number>(VANITY_DEFAULT_MAX_ATTEMPTS_CAP)
  const [confirmedOver24h, setConfirmedOver24h] = useState<boolean>(false), [hasPendingChanges, setHasPendingChanges] = useState<boolean>(false)
  const [presets, setPresets] = useState<SavedVanityPreset[]>([]), [history, setHistory] = useState<VanityRunHistoryEntry[]>([])
  const [vanitySyncState, setVanitySyncState] = useState<VanitySyncStatus>('syncing'), [syncNotice, setSyncNotice] = useState<string | null>(null), [measuredSpeed, setMeasuredSpeed] = useState<number>(0), [isBenchmarking, setIsBenchmarking] = useState<boolean>(true)
  const [status, setStatus] = useState<GeneratorStatus>('idle'), [stopReason, setStopReason] = useState<VanityStopReason | null>(null), [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0), [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0), [results, setResults] = useState<VanityMatchEntry[]>([])
  const [patternStats, setPatternStats] = useState<VanityPerPatternCounters>({})
  const [autoSaveMatches, setAutoSaveMatches] = useState<boolean>(false), [autoSaveCapped, setAutoSaveCapped] = useState<boolean>(false), [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null), [confirmedSavesCount, setConfirmedSavesCount] = useState<number>(0)
  const [lowSpecialnessModalOpen, setLowSpecialnessModalOpen] = useState<boolean>(false), [lowSpecialnessCount, setLowSpecialnessCount] = useState<number>(0)
  const [sortParam, setSortParam] = useState<string>(VANITY_DEFAULT_SORT_PARAM), [histSortParam, setHistSortParam] = useState<string>(VANITY_DEFAULT_HIST_SORT_PARAM), [base58Running, setBase58Running] = useState<boolean>(false), [resetNonce, setResetNonce] = useState<number>(0)
  const [planSlice, setPlanSlice] = useState<VanityAddressPlanDraftSlice>(EMPTY_PLAN_SLICE), [planSyncNonce, setPlanSyncNonce] = useState<number>(0)
  const [activeJumpSection, setActiveJumpSection] = useState<VanityJumpSectionId>('plan')
  const planSectionRef = useRef<HTMLDivElement | null>(null), patternsSectionRef = useRef<HTMLDivElement | null>(null), statsSectionRef = useRef<HTMLDivElement | null>(null), controlsSectionRef = useRef<HTMLDivElement | null>(null), resultsSectionRef = useRef<HTMLDivElement | null>(null)
  const workerLog = useVanityWorkerLog(workerCount, generationMode, isPerformanceModeActive(patterns.length))
  const sharedPlan = useVanitySharedPlan((plan) => {
    setPatterns(plan.patterns); setTargetGroups(plan.targetGroups); setWorkerCount(plan.options.workerCount); setStopMode(plan.options.stopMode); setTargetMatches(plan.options.targetMatches); setTargetSeconds(plan.options.targetSeconds); setMaxRunMinutes(plan.options.maxRunMinutes); setMaxAttemptsCap(plan.options.maxAttemptsCap); setGenerationMode(plan.options.generationMode); setSeedScanMode(plan.options.seedScanMode); setSeedWordCount(plan.options.seedWordCount); setPlanRunMode(plan.options.planRunMode); setDropFulfilledPatterns(plan.options.dropFulfilledPatterns); autoSaveMatchesRef.current = plan.options.autoSaveMatches; setAutoSaveMatches(plan.options.autoSaveMatches); if (plan.options.sort) setSortParam(plan.options.sort); if (plan.options.histSort) setHistSortParam(plan.options.histSort)
  })
  const autostart = useVanityAutostart({ waitForPlanLoad: sharedPlan.isLoading, planLoadFailed: Boolean(sharedPlan.error) })
  const poolRef = useRef<{ stop: () => void } | null>(null), benchRef = useRef<{ cancel: () => void } | null>(null)
  const patternStatsRef = useRef<VanityPerPatternCounters>({}), lastProgressFlushMsRef = useRef<number>(0)
  const seenMatchesRef = useRef<Set<string>>(new Set()), activeRunRef = useRef<Omit<VanityRunHistoryEntry, 'stopReason' | 'interrupted'> | null>(null)
  const autoSaveMatchesRef = useRef<boolean>(autoSaveMatches), autoSaveQueueRef = useRef<AutoSaveQueueManager>(new AutoSaveQueueManager(10_000)), wakeLockReleaseRef = useRef<(() => void) | null>(null), bufferCapRef = useRef<number>(DEFAULT_ROLLING_BUFFER_CAP)
  const lowSpecCountRef = useRef<number>(0), lowSpecConfirmedRef = useRef<boolean>(false), statusRef = useRef<GeneratorStatus>(status)
  const latestPatternsRef = useRef<VanityPatternInput[]>(patterns), latestTargetGroupsRef = useRef<VanityTargetGroup[]>(targetGroups)
  useEffect(() => { autoSaveMatchesRef.current = autoSaveMatches; statusRef.current = status; latestPatternsRef.current = patterns; latestTargetGroupsRef.current = targetGroups }, [autoSaveMatches, status, patterns, targetGroups])
  useEffect(() => { setVanityRunActive('panel', status === 'running' || base58Running) }, [status, base58Running])
  const draftAddressPlan = useMemo(() => ({ ...planSlice, planRunMode, dropFulfilledPatterns }), [planSlice, planRunMode, dropFulfilledPatterns])
  const draftOptions = useMemo(() => ({ chainMode, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, generationMode, seedScanMode, seedWordCount, sort: sortParam, histSort: histSortParam }), [chainMode, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, generationMode, seedScanMode, seedWordCount, sortParam, histSortParam])
  const applyFullDraft = useCallback((d: VanityDraftState): void => {
    setPatterns(d.patterns); setTargetGroups(d.targetGroups); latestPatternsRef.current = d.patterns; latestTargetGroupsRef.current = d.targetGroups
    setPlanSlice({ addresses: d.addressPlan.addresses, configs: d.addressPlan.configs, defaultKinds: d.addressPlan.defaultKinds, groupByAddress: d.addressPlan.groupByAddress }); setPlanSyncNonce((n) => n + 1)
    setPlanRunMode(d.addressPlan.planRunMode); setDropFulfilledPatterns(d.addressPlan.dropFulfilledPatterns); setChainMode(d.options.chainMode); setWorkerCount(d.options.workerCount); setStopMode(d.options.stopMode)
    setTargetMatches(d.options.targetMatches); setTargetSeconds(d.options.targetSeconds); setMaxRunMinutes(d.options.maxRunMinutes); setMaxAttemptsCap(d.options.maxAttemptsCap); setAutoSaveMatches(d.options.autoSaveMatches); autoSaveMatchesRef.current = d.options.autoSaveMatches
    setGenerationMode(d.options.generationMode); setSeedScanMode(d.options.seedScanMode); setSeedWordCount(d.options.seedWordCount); if (d.options.sort) setSortParam(d.options.sort); if (d.options.histSort) setHistSortParam(d.options.histSort)
  }, [])
  const draftStore = useVanityDraft({ patterns, targetGroups, addressPlan: draftAddressPlan, options: draftOptions, onHydrateDraft: applyFullDraft })
  const markEditedDuringRun = useCallback((): void => { if (statusRef.current === 'running') setHasPendingChanges(true) }, [])
  const spawnWorker = useCallback(() => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }), [])
  const spawnSeedWorker = useCallback(() => new Worker(new URL('@/lib/vanity-seed-worker.ts', import.meta.url), { type: 'module' }), [])
  const runMongoSync = useCallback(async (pushLocalPresets: boolean = false): Promise<boolean> => {
    setVanitySyncState('syncing'); const res = await hydrateAndSyncVanityPersistence({ pushLocalPresets })
    setPresets(res.presets); setHistory(res.runs); if (res.matches.length > 0) setResults((prev) => { const seen = new Set(prev.map((m) => m.address.toLowerCase())); return [...prev, ...res.matches.filter((m) => !seen.has(m.address.toLowerCase()))] }); setVanitySyncState(res.syncState); return res.syncState === 'synced'
  }, [])
  useEffect(() => {
    let active = true
    setPresets(loadVanityPresets()); setHistory(loadVanityHistory()); bufferCapRef.current = readRollingBufferCap()
    void hydrateAndSyncVanityPersistence().then((res) => { if (active) { setPresets(res.presets); setHistory(res.runs); if (res.matches.length > 0) setResults((prev) => { const seen = new Set(prev.map((m) => m.address.toLowerCase())); return [...prev, ...res.matches.filter((m) => !seen.has(m.address.toLowerCase()))] }); setVanitySyncState(res.syncState) } })
    return () => { active = false }
  }, [])
  const autoSave = useVanityAutoSave({ autoSaveMatchesRef, autoSaveQueueRef, bufferCapRef, lowSpecCountRef, lowSpecConfirmedRef, setResults, setHistory, setBulkProgress, setConfirmedSavesCount, setLowSpecialnessCount, setLowSpecialnessModalOpen, setAutoSaveCapped })
  const handleToggleAutoSave = (val: boolean): void => { autoSaveMatchesRef.current = val; setAutoSaveMatches(val); writeStoredPref(VANITY_AUTO_SAVE_KEY, val); autoSave.onAutoSaveToggled(val) }
  const applyPatternsChange = useCallback((updater: VanityPatternInput[] | ((prev: VanityPatternInput[]) => VanityPatternInput[]), nextGroups?: VanityTargetGroup[]): void => { setConfirmedOver24h(false); markEditedDuringRun(); setPatterns(updater); if (nextGroups !== undefined) setTargetGroups(nextGroups) }, [markEditedDuringRun])
  const showFunnelToSearch = useCallback((msg: string): void => { setChainMode('evm'); setActiveTab('search'); setFunnelNotice(msg); setTimeout(() => setFunnelNotice((cur) => (cur === msg ? null : cur)), 4000) }, [])
  const handleAddPatternAndSwitch = useCallback((entry: VanityPatternInput, description: string): void => { applyPatternsChange((prev) => addPatternToVanityList(prev, entry)); showFunnelToSearch(description) }, [applyPatternsChange, showFunnelToSearch])
  const handleRunBenchmark = useCallback((): void => {
    if (statusRef.current === 'running') return
    benchRef.current?.cancel(); setIsBenchmarking(true)
    const onUp = (r: number): void => { if (r > 0) setMeasuredSpeed(r) }, onDone = (s: number): void => { setMeasuredSpeed(s); setIsBenchmarking(false); benchRef.current = null; if (s > 0 && generationMode === 'raw-key') saveMeasuredVanitySpeed(s, 'measured-benchmark') }
    benchRef.current = generationMode === 'seed-12'
      ? runVanitySeedBenchmark({ workerCount, scanMode: seedScanMode, wordCount: seedWordCount, durationMs: 3000, spawnWorker: spawnSeedWorker, onUpdate: onUp, onComplete: onDone })
      : runVanityBenchmark({ workerCount, durationMs: 3000, spawnWorker, onUpdate: onUp, onComplete: onDone })
  }, [generationMode, seedScanMode, seedWordCount, workerCount, spawnWorker, spawnSeedWorker])
  useEffect(() => { handleRunBenchmark(); return () => { benchRef.current?.cancel(); benchRef.current = null } }, [handleRunBenchmark])
  const handleStopAll = useCallback((): void => {
    statusRef.current = 'stopped'; wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; setHasPendingChanges(false)
    benchRef.current?.cancel(); benchRef.current = null; setIsBenchmarking(false); poolRef.current?.stop(); poolRef.current = null
    workerLog.stopRunLog(); void autoSave.flushAll()
  }, [autoSave, workerLog])
  const handleStopAllRef = useRef<() => void>(handleStopAll); handleStopAllRef.current = handleStopAll
  useEffect(() => {
    const flush = (): void => { void draftStore.flushNow(); void autoSave.flushAll() }
    window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush(); handleStopAllRef.current(); setVanityRunActive('panel', false) }
  }, [autoSave.flushAll, draftStore.flushNow])
  useEffect(() => {
    if (activeTab !== 'search' || chainMode !== 'evm' || typeof IntersectionObserver === 'undefined') return
    const entries: Array<[VanityJumpSectionId, HTMLDivElement | null]> = [['plan', planSectionRef.current], ['patterns', patternsSectionRef.current], ['stats', statsSectionRef.current], ['controls', controlsSectionRef.current], ['results', resultsSectionRef.current]]
    const elToId = new Map<Element, VanityJumpSectionId>()
    const observer = new IntersectionObserver((obsEntries) => {
      const visible = obsEntries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible.length > 0) { const id = elToId.get(visible[0].target); if (id) setActiveJumpSection(id) }
    }, { rootMargin: '-10% 0px -65% 0px', threshold: 0 })
    for (const [id, el] of entries) { if (el) { elToId.set(el, id); observer.observe(el) } }
    return () => observer.disconnect()
  }, [activeTab, chainMode])
  const handleJumpToSection = useCallback((section: VanityJumpSectionId): void => {
    const map: Record<VanityJumpSectionId, HTMLDivElement | null> = { plan: planSectionRef.current, patterns: patternsSectionRef.current, stats: statsSectionRef.current, controls: controlsSectionRef.current, results: resultsSectionRef.current }
    const target = map[section]
    if (!target) return
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    setActiveJumpSection(section)
  }, [])
  const handleJumpToFound = useCallback((): void => {
    const el = typeof document !== 'undefined' ? (document.getElementById('vanity-found-section') ?? patternsSectionRef.current) : patternsSectionRef.current
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    setActiveJumpSection('patterns')
  }, [])
  const validation = useMemo(() => compileVanityConfig({ patterns, targetGroups }), [patterns, targetGroups])
  const baselineSeedSpeed = DEFAULT_SEED_BASELINE_MAIN * getAddressesPerSeedForScanMode(seedScanMode) * workerCount
  const measuredModeSpeed = measuredSpeed > 0 ? measuredSpeed : (generationMode === 'seed-12' ? baselineSeedSpeed : DEFAULT_BASELINE_SPEED * workerCount)
  const expectedAttempts = validation.combinedExpectedAttempts, effectiveSpeed = attemptsPerSecond > 0 ? attemptsPerSecond : measuredModeSpeed
  const meanSeconds = expectedAttempts / Math.max(1, measuredModeSpeed), medianSeconds = meanSeconds * 0.693
  const over9Pos = validation.maxHexChars > 9, exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS || over9Pos, exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS && !over9Pos, startBlocked = (exceeds30d && !confirmedOver24h) || (exceeds24h && !confirmedOver24h)
  const probReadout = useMemo(() => formatProbabilityReadout(attempts, expectedAttempts), [attempts, expectedAttempts]), expectedMatches = attempts / Math.max(1, expectedAttempts)
  const shareState = useMemo(() => ({ patterns, targetGroups, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, generationMode, seedScanMode, seedWordCount, planRunMode, dropFulfilledPatterns, sort: sortParam, histSort: histSortParam }), [patterns, targetGroups, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, generationMode, seedScanMode, seedWordCount, planRunMode, dropFulfilledPatterns, sortParam, histSortParam])
  const handleCreatePreset = async (preset: SavedVanityPreset): Promise<void> => {
    if (preset.patterns.length === 0) { setSyncNotice('Add or apply at least 1 pattern first'); setTimeout(() => setSyncNotice(null), 4000); return }
    setPresets((prev) => saveVanityPresets([preset, ...prev.filter((p) => p.id !== preset.id)]))
    setVanitySyncState('syncing'); setSyncNotice('Saving…'); const res = await writeThroughCreatePresetResult(preset); setVanitySyncState(res.ok ? 'synced' : 'offline'); setSyncNotice(res.ok ? `Saved "${preset.name}"` : `Saved locally (${res.error ?? 'MongoDB offline'})`); setTimeout(() => setSyncNotice(null), 4000)
  }

  const handleStart = (bypassConfirm: boolean = false, overridePatterns?: VanityPatternInput[], overrideRunMode?: VanityPlanRunMode, overrideDrop?: boolean, overrideGroups?: VanityTargetGroup[], overrideSeed?: { generationMode?: VanitySecretGenerationMode; seedScanMode?: VanitySeedScanMode; seedWordCount?: VanitySeedWordCount }): void => {
    const activePatterns = overridePatterns ?? patterns, activeGroups = overrideGroups ?? targetGroups, activeValidation = overridePatterns || overrideGroups ? compileVanityConfig({ patterns: activePatterns, targetGroups: activeGroups }) : validation
    const effectiveGen = overrideSeed?.generationMode ?? generationMode, effectiveScan = overrideSeed?.seedScanMode ?? seedScanMode, effectiveWc = overrideSeed?.seedWordCount ?? seedWordCount
    const activeExpected = activeValidation.combinedExpectedAttempts, activeMeanSec = activeExpected / Math.max(1, measuredModeSpeed)
    const activeOver9 = activeValidation.maxHexChars > 9, activeExceeds24h = activeMeanSec > CONFIRM_EXPECTED_SECONDS || activeOver9, activeExceeds30d = activeMeanSec > MAX_ALLOWED_EXPECTED_SECONDS && !activeOver9, activeBlocked = (activeExceeds30d || activeExceeds24h) && !confirmedOver24h
    if (overridePatterns || overrideGroups) applyPatternsChange(activePatterns, activeGroups)
    if (!activeValidation.valid || (activeOver9 && !confirmedOver24h) || (!bypassConfirm && activeBlocked)) return
    if (bypassConfirm && activeExceeds24h) setConfirmedOver24h(true)
    bufferCapRef.current = readRollingBufferCap()
    handleStopAll(); statusRef.current = 'running'; seenMatchesRef.current.clear(); patternStatsRef.current = {}; lastProgressFlushMsRef.current = 0; autoSaveQueueRef.current.resetRun(); autoSave.resetAutoSaveRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false
    workerLog.startRunLog(workerCount, effectiveGen)
    setHasPendingChanges(false); setConfirmedSavesCount(0); setErrorMessage(null); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setPatternStats({}); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0); setBulkProgress(null); setStatus('running')
    void acquireWakeLock().then((rel) => { wakeLockReleaseRef.current = rel })
    const summaryText = activeValidation.compiledPatterns.map((c) => (c.customLabel ? `${c.customLabel} (${c.label})` : c.label)).join(' | ')
    const baseRun = { id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: nowVietnamIsoString(), patterns: [...activePatterns], ...(activeGroups.length > 0 ? { targetGroups: [...activeGroups] } : {}), patternSummary: summaryText, mode: effectiveGen === 'seed-12' ? 'seed' : Array.from(new Set(activeValidation.compiledPatterns.map((c) => c.mode))).join(', '), generationMode: effectiveGen, seedScanMode: effectiveScan, ...(effectiveGen === 'seed-12' ? { seedWordCount: effectiveWc } : {}), workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, attempts: 0, durationMs: 0, speed: effectiveSpeed, matchCount: 0 }
    activeRunRef.current = baseRun; saveInProgressVanityRun(baseRun)
    poolRef.current = startVanityPool({
      generationMode: effectiveGen, seedScanMode: effectiveScan, seedWordCount: effectiveWc, patterns: activeValidation.compiledPatterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap,
      planRunMode: overrideRunMode ?? planRunMode, dropFulfilledPatterns: overrideDrop ?? dropFulfilledPatterns, spawnWorker, spawnSeedWorker, runId: baseRun.id,
      onProgress: (total, rate, elapsed, stats) => {
        const cap = bufferCapRef.current, guardMb = computeMemoryGuardThresholdMb(cap), heapMb = readCurrentHeapUsageMb()
        if (heapMb !== null && heapMb >= guardMb) { handleStopAll(); setErrorMessage(`Memory guard triggered (${heapMb} MB >= ${guardMb} MB threshold).`); setStatus('stopped'); return }
        if (activeRunRef.current) { activeRunRef.current = { ...activeRunRef.current, attempts: total, durationMs: elapsed, speed: rate || effectiveSpeed, matchCount: seenMatchesRef.current.size }; saveInProgressVanityRun(activeRunRef.current) }
        if (stats) patternStatsRef.current = stats.perPatternStats
        workerLog.pushProgressStats(total, rate, elapsed, stats)
        const nowMs = performance.now(), uiInterval = getLiveLogThrottleInterval(isPerformanceModeActive(latestPatternsRef.current.length))
        if (nowMs - lastProgressFlushMsRef.current >= uiInterval) { lastProgressFlushMsRef.current = nowMs; setAttempts(total); setAttemptsPerSecond(rate); setElapsedMs(elapsed) }
      },
      onSample: (sample, wSpeed, stats, workerIdx) => {
        patternStatsRef.current = stats.perPatternStats
        workerLog.pushSampleEvent(sample, wSpeed, stats, workerIdx)
      },
      onMatch: (matchEntry) => {
        const keyLower = matchEntry.address.toLowerCase(); if (seenMatchesRef.current.has(keyLower)) return
        seenMatchesRef.current.add(keyLower); setAttempts(matchEntry.attempts); setElapsedMs(matchEntry.elapsedMs)
        workerLog.pushMatchEvent(matchEntry)
        autoSave.enqueueDiscoveredMatch(matchEntry, baseRun.id)
      },
      onStopped: (total, elapsed, reason) => {
        wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; activeRunRef.current = null; clearInProgressVanityRun(); setHasPendingChanges(false); void autoSave.flushAll(); workerLog.stopRunLog()
        setAttempts(total); setElapsedMs(elapsed); setPatternStats({ ...patternStatsRef.current }); setStopReason(reason); setStatus('stopped')
        const entry: VanityRunHistoryEntry = { ...baseRun, source: 'vanity', attempts: total, durationMs: elapsed, speed: elapsed > 0 ? Math.round((total / elapsed) * 1000) : effectiveSpeed, stopReason: reason, interrupted: false, matchCount: seenMatchesRef.current.size, savedCount: autoSaveQueueRef.current.getSavedCount() }
        if (entry.speed > 0 && generationMode === 'raw-key') saveMeasuredVanitySpeed(entry.speed, 'recent-run'); setHistory((prev) => saveVanityHistory([entry, ...prev.filter((r) => r.id !== entry.id)])); void writeThroughRecordRun(entry).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline'))
      },
      onError: (msg) => { wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; setHasPendingChanges(false); workerLog.stopRunLog(); setErrorMessage(msg); setStatus('error') },
    })
  }
  const handleResetToNewPattern = (): void => {
    if (base58Running) return
    draftStore.clearDraftOnly(); clearWorkingVanityState(); clearInProgressVanityRun(); handleStopAll(); sharedPlan.dismiss(); activeRunRef.current = null; seenMatchesRef.current.clear(); patternStatsRef.current = {}; workerLog.clearLog(); autoSaveQueueRef.current.resetRun(); autoSave.resetAutoSaveRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false
    const cleanPats: VanityPatternInput[] = []; latestPatternsRef.current = cleanPats; latestTargetGroupsRef.current = []
    setPlanSlice(EMPTY_PLAN_SLICE); setPlanSyncNonce((n) => n + 1)
    autoSaveMatchesRef.current = false; setAutoSaveMatches(false); writeStoredPref(VANITY_AUTO_SAVE_KEY, false); autoSave.onAutoSaveToggled(false)
    setActiveTab('search'); setChainMode(VANITY_DEFAULT_CHAIN_MODE); setPatterns(cleanPats); setTargetGroups([]); setResults([]); setConfirmedSavesCount(0); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0)
    setPlanRunMode(VANITY_DEFAULT_PLAN_RUN_MODE); setDropFulfilledPatterns(VANITY_DEFAULT_DROP_FULFILLED); setGenerationMode(VANITY_DEFAULT_GENERATION_MODE); setSeedScanMode(VANITY_DEFAULT_SEED_SCAN_MODE); setSeedWordCount(VANITY_DEFAULT_SEED_WORD_COUNT)
    setWorkerCount(getDefaultWorkerCount()); setStopMode(VANITY_DEFAULT_STOP_MODE); setTargetMatches(VANITY_DEFAULT_TARGET_MATCHES); setTargetSeconds(VANITY_DEFAULT_TARGET_SECONDS); setMaxRunMinutes(VANITY_DEFAULT_MAX_RUN_MINUTES); setMaxAttemptsCap(VANITY_DEFAULT_MAX_ATTEMPTS_CAP)
    setConfirmedOver24h(false); setHasPendingChanges(false); setSortParam(VANITY_DEFAULT_SORT_PARAM); setHistSortParam(VANITY_DEFAULT_HIST_SORT_PARAM); setErrorMessage(null); setStopReason(null)
    setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setPatternStats({}); setBulkProgress(null); setStatus('idle'); setResetNonce((n) => n + 1); showFunnelToSearch('New run ready — cleared working draft, patterns, Address plan, counters, logs & on-screen results (saved Vault wallets & plans kept)')
  }
  const handleResetCounters = (): void => { handleStopAll(); seenMatchesRef.current.clear(); setStopReason(null); setAttempts(0); setElapsedMs(0); setBulkProgress(null); setStatus('idle') }
  const handleStartRef = useRef(handleStart); handleStartRef.current = handleStart
  const confirmedOver24hRef = useRef<boolean>(confirmedOver24h); confirmedOver24hRef.current = confirmedOver24h
  const handleChangePatternRow = useCallback((idx: number, next: VanityPatternInput): void => applyPatternsChange((prev) => prev.map((item, i) => (i === idx ? next : item))), [applyPatternsChange])
  const handleAddPatternRow = useCallback((): void => applyPatternsChange((prev) => (prev.length < MAX_VANITY_PATTERNS ? [...prev, { id: `pat-${Date.now()}-${prev.length}`, mode: 'prefix', prefix: '', suffix: '' }] : prev)), [applyPatternsChange])
  const handleRemovePatternRow = useCallback((idx: number): void => applyPatternsChange((prev) => prev.filter((_, i) => i !== idx)), [applyPatternsChange])
  const handleUpdateTargetGroupsList = useCallback((nextPats: VanityPatternInput[], nextGroups: VanityTargetGroup[]): void => applyPatternsChange(nextPats, nextGroups), [applyPatternsChange])
  const handleStartSingleList = useCallback((nextPats: VanityPatternInput[]): void => handleStartRef.current(confirmedOver24hRef.current, nextPats, undefined, undefined, []), [])
  const handleStartCurrentList = useCallback((): void => handleStartRef.current(false), [])
  return (
    <div className="space-y-4 overflow-x-clip">
      <StorageLimitBanner />
      <LowSpecialnessAutoSavePauseModal open={lowSpecialnessModalOpen} lowSpecialnessCount={lowSpecialnessCount} thresholdCount={readStorageManagementConfig().autoSaveLowSpecialnessLimit} specialnessCutoff={readStorageManagementConfig().cleanupSpecialnessThreshold} onContinueAutoSave={() => { lowSpecConfirmedRef.current = true; setLowSpecialnessModalOpen(false); setAutoSaveCapped(false) }} onDisableAutoSave={() => { handleToggleAutoSave(false); setLowSpecialnessModalOpen(false) }} />
      <AutostartCountdownBanner isAutostartRequested={autostart.requested} delaySeconds={autostart.delay} isAllowed={autostart.allowed} isCheckingAuth={autostart.isCheckingAuth} isRunning={status === 'running'} onStartNow={() => handleStart(true)} onCancel={autostart.cancel} />
      <VanityLinkBar mode={chainMode === 'base58' ? 'banner' : 'both'} sharedPlan={sharedPlan} pauseUrlSync={chainMode === 'base58' || autostart.requested || autostart.isCheckingAuth || sharedPlan.isLoading} shareState={shareState} savedPresets={presets} onApplyParsedUrl={(p) => { if (p.patterns?.length) applyPatternsChange(p.patterns); if (p.workers) setWorkerCount(p.workers); if (p.stop) setStopMode(p.stop); if (p.n) setTargetMatches(p.n); if (p.secs) setTargetSeconds(p.secs); if (p.t) setMaxRunMinutes(p.t); if (p.max !== undefined) setMaxAttemptsCap(p.max); if (p.gen) setGenerationMode(p.gen); if (p.scan) setSeedScanMode(p.scan); if (p.wc) setSeedWordCount(p.wc); if (p.sort) setSortParam(p.sort); if (p.histSort) setHistSortParam(p.histSort) }} />
      <BulkSaveProgressBar progress={bulkProgress} label="Vanity Auto-Save Bulk Sync" />
      <VanitySearchHeader chainMode={chainMode} onChangeChainMode={(m) => { setChainMode(m); if (m === 'base58') setActiveTab('search') }} workerCount={workerCount} onChangeWorkerCount={(w) => { markEditedDuringRun(); setIsBenchmarking(true); setWorkerCount(w) }} vanitySyncState={vanitySyncState} onSyncMongo={() => void runMongoSync()} status={status} base58Running={base58Running} bulkProgress={bulkProgress} savedCount={confirmedSavesCount} measuredSpeed={measuredModeSpeed} isBenchmarking={isBenchmarking} onRunBenchmark={handleRunBenchmark} onResetCounters={handleResetCounters} onResetNewPattern={handleResetToNewPattern} />
      <VanitySectionTabs activeTab={activeTab} patternCount={patterns.length} presetCount={presets.length} historyCount={history.length} onSelectTab={setActiveTab} />
      {status === 'running' && <VanityActivityLog snapshot={workerLog.snapshot} onTogglePauseLog={workerLog.togglePauseLog} onClearLog={workerLog.clearLog} onJumpToResults={() => handleJumpToSection('results')} />}
      {funnelNotice && activeTab === 'search' && <div role="status" className="px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-200 flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words">✓ {funnelNotice}</span><button type="button" onClick={() => setFunnelNotice(null)} className="min-h-[44px] sm:min-h-0 px-2 text-slate-400 hover:text-white cursor-pointer shrink-0">Dismiss</button></div>}
      {activeTab === 'search' && chainMode === 'base58' && <VanityBase58Panel resetNonce={resetNonce} workerCount={workerCount} onRunningChange={setBase58Running} />}
      <div className={activeTab === 'search' && chainMode === 'evm' ? 'space-y-4 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:pb-16' : 'hidden'}>
        <section className="p-3.5 sm:p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
          <VanitySeedControls generationMode={generationMode} onChangeGenerationMode={(m) => { markEditedDuringRun(); setMeasuredSpeed(0); setIsBenchmarking(true); setGenerationMode(m) }} seedScanMode={seedScanMode} onChangeSeedScanMode={(s) => { markEditedDuringRun(); setMeasuredSpeed(0); setIsBenchmarking(true); setSeedScanMode(s) }} seedWordCount={seedWordCount} onChangeSeedWordCount={(wc) => { markEditedDuringRun(); setMeasuredSpeed(0); setIsBenchmarking(true); setSeedWordCount(wc) }} addressesPerSecond={effectiveSpeed} seedsPerSecond={workerLog.snapshot.seedsPerSec} disabled={false} />
          <div ref={planSectionRef} className="scroll-mt-4">
            <VanityAddressPlanPanel key={`plan-${resetNonce}`} effectiveSpeed={effectiveSpeed} attemptsCap={maxAttemptsCap} planRunMode={planRunMode} onChangePlanRunMode={(m) => { markEditedDuringRun(); setPlanRunMode(m) }} dropFulfilledPatterns={dropFulfilledPatterns} onChangeDropFulfilledPatterns={(d) => { markEditedDuringRun(); setDropFulfilledPatterns(d) }} draftPlan={planSlice} draftSyncNonce={planSyncNonce} onChangeDraftPlan={setPlanSlice} onApplyPatterns={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups ?? [])} onAppendPatterns={(nextPats, nextGroups) => { const res = mergePlanPatternsIntoRows({ existingPatterns: latestPatternsRef.current, existingGroups: latestTargetGroupsRef.current, incomingPatterns: nextPats, incomingGroups: nextGroups }); applyPatternsChange(res.patterns, res.targetGroups); return { addedCount: res.addedCount, totalCount: res.patterns.length, capped: res.capped } }} onStartPlanRun={(nextPats, mode, drop, nextGroups) => { setPlanRunMode(mode); setDropFulfilledPatterns(drop); handleStart(confirmedOver24h, nextPats, mode, drop, nextGroups ?? []) }} disabled={false} />
          </div>
          <div ref={patternsSectionRef} className="scroll-mt-4">
            <VanityPatternList key={`patterns-${resetNonce}`} patterns={patterns} targetGroups={targetGroups} onChangePattern={handleChangePatternRow} onAddPattern={handleAddPatternRow} onRemovePattern={handleRemovePatternRow} onUpdateTargetGroups={handleUpdateTargetGroupsList} onStartWithPatterns={handleStartSingleList} onStartCurrent={handleStartCurrentList} validation={validation} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} results={results} isRunning={status === 'running'} onEditInPlan={() => handleJumpToSection('plan')} onJumpToResults={() => handleJumpToSection('results')} />
          </div>
          {errorMessage && <div className="flex items-center gap-2 p-2.5 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md"><AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage}</span></div>}
          <div ref={statsSectionRef} className="scroll-mt-4">
            <VanityStatsCard probText={probReadout.text} probBarPct={probReadout.barPct} expectedAttempts={expectedAttempts} expectedMatches={expectedMatches} meanSeconds={meanSeconds} medianSeconds={medianSeconds} matchCount={results.length} attempts={attempts} attemptsPerSecond={attemptsPerSecond} effectiveSpeed={effectiveSpeed} stopReason={stopReason} elapsedMs={elapsedMs} autoSavePaused={autoSaveCapped} />
          </div>
          <div ref={controlsSectionRef} className="scroll-mt-4">
            <VanitySafeguardsBar stopMode={stopMode} onChangeStopMode={(m) => { markEditedDuringRun(); setStopMode(m) }} targetMatches={targetMatches} onChangeTargetMatches={(n) => { markEditedDuringRun(); setTargetMatches(n) }} targetSeconds={targetSeconds} onChangeTargetSeconds={(s) => { markEditedDuringRun(); setTargetSeconds(s) }} maxRunMinutes={maxRunMinutes} onChangeMaxRunMinutes={(m) => { markEditedDuringRun(); setMaxRunMinutes(m) }} maxAttemptsCap={maxAttemptsCap} onChangeMaxAttemptsCap={(a) => { markEditedDuringRun(); setMaxAttemptsCap(a) }} meanSeconds={meanSeconds} medianSeconds={medianSeconds} confirmedOver24h={confirmedOver24h} onChangeConfirmedOver24h={setConfirmedOver24h} isRunning={status === 'running'} startDisabled={!validation.valid || startBlocked} hasPendingChanges={hasPendingChanges} onStart={() => handleStart(false)} onStop={() => { handleStopAll(); setStatus('stopped') }} onApplyChanges={() => handleStart(confirmedOver24h)} onNewRun={handleResetToNewPattern} autoSaveMatches={autoSaveMatches} onToggleAutoSave={handleToggleAutoSave} probBarPct={probReadout.text ? probReadout.barPct : 0} elapsedMs={elapsedMs} attempts={attempts} />
          </div>
        </section>
        <div ref={resultsSectionRef} className="scroll-mt-4">
          <VanityResultsList results={results} isGeneratorRunning={status === 'running'} activeRunId={activeRunRef.current?.id ?? null} sortParam={sortParam} onSortParamChange={setSortParam} onUpdateMatchStatuses={(updates) => setResults((prev) => prev.map((r) => updates[r.id] ? { ...r, syncStatus: updates[r.id] } : r))} onClearResults={() => { seenMatchesRef.current.clear(); setResults([]); void writeThroughClearVanityMatches() }} />
        </div>
        <VanityStickyDock isRunning={status === 'running'} startDisabled={!validation.valid || startBlocked} needsConfirmOver24h={exceeds24h && !confirmedOver24h} hasPendingChanges={hasPendingChanges} patternCount={patterns.length} matchCount={results.length} attempts={attempts} attemptsPerSecond={attemptsPerSecond} activeSection={activeJumpSection} onStart={() => handleStart(false)} onStop={() => { handleStopAll(); setStatus('stopped') }} onApplyChanges={() => handleStart(confirmedOver24h)} onJumpToSection={handleJumpToSection} onJumpToFound={handleJumpToFound} />
      </div>
      <VanitySecondaryPanels
        activeTab={activeTab} resetNonce={resetNonce} validation={validation} effectiveSpeed={effectiveSpeed} meanSeconds={meanSeconds} medianSeconds={medianSeconds} confirmedOver24h={confirmedOver24h} onChangeConfirmedOver24h={setConfirmedOver24h} isRunning={status === 'running'} patterns={patterns} targetGroups={targetGroups} generationMode={generationMode} seedScanMode={seedScanMode} seedWordCount={seedWordCount} results={results} presets={presets} history={history} shareState={shareState} histSortParam={histSortParam} onChangeHistSortParam={setHistSortParam} syncNotice={syncNotice} workerCount={workerCount} stopMode={stopMode} targetMatches={targetMatches} targetSeconds={targetSeconds} maxRunMinutes={maxRunMinutes} maxAttemptsCap={maxAttemptsCap}
        onApplyPatterns={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups)} onAddPatternAndSwitch={handleAddPatternAndSwitch} onSwitchToSearchEvm={() => { setChainMode('evm'); setActiveTab('search') }}
        onFunnelStart={(msg, pats, groups, bypass) => { showFunnelToSearch(msg); handleStart(Boolean(bypass), pats, undefined, undefined, groups) }} onStop={handleStopAll} onCreatePreset={(pr) => void handleCreatePreset(pr)}
        onApplyPreset={(pr) => { applyPatternsChange(pr.patterns, pr.targetGroups ?? []); setWorkerCount(pr.workerCount); setStopMode(pr.stopMode); setTargetMatches(pr.targetMatches); setMaxRunMinutes(pr.maxRunMinutes); setMaxAttemptsCap(pr.maxAttemptsCap); if (pr.generationMode) setGenerationMode(pr.generationMode); if (pr.seedScanMode) setSeedScanMode(pr.seedScanMode); setSeedWordCount(pr.seedWordCount ?? VANITY_DEFAULT_SEED_WORD_COUNT); showFunnelToSearch(`Loaded preset "${pr.name}" into Search`) }}
        onStartPreset={(pr) => { const nextWc = pr.seedWordCount ?? VANITY_DEFAULT_SEED_WORD_COUNT; setWorkerCount(pr.workerCount); setStopMode(pr.stopMode); setTargetMatches(pr.targetMatches); setMaxRunMinutes(pr.maxRunMinutes); setMaxAttemptsCap(pr.maxAttemptsCap); if (pr.generationMode) setGenerationMode(pr.generationMode); if (pr.seedScanMode) setSeedScanMode(pr.seedScanMode); setSeedWordCount(nextWc); showFunnelToSearch(`Started preset "${pr.name}"`); handleStart(true, pr.patterns, undefined, undefined, pr.targetGroups ?? [], { ...(pr.generationMode ? { generationMode: pr.generationMode } : {}), ...(pr.seedScanMode ? { seedScanMode: pr.seedScanMode } : {}), seedWordCount: nextWc }) }}
        onRenamePreset={(id, name) => { setPresets((p) => saveVanityPresets(p.map((x) => x.id === id ? { ...x, name } : x))); void writeThroughRenamePreset(id, name) }} onDeletePreset={(id) => { setPresets((p) => saveVanityPresets(p.filter((x) => x.id !== id))); void writeThroughDeletePreset(id) }}
        onSyncMongo={async () => { const ok = await runMongoSync(true); setSyncNotice(ok ? 'Synced' : 'Sync failed (offline)'); setTimeout(() => setSyncNotice(null), 3000) }}
        onRerunEntry={(e) => { const nextGen: VanitySecretGenerationMode = e.generationMode ?? (e.mode === 'seed' ? 'seed-12' : 'raw-key'), nextScan = e.seedScanMode ?? seedScanMode, nextWc = e.seedWordCount ?? VANITY_DEFAULT_SEED_WORD_COUNT; setWorkerCount(e.workerCount); setStopMode(e.stopMode); setTargetMatches(e.targetMatches); setGenerationMode(nextGen); setSeedScanMode(nextScan); setSeedWordCount(nextWc); showFunnelToSearch(`Rerunning "${e.patternSummary}"`); handleStart(true, e.patterns, undefined, undefined, e.targetGroups ?? [], { generationMode: nextGen, seedScanMode: nextScan, seedWordCount: nextWc }) }}
        onDeleteRun={(id) => { setHistory((prev) => saveVanityHistory(prev.filter((h) => h.id !== id))); void writeThroughDeleteRun(id) }} onClearHistory={() => { setHistory(saveVanityHistory([])); void writeThroughClearRuns() }}
      />
    </div>
  )
}
