// components/vault/vanity-panel.tsx — 4-Tab Vanity generator (Search, Quick Start, Presets & History, Diagnostics) with collapsible live activity log and 4Hz throttled UI updates
'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { LowSpecialnessAutoSavePauseModal, StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { VanityActivityLog, type VanityActivityLogLine } from '@/components/vault/vanity-activity-log'
import { VanityAddressPlanPanel } from '@/components/vault/vanity-address-plan-panel'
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
import { useVanityAutostart } from '@/components/vault/use-vanity-autostart'
import { useVanityAutoSave } from '@/components/vault/use-vanity-auto-save'
import { useVanitySharedPlan } from '@/components/vault/use-vanity-shared-plan'
import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, readCurrentHeapUsageMb, readRollingBufferCap, readStoredPref, VANITY_AUTO_SAVE_KEY, writeStoredPref } from '@/lib/autostart-manager'
import { saveMeasuredVanitySpeed } from '@/lib/address-traits/speed-store'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { readStorageManagementConfig } from '@/lib/storage-management'
import { nowVietnamIsoString } from '@/lib/time-vn'
import { addPatternToVanityList, compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatProbabilityReadout, getDefaultWorkerCount, MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityPerPatternCounters, type VanityStopMode, type VanityStopReason, type VanityTargetGroup } from '@/lib/vanity'
import { mergePlanPatternsIntoRows, type VanityPlanRunMode } from '@/lib/vanity-plan'
import { runVanityBenchmark } from '@/lib/vanity-pool'
import { runVanitySeedBenchmark } from '@/lib/vanity-seed-pool'
import { startVanityPool } from '@/lib/vanity-runner'
import { getAddressesPerSeedForScanMode, type VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { clearInProgressVanityRun, loadVanityHistory, loadVanityPresets, saveInProgressVanityRun, saveVanityHistory, saveVanityPresets, type SavedVanityPreset, type VanityRunHistoryEntry, type VanitySyncStatus } from '@/lib/vanity-presets'
import { loadWorkingVanityPatterns, saveWorkingVanityPatterns, shouldRestoreWorkingPatterns } from '@/lib/vanity-pattern-storage'
import { clearWorkingVanityState, createDefaultVanityPatterns, VANITY_DEFAULT_CHAIN_MODE, VANITY_DEFAULT_DROP_FULFILLED, VANITY_DEFAULT_GENERATION_MODE, VANITY_DEFAULT_HIST_SORT_PARAM, VANITY_DEFAULT_MAX_ATTEMPTS_CAP, VANITY_DEFAULT_MAX_RUN_MINUTES, VANITY_DEFAULT_PLAN_RUN_MODE, VANITY_DEFAULT_SEED_SCAN_MODE, VANITY_DEFAULT_SEED_WORD_COUNT, VANITY_DEFAULT_SORT_PARAM, VANITY_DEFAULT_STOP_MODE, VANITY_DEFAULT_TARGET_MATCHES, VANITY_DEFAULT_TARGET_SECONDS, type VanitySeedWordCount } from '@/lib/vanity-reset'
import { hydrateAndSyncVanityPersistence, writeThroughClearRuns, writeThroughClearVanityMatches, writeThroughCreatePresetResult, writeThroughDeletePreset, writeThroughDeleteRun, writeThroughRecordRun, writeThroughRenamePreset } from '@/lib/vanity-sync'
type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'
export type { VanitySectionTab }
const DEFAULT_BASELINE_SPEED = 45000, DEFAULT_SEED_BASELINE_MAIN = 400, UI_NUMBER_INTERVAL_MS = 250, WORKING_PATTERNS_PERSIST_DEBOUNCE_MS = 350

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
  const [logLines, setLogLines] = useState<VanityActivityLogLine[]>([]), [bestMatch, setBestMatch] = useState<{ len: number; targetLen: number; address: string } | null>(null), [workerSpeed, setWorkerSpeed] = useState<number>(0), [nearMissCount, setNearMissCount] = useState<number>(0)
  const [seedsPerSec, setSeedsPerSec] = useState<number>(0), [perWorkerSpeeds, setPerWorkerSpeeds] = useState<number[]>([]), [patternStats, setPatternStats] = useState<VanityPerPatternCounters>({}), [isLogPaused, setIsLogPaused] = useState<boolean>(false)
  const [autoSaveMatches, setAutoSaveMatches] = useState<boolean>(false), [autoSaveCapped, setAutoSaveCapped] = useState<boolean>(false), [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null), [confirmedSavesCount, setConfirmedSavesCount] = useState<number>(0)
  const [lowSpecialnessModalOpen, setLowSpecialnessModalOpen] = useState<boolean>(false), [lowSpecialnessCount, setLowSpecialnessCount] = useState<number>(0)
  const [sortParam, setSortParam] = useState<string>(VANITY_DEFAULT_SORT_PARAM), [histSortParam, setHistSortParam] = useState<string>(VANITY_DEFAULT_HIST_SORT_PARAM), [base58Running, setBase58Running] = useState<boolean>(false), [resetNonce, setResetNonce] = useState<number>(0)
  const [activeJumpSection, setActiveJumpSection] = useState<VanityJumpSectionId>('plan')
  const planSectionRef = useRef<HTMLDivElement | null>(null), patternsSectionRef = useRef<HTMLDivElement | null>(null), statsSectionRef = useRef<HTMLDivElement | null>(null), controlsSectionRef = useRef<HTMLDivElement | null>(null), resultsSectionRef = useRef<HTMLDivElement | null>(null)
  const sharedPlan = useVanitySharedPlan((plan) => {
    setPatterns(plan.patterns); setTargetGroups(plan.targetGroups); setWorkerCount(plan.options.workerCount); setStopMode(plan.options.stopMode); setTargetMatches(plan.options.targetMatches); setTargetSeconds(plan.options.targetSeconds); setMaxRunMinutes(plan.options.maxRunMinutes); setMaxAttemptsCap(plan.options.maxAttemptsCap); setGenerationMode(plan.options.generationMode); setSeedScanMode(plan.options.seedScanMode); setSeedWordCount(plan.options.seedWordCount); setPlanRunMode(plan.options.planRunMode); setDropFulfilledPatterns(plan.options.dropFulfilledPatterns); autoSaveMatchesRef.current = plan.options.autoSaveMatches; setAutoSaveMatches(plan.options.autoSaveMatches); if (plan.options.sort) setSortParam(plan.options.sort); if (plan.options.histSort) setHistSortParam(plan.options.histSort)
  })
  const autostart = useVanityAutostart({ waitForPlanLoad: sharedPlan.isLoading, planLoadFailed: Boolean(sharedPlan.error) })
  const poolRef = useRef<{ stop: () => void } | null>(null), benchRef = useRef<{ cancel: () => void } | null>(null), ringBufferRef = useRef<VanityActivityLogLine[]>([])
  const bestMatchRef = useRef<{ len: number; targetLen: number; address: string } | null>(null), workerSpeedRef = useRef<number>(0), nearMissRef = useRef<number>(0), patternStatsRef = useRef<VanityPerPatternCounters>({})
  const seedsPerSecRef = useRef<number>(0), perWorkerSpeedsRef = useRef<number[]>([]), latestNumbersRef = useRef<{ total: number; rate: number; elapsed: number }>({ total: 0, rate: 0, elapsed: 0 }), lastProgressFlushMsRef = useRef<number>(0)
  const sampleIdRef = useRef<number>(0), isLogPausedRef = useRef<boolean>(false), lastRafFlushMsRef = useRef<number>(0), rafIdRef = useRef<number | null>(null), seenMatchesRef = useRef<Set<string>>(new Set()), activeRunRef = useRef<Omit<VanityRunHistoryEntry, 'stopReason' | 'interrupted'> | null>(null)
  const autoSaveMatchesRef = useRef<boolean>(autoSaveMatches), autoSaveQueueRef = useRef<AutoSaveQueueManager>(new AutoSaveQueueManager(10_000)), wakeLockReleaseRef = useRef<(() => void) | null>(null), bufferCapRef = useRef<number>(DEFAULT_ROLLING_BUFFER_CAP)
  const lowSpecCountRef = useRef<number>(0), lowSpecConfirmedRef = useRef<boolean>(false), statusRef = useRef<GeneratorStatus>(status), suppressPersistRef = useRef<boolean>(false), persistTimerRef = useRef<number | null>(null)
  const patternsHydratedRef = useRef<boolean>(false), latestPatternsRef = useRef<VanityPatternInput[]>(patterns), latestTargetGroupsRef = useRef<VanityTargetGroup[]>(targetGroups), patternsDirtyRef = useRef<boolean>(false)
  useEffect(() => { isLogPausedRef.current = isLogPaused; autoSaveMatchesRef.current = autoSaveMatches; statusRef.current = status }, [isLogPaused, autoSaveMatches, status])
  const markEditedDuringRun = useCallback((): void => { if (statusRef.current === 'running') setHasPendingChanges(true) }, [])
  const spawnWorker = useCallback(() => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }), [])
  const spawnSeedWorker = useCallback(() => new Worker(new URL('@/lib/vanity-seed-worker.ts', import.meta.url), { type: 'module' }), [])
  const runMongoSync = useCallback(async (pushLocalPresets: boolean = false): Promise<boolean> => {
    setVanitySyncState('syncing'); const res = await hydrateAndSyncVanityPersistence({ pushLocalPresets })
    setPresets(res.presets); setHistory(res.runs); if (res.matches.length > 0) setResults((prev) => { const seen = new Set(prev.map((m) => m.address.toLowerCase())); return [...prev, ...res.matches.filter((m) => !seen.has(m.address.toLowerCase()))] }); setVanitySyncState(res.syncState); return res.syncState === 'synced'
  }, [])
  useEffect(() => {
    let active = true
    const params = new URLSearchParams(window.location.search), stored = loadWorkingVanityPatterns()
    if (params.get('chainMode') === 'base58' || Boolean(params.get('b58Chain')?.trim())) { setChainMode('base58'); setActiveTab('search') }
    if (shouldRestoreWorkingPatterns(stored, params)) { const g = stored.targetGroups ?? []; setPatterns(stored.patterns); latestPatternsRef.current = stored.patterns; setTargetGroups(g); latestTargetGroupsRef.current = g }
    patternsHydratedRef.current = true; if (!params.get('w') && !params.get('workers')) setWorkerCount(getDefaultWorkerCount())
    setPresets(loadVanityPresets()); setHistory(loadVanityHistory())
    const rawSave = params.get('save') ?? params.get('autosave'), resolvedSave = rawSave === '1' || rawSave === 'true'
    setAutoSaveMatches(resolvedSave); autoSaveMatchesRef.current = resolvedSave; writeStoredPref(VANITY_AUTO_SAVE_KEY, resolvedSave); bufferCapRef.current = readRollingBufferCap()
    void hydrateAndSyncVanityPersistence().then((res) => { if (active) { setPresets(res.presets); setHistory(res.runs); if (res.matches.length > 0) setResults((prev) => { const seen = new Set(prev.map((m) => m.address.toLowerCase())); return [...prev, ...res.matches.filter((m) => !seen.has(m.address.toLowerCase()))] }); setVanitySyncState(res.syncState) } })
    return () => { active = false }
  }, [])
  useEffect(() => {
    latestPatternsRef.current = patterns; latestTargetGroupsRef.current = targetGroups; if (!patternsHydratedRef.current) return
    if (suppressPersistRef.current) { suppressPersistRef.current = false; patternsDirtyRef.current = false; return }
    patternsDirtyRef.current = true
    const t = window.setTimeout(() => { patternsDirtyRef.current = false; persistTimerRef.current = null; saveWorkingVanityPatterns(patterns, targetGroups) }, WORKING_PATTERNS_PERSIST_DEBOUNCE_MS)
    persistTimerRef.current = t; return () => { window.clearTimeout(t); if (persistTimerRef.current === t) persistTimerRef.current = null }
  }, [patterns, targetGroups])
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
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
    void autoSave.flushAll()
  }, [autoSave])
  const handleStopAllRef = useRef<() => void>(handleStopAll); handleStopAllRef.current = handleStopAll
  useEffect(() => {
    const flush = (): void => {
      if (patternsHydratedRef.current && patternsDirtyRef.current) { patternsDirtyRef.current = false; saveWorkingVanityPatterns(latestPatternsRef.current, latestTargetGroupsRef.current) }
      void autoSave.flushAll()
    }
    window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush(); handleStopAllRef.current() }
  }, [autoSave.flushAll])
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
    handleStopAll(); statusRef.current = 'running'; seenMatchesRef.current.clear(); ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; patternStatsRef.current = {}; seedsPerSecRef.current = 0; perWorkerSpeedsRef.current = []; latestNumbersRef.current = { total: 0, rate: 0, elapsed: 0 }; lastProgressFlushMsRef.current = 0; lastRafFlushMsRef.current = 0; autoSaveQueueRef.current.resetRun(); autoSave.resetAutoSaveRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false
    setHasPendingChanges(false); setConfirmedSavesCount(0); setErrorMessage(null); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setLogLines([]); setBestMatch(null); setNearMissCount(0); setSeedsPerSec(0); setPerWorkerSpeeds([]); setPatternStats({}); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0); setBulkProgress(null); setStatus('running')
    void acquireWakeLock().then((rel) => { wakeLockReleaseRef.current = rel })
    const summaryText = activeValidation.compiledPatterns.map((c) => (c.customLabel ? `${c.customLabel} (${c.label})` : c.label)).join(' | ')
    const baseRun = { id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: nowVietnamIsoString(), patterns: [...activePatterns], ...(activeGroups.length > 0 ? { targetGroups: [...activeGroups] } : {}), patternSummary: summaryText, mode: effectiveGen === 'seed-12' ? 'seed' : Array.from(new Set(activeValidation.compiledPatterns.map((c) => c.mode))).join(', '), generationMode: effectiveGen, seedScanMode: effectiveScan, ...(effectiveGen === 'seed-12' ? { seedWordCount: effectiveWc } : {}), workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, attempts: 0, durationMs: 0, speed: effectiveSpeed, matchCount: 0 }
    activeRunRef.current = baseRun; saveInProgressVanityRun(baseRun)
    poolRef.current = startVanityPool({
      generationMode: effectiveGen, seedScanMode: effectiveScan, seedWordCount: effectiveWc, patterns: activeValidation.compiledPatterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap,
      planRunMode: overrideRunMode ?? planRunMode, dropFulfilledPatterns: overrideDrop ?? dropFulfilledPatterns, spawnWorker, spawnSeedWorker, runId: baseRun.id,
      onProgress: (total, rate, elapsed, stats) => {
        latestNumbersRef.current = { total, rate, elapsed }; workerSpeedRef.current = rate
        const cap = bufferCapRef.current, guardMb = computeMemoryGuardThresholdMb(cap), heapMb = readCurrentHeapUsageMb()
        if (heapMb !== null && heapMb >= guardMb) { handleStopAll(); setErrorMessage(`Memory guard triggered (${heapMb} MB >= ${guardMb} MB threshold).`); setStatus('stopped'); return }
        if (activeRunRef.current) { activeRunRef.current = { ...activeRunRef.current, attempts: total, durationMs: elapsed, speed: rate || effectiveSpeed, matchCount: seenMatchesRef.current.size }; saveInProgressVanityRun(activeRunRef.current) }
        if (stats) { nearMissRef.current = stats.totalNearMisses; patternStatsRef.current = stats.perPatternStats; if (stats.perWorkerSpeeds) perWorkerSpeedsRef.current = stats.perWorkerSpeeds; if (stats.totalSeedsSpeed !== undefined) seedsPerSecRef.current = stats.totalSeedsSpeed; if (stats.bestMatch) bestMatchRef.current = { len: stats.bestMatch.matchedPrefixLen, targetLen: stats.bestMatch.targetLen, address: stats.bestMatch.address } }
        const nowMs = performance.now()
        if (nowMs - lastProgressFlushMsRef.current >= UI_NUMBER_INTERVAL_MS) { lastProgressFlushMsRef.current = nowMs; setAttempts(total); setAttemptsPerSecond(rate); setWorkerSpeed(rate); setElapsedMs(elapsed); setNearMissCount(nearMissRef.current); setSeedsPerSec(seedsPerSecRef.current); setPerWorkerSpeeds([...perWorkerSpeedsRef.current]); if (bestMatchRef.current) setBestMatch({ ...bestMatchRef.current }) }
      },
      onSample: (sample, wSpeed, stats) => {
        workerSpeedRef.current = wSpeed; nearMissRef.current = stats.totalNearMisses; patternStatsRef.current = stats.perPatternStats; if (stats.perWorkerSpeeds) perWorkerSpeedsRef.current = stats.perWorkerSpeeds; if (stats.totalSeedsSpeed !== undefined) seedsPerSecRef.current = stats.totalSeedsSpeed
        if (stats.bestMatch) bestMatchRef.current = { len: stats.bestMatch.matchedPrefixLen, targetLen: stats.bestMatch.targetLen, address: stats.bestMatch.address }
        if (!isLogPausedRef.current) { sampleIdRef.current += 1; const now = new Date(); ringBufferRef.current = [{ id: sampleIdRef.current, timeText: `${now.toTimeString().slice(0, 8)}.${now.getMilliseconds().toString().padStart(3, '0')}`, ...sample }, ...ringBufferRef.current.slice(0, 49)] }
        if (rafIdRef.current === null) {
          rafIdRef.current = window.requestAnimationFrame((now) => {
            rafIdRef.current = null; if (now - lastRafFlushMsRef.current < UI_NUMBER_INTERVAL_MS) return; lastRafFlushMsRef.current = now
            setLogLines([...ringBufferRef.current]); setBestMatch(bestMatchRef.current ? { ...bestMatchRef.current } : null); setWorkerSpeed(workerSpeedRef.current); setNearMissCount(nearMissRef.current); setSeedsPerSec(seedsPerSecRef.current); setPerWorkerSpeeds([...perWorkerSpeedsRef.current])
          })
        }
      },
      onMatch: (matchEntry) => {
        const keyLower = matchEntry.address.toLowerCase(); if (seenMatchesRef.current.has(keyLower)) return
        seenMatchesRef.current.add(keyLower); setAttempts(matchEntry.attempts); setElapsedMs(matchEntry.elapsedMs)
        autoSave.enqueueDiscoveredMatch(matchEntry, baseRun.id)
      },
      onStopped: (total, elapsed, reason) => {
        wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; activeRunRef.current = null; clearInProgressVanityRun(); setHasPendingChanges(false); void autoSave.flushAll()
        setAttempts(total); setElapsedMs(elapsed); setNearMissCount(nearMissRef.current); setPatternStats({ ...patternStatsRef.current }); setStopReason(reason); setStatus('stopped')
        const entry: VanityRunHistoryEntry = { ...baseRun, source: 'vanity', attempts: total, durationMs: elapsed, speed: elapsed > 0 ? Math.round((total / elapsed) * 1000) : effectiveSpeed, stopReason: reason, interrupted: false, matchCount: seenMatchesRef.current.size, savedCount: autoSaveQueueRef.current.getSavedCount() }
        if (entry.speed > 0 && generationMode === 'raw-key') saveMeasuredVanitySpeed(entry.speed, 'recent-run'); setHistory((prev) => saveVanityHistory([entry, ...prev.filter((r) => r.id !== entry.id)])); void writeThroughRecordRun(entry).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline'))
      },
      onError: (msg) => { wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; setHasPendingChanges(false); setErrorMessage(msg); setStatus('error') },
    })
  }
  const handleResetToNewPattern = (): void => {
    if (base58Running) return
    suppressPersistRef.current = true; patternsDirtyRef.current = false
    if (persistTimerRef.current !== null) { window.clearTimeout(persistTimerRef.current); persistTimerRef.current = null }
    clearWorkingVanityState(); clearInProgressVanityRun(); handleStopAll(); sharedPlan.dismiss(); activeRunRef.current = null; seenMatchesRef.current.clear(); ringBufferRef.current = []; bestMatchRef.current = null; workerSpeedRef.current = 0; nearMissRef.current = 0; patternStatsRef.current = {}; seedsPerSecRef.current = 0; perWorkerSpeedsRef.current = []; autoSaveQueueRef.current.resetRun(); autoSave.resetAutoSaveRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false
    const cleanPats: VanityPatternInput[] = []; latestPatternsRef.current = cleanPats; latestTargetGroupsRef.current = []
    autoSaveMatchesRef.current = false; setAutoSaveMatches(false); writeStoredPref(VANITY_AUTO_SAVE_KEY, false); autoSave.onAutoSaveToggled(false)
    setActiveTab('search'); setChainMode(VANITY_DEFAULT_CHAIN_MODE); setPatterns(cleanPats); setTargetGroups([]); setResults([]); setConfirmedSavesCount(0); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0)
    setPlanRunMode(VANITY_DEFAULT_PLAN_RUN_MODE); setDropFulfilledPatterns(VANITY_DEFAULT_DROP_FULFILLED); setGenerationMode(VANITY_DEFAULT_GENERATION_MODE); setSeedScanMode(VANITY_DEFAULT_SEED_SCAN_MODE); setSeedWordCount(VANITY_DEFAULT_SEED_WORD_COUNT)
    setWorkerCount(getDefaultWorkerCount()); setStopMode(VANITY_DEFAULT_STOP_MODE); setTargetMatches(VANITY_DEFAULT_TARGET_MATCHES); setTargetSeconds(VANITY_DEFAULT_TARGET_SECONDS); setMaxRunMinutes(VANITY_DEFAULT_MAX_RUN_MINUTES); setMaxAttemptsCap(VANITY_DEFAULT_MAX_ATTEMPTS_CAP)
    setConfirmedOver24h(false); setHasPendingChanges(false); setSortParam(VANITY_DEFAULT_SORT_PARAM); setHistSortParam(VANITY_DEFAULT_HIST_SORT_PARAM); setErrorMessage(null); setStopReason(null)
    setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setWorkerSpeed(0); setSeedsPerSec(0); setPerWorkerSpeeds([]); setBestMatch(null); setNearMissCount(0); setPatternStats({}); setLogLines([]); setBulkProgress(null); setStatus('idle'); setResetNonce((n) => n + 1); showFunnelToSearch('New run ready — cleared patterns, Address plan, counters, logs & on-screen results (saved Vault wallets & presets kept)')
  }
  const handleResetCounters = (): void => { handleStopAll(); seenMatchesRef.current.clear(); setStopReason(null); setAttempts(0); setElapsedMs(0); setBulkProgress(null); setStatus('idle') }
  const handleStartRef = useRef(handleStart)
  handleStartRef.current = handleStart
  const confirmedOver24hRef = useRef<boolean>(confirmedOver24h)
  confirmedOver24hRef.current = confirmedOver24h
  const handleChangePatternRow = useCallback((idx: number, next: VanityPatternInput): void => {
    applyPatternsChange((prev) => prev.map((item, i) => (i === idx ? next : item)))
  }, [applyPatternsChange])
  const handleAddPatternRow = useCallback((): void => {
    applyPatternsChange((prev) => (prev.length < MAX_VANITY_PATTERNS
      ? [...prev, { id: `pat-${Date.now()}-${prev.length}`, mode: 'prefix', prefix: '', suffix: '' }]
      : prev))
  }, [applyPatternsChange])
  const handleRemovePatternRow = useCallback((idx: number): void => {
    applyPatternsChange((prev) => prev.filter((_, i) => i !== idx))
  }, [applyPatternsChange])
  const handleUpdateTargetGroupsList = useCallback((nextPats: VanityPatternInput[], nextGroups: VanityTargetGroup[]): void => {
    applyPatternsChange(nextPats, nextGroups)
  }, [applyPatternsChange])
  const handleStartSingleList = useCallback((nextPats: VanityPatternInput[]): void => {
    handleStartRef.current(confirmedOver24hRef.current, nextPats, undefined, undefined, [])
  }, [])
  const handleStartCurrentList = useCallback((): void => {
    handleStartRef.current(false)
  }, [])
  return (
    <div className="space-y-4">
      <StorageLimitBanner />
      <LowSpecialnessAutoSavePauseModal open={lowSpecialnessModalOpen} lowSpecialnessCount={lowSpecialnessCount} thresholdCount={readStorageManagementConfig().autoSaveLowSpecialnessLimit} specialnessCutoff={readStorageManagementConfig().cleanupSpecialnessThreshold} onContinueAutoSave={() => { lowSpecConfirmedRef.current = true; setLowSpecialnessModalOpen(false); setAutoSaveCapped(false) }} onDisableAutoSave={() => { handleToggleAutoSave(false); setLowSpecialnessModalOpen(false) }} />
      <AutostartCountdownBanner isAutostartRequested={autostart.requested} delaySeconds={autostart.delay} isAllowed={autostart.allowed} isCheckingAuth={autostart.isCheckingAuth} isRunning={status === 'running'} onStartNow={() => handleStart(true)} onCancel={autostart.cancel} />
      <VanityLinkBar mode={chainMode === 'base58' ? 'banner' : 'both'} sharedPlan={sharedPlan} pauseUrlSync={chainMode === 'base58' || autostart.requested || autostart.isCheckingAuth || sharedPlan.isLoading} shareState={shareState} savedPresets={presets} onApplyParsedUrl={(p) => { if (p.patterns?.length) applyPatternsChange(p.patterns); if (p.workers) setWorkerCount(p.workers); if (p.stop) setStopMode(p.stop); if (p.n) setTargetMatches(p.n); if (p.secs) setTargetSeconds(p.secs); if (p.t) setMaxRunMinutes(p.t); if (p.max !== undefined) setMaxAttemptsCap(p.max); if (p.gen) setGenerationMode(p.gen); if (p.scan) setSeedScanMode(p.scan); if (p.wc) setSeedWordCount(p.wc); if (p.sort) setSortParam(p.sort); if (p.histSort) setHistSortParam(p.histSort) }} />
      <BulkSaveProgressBar progress={bulkProgress} label="Vanity Auto-Save Bulk Sync" />
      <VanitySearchHeader chainMode={chainMode} onChangeChainMode={(m) => { setChainMode(m); if (m === 'base58') setActiveTab('search') }} workerCount={workerCount} onChangeWorkerCount={(w) => { markEditedDuringRun(); setIsBenchmarking(true); setWorkerCount(w) }} vanitySyncState={vanitySyncState} onSyncMongo={() => void runMongoSync()} status={status} base58Running={base58Running} bulkProgress={bulkProgress} savedCount={confirmedSavesCount} measuredSpeed={measuredModeSpeed} isBenchmarking={isBenchmarking} onRunBenchmark={handleRunBenchmark} onResetCounters={handleResetCounters} onResetNewPattern={handleResetToNewPattern} />
      <VanitySectionTabs activeTab={activeTab} patternCount={patterns.length} presetCount={presets.length} historyCount={history.length} onSelectTab={setActiveTab} />
      {status === 'running' && <VanityActivityLog lines={logLines} bestMatch={bestMatch} workerAttemptsPerSec={workerSpeed} seedsPerSec={seedsPerSec} generationMode={generationMode} workerCount={workerCount} perWorkerSpeeds={perWorkerSpeeds} elapsedMs={elapsedMs} nearMissCount={nearMissCount} isLogPaused={isLogPaused} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; setLogLines([]); setBestMatch(null); setNearMissCount(0) }} />}
      {funnelNotice && activeTab === 'search' && <div role="status" className="px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-200 flex items-center justify-between"><span>✓ {funnelNotice}</span><button type="button" onClick={() => setFunnelNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">Dismiss</button></div>}
      {activeTab === 'search' && chainMode === 'base58' && <VanityBase58Panel resetNonce={resetNonce} workerCount={workerCount} onRunningChange={setBase58Running} />}
      <div className={activeTab === 'search' && chainMode === 'evm' ? 'space-y-4 pb-16' : 'hidden'}>
        <section className="p-3.5 sm:p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
          <VanitySeedControls generationMode={generationMode} onChangeGenerationMode={(m) => { markEditedDuringRun(); setMeasuredSpeed(0); setIsBenchmarking(true); setGenerationMode(m) }} seedScanMode={seedScanMode} onChangeSeedScanMode={(s) => { markEditedDuringRun(); setMeasuredSpeed(0); setIsBenchmarking(true); setSeedScanMode(s) }} seedWordCount={seedWordCount} onChangeSeedWordCount={(wc) => { markEditedDuringRun(); setMeasuredSpeed(0); setIsBenchmarking(true); setSeedWordCount(wc) }} addressesPerSecond={effectiveSpeed} seedsPerSecond={seedsPerSec} disabled={false} />
          <div ref={planSectionRef} className="scroll-mt-4">
            <VanityAddressPlanPanel key={`plan-${resetNonce}`} effectiveSpeed={effectiveSpeed} attemptsCap={maxAttemptsCap} planRunMode={planRunMode} onChangePlanRunMode={(m) => { markEditedDuringRun(); setPlanRunMode(m) }} dropFulfilledPatterns={dropFulfilledPatterns} onChangeDropFulfilledPatterns={(d) => { markEditedDuringRun(); setDropFulfilledPatterns(d) }} onApplyPatterns={(nextPats, nextGroups) => applyPatternsChange(nextPats, nextGroups ?? [])} onAppendPatterns={(nextPats, nextGroups) => { const res = mergePlanPatternsIntoRows({ existingPatterns: latestPatternsRef.current, existingGroups: latestTargetGroupsRef.current, incomingPatterns: nextPats, incomingGroups: nextGroups }); applyPatternsChange(res.patterns, res.targetGroups); return { addedCount: res.addedCount, totalCount: res.patterns.length, capped: res.capped } }} onStartPlanRun={(nextPats, mode, drop, nextGroups) => { setPlanRunMode(mode); setDropFulfilledPatterns(drop); handleStart(confirmedOver24h, nextPats, mode, drop, nextGroups ?? []) }} disabled={false} />
          </div>
          <div ref={patternsSectionRef} className="scroll-mt-4">
            <VanityPatternList key={`patterns-${resetNonce}`} patterns={patterns} targetGroups={targetGroups} onChangePattern={handleChangePatternRow} onAddPattern={handleAddPatternRow} onRemovePattern={handleRemovePatternRow} onUpdateTargetGroups={handleUpdateTargetGroupsList} onStartWithPatterns={handleStartSingleList} onStartCurrent={handleStartCurrentList} validation={validation} effectiveSpeed={effectiveSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} />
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
        <VanityStickyDock isRunning={status === 'running'} startDisabled={!validation.valid || startBlocked} needsConfirmOver24h={exceeds24h && !confirmedOver24h} hasPendingChanges={hasPendingChanges} patternCount={patterns.length} matchCount={results.length} attempts={attempts} attemptsPerSecond={attemptsPerSecond} activeSection={activeJumpSection} onStart={() => handleStart(false)} onStop={() => { handleStopAll(); setStatus('stopped') }} onApplyChanges={() => handleStart(confirmedOver24h)} onJumpToSection={handleJumpToSection} />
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
