// components/vault/vanity-panel.tsx — 4-Tab Vanity generator (Search, Quick Start, Presets & History, Diagnostics) with collapsible live activity log under tab bar and 4Hz throttled UI updates
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertCircle, Bookmark, Cloud, CloudOff, Coins, Compass, Play, RefreshCw, RotateCcw, Search, Sparkles, Square } from 'lucide-react'
import { Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { LowSpecialnessAutoSavePauseModal, StorageLimitBanner } from '@/components/vault/storage-limit-banner'
import { VanityActivityLog, type VanityActivityLogLine } from '@/components/vault/vanity-activity-log'
import { VanityBase58Panel } from '@/components/vault/vanity-base58-panel'
import { VanityBenchmarkPanel } from '@/components/vault/vanity-benchmark-panel'
import { VanityDesignWizard } from '@/components/vault/vanity-design-wizard'
import { VanityHistoryTab } from '@/components/vault/vanity-history-tab'
import { VanityLinkBar } from '@/components/vault/vanity-link-bar'
import { VanityMyPresets } from '@/components/vault/vanity-my-presets'
import { VanityPatternList } from '@/components/vault/vanity-pattern-list'
import { VanityResultsList, type VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { VanitySafeguardsBar } from '@/components/vault/vanity-safeguards-bar'
import { VanitySeedControls, type VanitySecretGenerationMode } from '@/components/vault/vanity-seed-controls'
import { VanityStatsCard } from '@/components/vault/vanity-stats-card'
import { VanityWordToHex } from '@/components/vault/vanity-word-to-hex'
import { acquireWakeLock, AutoSaveQueueManager, computeMemoryGuardThresholdMb, DEFAULT_ROLLING_BUFFER_CAP, parseAutostartQueryParams, readAllowLinkAutostart, readCurrentHeapUsageMb, readRollingBufferCap, readStoredPref, VANITY_AUTO_SAVE_KEY, writeStoredPref } from '@/lib/autostart-manager'
import { autoSaveSingleVanityMatch } from '@/lib/vanity-auto-saver'
import type { BulkSaveProgress } from '@/lib/storage-backend'
import { computeAddressSpecialnessScore, readStorageManagementConfig } from '@/lib/storage-management'
import { addPatternToVanityList, compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatProbabilityReadout, getDefaultWorkerCount, MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_PATTERNS, MAX_VANITY_WORKERS, MIN_VANITY_WORKERS, type VanityPatternInput, type VanityPerPatternCounters, type VanityStopMode, type VanityStopReason } from '@/lib/vanity'
import { runVanityBenchmark } from '@/lib/vanity-pool'
import { runVanitySeedBenchmark } from '@/lib/vanity-seed-pool'
import { startVanityPool } from '@/lib/vanity-runner'
import { getAddressesPerSeedForScanMode, type VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { clearInProgressVanityRun, loadVanityHistory, loadVanityPresets, saveInProgressVanityRun, saveVanityHistory, saveVanityPresets, type SavedVanityPreset, type VanityRunHistoryEntry, type VanitySyncStatus } from '@/lib/vanity-presets'
import { hydrateAndSyncVanityPersistence, writeThroughClearRuns, writeThroughClearVanityMatches, writeThroughCreatePreset, writeThroughDeletePreset, writeThroughDeleteRun, writeThroughRecordRun, writeThroughRenamePreset } from '@/lib/vanity-sync'

type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'
export type VanitySectionTab = 'search' | 'quick-start' | 'presets-history' | 'diagnostics'
const DEFAULT_BASELINE_SPEED = 45000, DEFAULT_SEED_BASELINE_MAIN = 400, UI_NUMBER_INTERVAL_MS = 250

export const VanityPanel = (): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<VanitySectionTab>('search'), [chainMode, setChainMode] = useState<'evm' | 'base58'>('evm'), [funnelNotice, setFunnelNotice] = useState<string | null>(null)
  const [patterns, setPatterns] = useState<VanityPatternInput[]>([{ id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' }])
  const [generationMode, setGenerationMode] = useState<VanitySecretGenerationMode>('raw-key'), [seedScanMode, setSeedScanMode] = useState<VanitySeedScanMode>('main')
  const [workerCount, setWorkerCount] = useState<number>(4), [stopMode, setStopMode] = useState<VanityStopMode>('matches')
  const [targetMatches, setTargetMatches] = useState<number>(5), [targetSeconds, setTargetSeconds] = useState<number>(30), [maxRunMinutes, setMaxRunMinutes] = useState<number>(10), [maxAttemptsCap, setMaxAttemptsCap] = useState<number>(50_000_000)
  const [confirmedOver24h, setConfirmedOver24h] = useState<boolean>(false), [presets, setPresets] = useState<SavedVanityPreset[]>([]), [history, setHistory] = useState<VanityRunHistoryEntry[]>([])
  const [vanitySyncState, setVanitySyncState] = useState<VanitySyncStatus>('syncing'), [syncNotice, setSyncNotice] = useState<string | null>(null), [measuredSpeed, setMeasuredSpeed] = useState<number>(0), [isBenchmarking, setIsBenchmarking] = useState<boolean>(true)
  const [status, setStatus] = useState<GeneratorStatus>('idle'), [stopReason, setStopReason] = useState<VanityStopReason | null>(null), [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0), [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0), [results, setResults] = useState<VanityMatchEntry[]>([])
  const [logLines, setLogLines] = useState<VanityActivityLogLine[]>([]), [bestMatch, setBestMatch] = useState<{ len: number; targetLen: number; address: string } | null>(null), [workerSpeed, setWorkerSpeed] = useState<number>(0), [nearMissCount, setNearMissCount] = useState<number>(0)
  const [seedsPerSec, setSeedsPerSec] = useState<number>(0), [perWorkerSpeeds, setPerWorkerSpeeds] = useState<number[]>([]), [patternStats, setPatternStats] = useState<VanityPerPatternCounters>({}), [isLogPaused, setIsLogPaused] = useState<boolean>(false)
  const [autoSaveMatches, setAutoSaveMatches] = useState<boolean>(false), [autoSaveCapped, setAutoSaveCapped] = useState<boolean>(false), [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const [lowSpecialnessModalOpen, setLowSpecialnessModalOpen] = useState<boolean>(false), [lowSpecialnessCount, setLowSpecialnessCount] = useState<number>(0)
  const [sortParam, setSortParam] = useState<string>('attempts:asc'), [histSortParam, setHistSortParam] = useState<string>('time:desc')
  const [autostartQuery, setAutostartQuery] = useState<{ requested: boolean; delay: number; allowed: boolean }>({ requested: false, delay: 30, allowed: false })

  const poolRef = useRef<{ stop: () => void } | null>(null), benchRef = useRef<{ cancel: () => void } | null>(null), ringBufferRef = useRef<VanityActivityLogLine[]>([])
  const bestMatchRef = useRef<{ len: number; targetLen: number; address: string } | null>(null), workerSpeedRef = useRef<number>(0), nearMissRef = useRef<number>(0), patternStatsRef = useRef<VanityPerPatternCounters>({})
  const seedsPerSecRef = useRef<number>(0), perWorkerSpeedsRef = useRef<number[]>([]), latestNumbersRef = useRef<{ total: number; rate: number; elapsed: number }>({ total: 0, rate: 0, elapsed: 0 }), lastProgressFlushMsRef = useRef<number>(0)
  const sampleIdRef = useRef<number>(0), isLogPausedRef = useRef<boolean>(false), lastRafFlushMsRef = useRef<number>(0), rafIdRef = useRef<number | null>(null), seenMatchesRef = useRef<Set<string>>(new Set()), activeRunRef = useRef<Omit<VanityRunHistoryEntry, 'stopReason' | 'interrupted'> | null>(null)
  const autoSaveMatchesRef = useRef<boolean>(autoSaveMatches), autoSaveQueueRef = useRef<AutoSaveQueueManager>(new AutoSaveQueueManager(10_000)), wakeLockReleaseRef = useRef<(() => void) | null>(null), bufferCapRef = useRef<number>(DEFAULT_ROLLING_BUFFER_CAP)
  const lowSpecCountRef = useRef<number>(0), lowSpecConfirmedRef = useRef<boolean>(false)

  useEffect(() => { isLogPausedRef.current = isLogPaused; autoSaveMatchesRef.current = autoSaveMatches }, [isLogPaused, autoSaveMatches])
  const spawnWorker = useCallback(() => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }), [])
  const spawnSeedWorker = useCallback(() => new Worker(new URL('@/lib/vanity-seed-worker.ts', import.meta.url), { type: 'module' }), [])
  const runMongoSync = useCallback(async (): Promise<void> => {
    setVanitySyncState('syncing'); const res = await hydrateAndSyncVanityPersistence()
    setPresets(res.presets); setHistory(res.runs); if (res.matches.length > 0) setResults((prev) => { const seen = new Set(prev.map((m) => m.address.toLowerCase())); return [...prev, ...res.matches.filter((m) => !seen.has(m.address.toLowerCase()))] }); setVanitySyncState(res.syncState)
  }, [])

  useEffect(() => {
    let active = true
    const params = new URLSearchParams(window.location.search), q = parseAutostartQueryParams(params), allowed = readAllowLinkAutostart()
    if (!params.get('w') && !params.get('workers')) setWorkerCount(getDefaultWorkerCount())
    setPresets(loadVanityPresets()); setHistory(loadVanityHistory())
    setAutostartQuery({ requested: q.autostart, delay: q.delay, allowed })
    const rawSave = params.get('save') ?? params.get('autosave'), resolvedSave = rawSave === '1' || rawSave === 'true'
    setAutoSaveMatches(resolvedSave); autoSaveMatchesRef.current = resolvedSave; writeStoredPref(VANITY_AUTO_SAVE_KEY, resolvedSave); bufferCapRef.current = readRollingBufferCap()
    void hydrateAndSyncVanityPersistence().then((res) => { if (active) { setPresets(res.presets); setHistory(res.runs); if (res.matches.length > 0) setResults((prev) => { const seen = new Set(prev.map((m) => m.address.toLowerCase())); return [...prev, ...res.matches.filter((m) => !seen.has(m.address.toLowerCase()))] }); setVanitySyncState(res.syncState) } })
    return () => { active = false }
  }, [])

  const handleToggleAutoSave = (val: boolean): void => { autoSaveMatchesRef.current = val; setAutoSaveMatches(val); writeStoredPref(VANITY_AUTO_SAVE_KEY, val) }
  const applyPatternsChange = useCallback((updater: VanityPatternInput[] | ((prev: VanityPatternInput[]) => VanityPatternInput[])): void => {
    setConfirmedOver24h(false); seenMatchesRef.current.clear(); patternStatsRef.current = {}; setPatternStats({}); setPatterns(updater)
  }, [])

  const showFunnelToSearch = useCallback((msg: string): void => {
    setChainMode('evm'); setActiveTab('search'); setFunnelNotice(msg)
    setTimeout(() => setFunnelNotice((cur) => (cur === msg ? null : cur)), 4000)
  }, [])

  const handleAddPatternAndSwitch = useCallback((entry: VanityPatternInput, description: string): void => {
    applyPatternsChange((prev) => addPatternToVanityList(prev, entry)); showFunnelToSearch(description)
  }, [applyPatternsChange, showFunnelToSearch])

  const handleRunBenchmark = useCallback((): void => {
    benchRef.current?.cancel(); setIsBenchmarking(true)
    const onUp = (r: number): void => { if (r > 0) setMeasuredSpeed(r) }, onDone = (s: number): void => { setMeasuredSpeed(s); setIsBenchmarking(false); benchRef.current = null }
    benchRef.current = generationMode === 'seed-12'
      ? runVanitySeedBenchmark({ workerCount, scanMode: seedScanMode, durationMs: 3000, spawnWorker: spawnSeedWorker, onUpdate: onUp, onComplete: onDone })
      : runVanityBenchmark({ workerCount, durationMs: 3000, spawnWorker, onUpdate: onUp, onComplete: onDone })
  }, [generationMode, seedScanMode, workerCount, spawnWorker, spawnSeedWorker])

  useEffect(() => { handleRunBenchmark(); return () => { benchRef.current?.cancel(); benchRef.current = null } }, [handleRunBenchmark])

  const handleStopAll = useCallback((): void => {
    wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null
    benchRef.current?.cancel(); benchRef.current = null; setIsBenchmarking(false); poolRef.current?.stop(); poolRef.current = null
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
  }, [])
  useEffect(() => () => handleStopAll(), [handleStopAll])

  const validation = useMemo(() => compileVanityConfig({ patterns }), [patterns])
  const baselineSeedSpeed = DEFAULT_SEED_BASELINE_MAIN * getAddressesPerSeedForScanMode(seedScanMode) * workerCount
  const measuredModeSpeed = measuredSpeed > 0 ? measuredSpeed : (generationMode === 'seed-12' ? baselineSeedSpeed : DEFAULT_BASELINE_SPEED * workerCount)
  const expectedAttempts = validation.combinedExpectedAttempts, effectiveSpeed = attemptsPerSecond > 0 ? attemptsPerSecond : measuredModeSpeed
  const meanSeconds = expectedAttempts / Math.max(1, measuredModeSpeed), medianSeconds = meanSeconds * 0.693
  const over9Pos = validation.maxHexChars > 9, exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS || over9Pos, exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS && !over9Pos, startBlocked = (exceeds30d && !confirmedOver24h) || (exceeds24h && !confirmedOver24h)
  const probReadout = useMemo(() => formatProbabilityReadout(attempts, expectedAttempts), [attempts, expectedAttempts]), expectedMatches = attempts / Math.max(1, expectedAttempts)
  const shareState = useMemo(() => ({ patterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, sort: sortParam, histSort: histSortParam }), [patterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, autoSaveMatches, sortParam, histSortParam])

  const handleCreatePreset = async (preset: SavedVanityPreset): Promise<void> => {
    setPresets((prev) => saveVanityPresets([preset, ...prev.filter((p) => p.id !== preset.id)]))
    setVanitySyncState('syncing'); const ok = await writeThroughCreatePreset(preset); setVanitySyncState(ok ? 'synced' : 'offline')
  }

  const handleDispatchAutoSave = async (matchEntry: VanityMatchEntry, runId: string, verifiedAddr: string): Promise<void> => {
    const readLiveToggle = (): boolean => autoSaveMatchesRef.current === true && (typeof window === 'undefined' ? false : readStoredPref(VANITY_AUTO_SAVE_KEY, false))
    if (!readLiveToggle()) return
    const cfg = readStorageManagementConfig(), { score } = computeAddressSpecialnessScore(verifiedAddr, 'evm')
    if (score < cfg.cleanupSpecialnessThreshold) {
      lowSpecCountRef.current += 1
      if (lowSpecCountRef.current > cfg.autoSaveLowSpecialnessLimit && !lowSpecConfirmedRef.current) {
        setLowSpecialnessCount(lowSpecCountRef.current); setLowSpecialnessModalOpen(true); setAutoSaveCapped(true)
        setResults((prev) => prev.map((r) => r.id === matchEntry.id ? { ...r, syncStatus: 'Not saved' } : r))
        return
      }
    }
    autoSaveQueueRef.current.markSeen(verifiedAddr)
    const ok = await autoSaveSingleVanityMatch({ matchEntry, runId, labelPrefix: 'Vanity', setBulkProgress })
    if (ok && readLiveToggle()) {
      autoSaveQueueRef.current.confirmSaved(1)
      const confirmedNow = autoSaveQueueRef.current.getSavedCount()
      setHistory((prev) => { const cur = prev.find((r) => r.id === runId); if (!cur) return prev; const upd = { ...cur, savedCount: confirmedNow }; void writeThroughRecordRun(upd); return saveVanityHistory(prev.map((r) => (r.id === runId ? upd : r))) })
    }
    setResults((prev) => prev.map((r) => r.id === matchEntry.id ? { ...r, syncStatus: ok ? 'Saved' : (readLiveToggle() ? 'Not saved, retry' : 'Not saved') } : r))
  }

  const handleStart = (bypassConfirm: boolean = false, overridePatterns?: VanityPatternInput[]): void => {
    const activePatterns = overridePatterns ?? patterns, activeValidation = overridePatterns ? compileVanityConfig({ patterns: overridePatterns }) : validation
    const activeExpected = activeValidation.combinedExpectedAttempts, activeMeanSec = activeExpected / Math.max(1, measuredModeSpeed)
    const activeOver9 = activeValidation.maxHexChars > 9, activeExceeds24h = activeMeanSec > CONFIRM_EXPECTED_SECONDS || activeOver9, activeExceeds30d = activeMeanSec > MAX_ALLOWED_EXPECTED_SECONDS && !activeOver9, activeBlocked = (activeExceeds30d || activeExceeds24h) && !confirmedOver24h
    if (overridePatterns) applyPatternsChange(overridePatterns)
    if (!activeValidation.valid || (activeOver9 && !confirmedOver24h) || (!bypassConfirm && activeBlocked)) return
    if (bypassConfirm && activeExceeds24h) setConfirmedOver24h(true)
    bufferCapRef.current = readRollingBufferCap()
    handleStopAll(); seenMatchesRef.current.clear(); ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; patternStatsRef.current = {}; seedsPerSecRef.current = 0; perWorkerSpeedsRef.current = []; latestNumbersRef.current = { total: 0, rate: 0, elapsed: 0 }; lastProgressFlushMsRef.current = 0; lastRafFlushMsRef.current = 0; autoSaveQueueRef.current.resetRun(); lowSpecCountRef.current = 0; lowSpecConfirmedRef.current = false
    setErrorMessage(null); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setLogLines([]); setBestMatch(null); setNearMissCount(0); setSeedsPerSec(0); setPerWorkerSpeeds([]); setPatternStats({}); setAutoSaveCapped(false); setLowSpecialnessModalOpen(false); setLowSpecialnessCount(0); setBulkProgress(null); setStatus('running')
    void acquireWakeLock().then((rel) => { wakeLockReleaseRef.current = rel })
    const summaryText = activeValidation.compiledPatterns.map((c) => (c.customLabel ? `${c.customLabel} (${c.label})` : c.label)).join(' | ')
    const baseRun = { id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: new Date().toISOString(), patterns: [...activePatterns], patternSummary: summaryText, mode: generationMode === 'seed-12' ? 'seed' : Array.from(new Set(activeValidation.compiledPatterns.map((c) => c.mode))).join(', '), workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, attempts: 0, durationMs: 0, speed: effectiveSpeed, matchCount: 0 }
    activeRunRef.current = baseRun; saveInProgressVanityRun(baseRun)

    poolRef.current = startVanityPool({
      generationMode, seedScanMode, patterns: activeValidation.compiledPatterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, spawnWorker, spawnSeedWorker, runId: baseRun.id,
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
        const readLiveToggle = (): boolean => autoSaveMatchesRef.current === true && (typeof window === 'undefined' ? false : readStoredPref(VANITY_AUTO_SAVE_KEY, false))
        const hasSecret = matchEntry.secretType === 'seed' ? Boolean(matchEntry.seedPhrase?.trim()) : Boolean(matchEntry.privateKey?.trim())
        const entryWithSync: VanityMatchEntry = { ...matchEntry, syncStatus: readLiveToggle() && hasSecret ? 'Pending' : 'Not saved' }
        setResults((prev) => [entryWithSync, ...prev.filter((r) => r.address.toLowerCase() !== keyLower)].slice(0, bufferCapRef.current))
        void handleDispatchAutoSave(entryWithSync, baseRun.id, matchEntry.address)
      },
      onStopped: (total, elapsed, reason) => {
        wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; activeRunRef.current = null; clearInProgressVanityRun()
        setAttempts(total); setElapsedMs(elapsed); setNearMissCount(nearMissRef.current); setPatternStats({ ...patternStatsRef.current }); setStopReason(reason); setStatus('stopped')
        const entry: VanityRunHistoryEntry = { ...baseRun, source: 'vanity', attempts: total, durationMs: elapsed, speed: elapsed > 0 ? Math.round((total / elapsed) * 1000) : effectiveSpeed, stopReason: reason, interrupted: false, matchCount: seenMatchesRef.current.size, savedCount: autoSaveQueueRef.current.getSavedCount() }
        setHistory((prev) => saveVanityHistory([entry, ...prev.filter((r) => r.id !== entry.id)])); void writeThroughRecordRun(entry).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline'))
      },
      onError: (msg) => { wakeLockReleaseRef.current?.(); wakeLockReleaseRef.current = null; setErrorMessage(msg); setStatus('error') },
    })
  }

  const handleResetToNewPattern = (): void => {
    handleStopAll(); seenMatchesRef.current.clear(); setErrorMessage(null); setStopReason(null); setAttempts(0); setElapsedMs(0); setBulkProgress(null); setStatus('idle')
    applyPatternsChange([{ id: `pat-${Date.now()}`, mode: 'prefix', prefix: '', suffix: '', label: '' }])
  }

  return (
    <div className="space-y-4">
      <StorageLimitBanner />
      <LowSpecialnessAutoSavePauseModal open={lowSpecialnessModalOpen} lowSpecialnessCount={lowSpecialnessCount} thresholdCount={readStorageManagementConfig().autoSaveLowSpecialnessLimit} specialnessCutoff={readStorageManagementConfig().cleanupSpecialnessThreshold} onContinueAutoSave={() => { lowSpecConfirmedRef.current = true; setLowSpecialnessModalOpen(false); setAutoSaveCapped(false) }} onDisableAutoSave={() => { handleToggleAutoSave(false); setLowSpecialnessModalOpen(false) }} />
      <AutostartCountdownBanner isAutostartRequested={autostartQuery.requested} delaySeconds={autostartQuery.delay} isAllowed={autostartQuery.allowed} isRunning={status === 'running'} onStartNow={() => handleStart(true)} onCancel={() => setAutostartQuery((p) => ({ ...p, requested: false }))} />
      <VanityLinkBar mode="banner" shareState={shareState} savedPresets={presets} onApplyParsedUrl={(p) => { if (p.patterns?.length) applyPatternsChange(p.patterns); if (p.workers) setWorkerCount(p.workers); if (p.stop) setStopMode(p.stop); if (p.n) setTargetMatches(p.n); if (p.secs) setTargetSeconds(p.secs); if (p.t) setMaxRunMinutes(p.t); if (p.max !== undefined) setMaxAttemptsCap(p.max); if (p.sort) setSortParam(p.sort); if (p.histSort) setHistSortParam(p.histSort) }} />
      <BulkSaveProgressBar progress={bulkProgress} label="Vanity Auto-Save Bulk Sync" />

      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 p-3 rounded-lg border border-slate-800 bg-slate-900/75">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
            <button type="button" onClick={() => setChainMode('evm')} className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'evm' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Sparkles className="w-3.5 h-3.5 inline mr-1" />EVM Hex (0x)</button>
            <button type="button" onClick={() => { setChainMode('base58'); setActiveTab('search') }} className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded cursor-pointer ${chainMode === 'base58' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}><Coins className="w-3.5 h-3.5 inline mr-1" />Base58 (BTC / SOL / TRX)</button>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono">
            <span>Workers:</span>
            <div role="group" aria-label="Global worker count" className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
              {Array.from({ length: MAX_VANITY_WORKERS - MIN_VANITY_WORKERS + 1 }, (_, i) => MIN_VANITY_WORKERS + i).map((w) => (
                <button key={w} type="button" onClick={() => { setIsBenchmarking(true); setWorkerCount(w) }} className={`px-2 py-1 text-xs font-mono rounded cursor-pointer transition-colors ${workerCount === w ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-slate-800/80 hover:text-slate-100'}`}>{w}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <Eip8117ToggleButton compact />
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border ${vanitySyncState === 'synced' ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : 'border-slate-800 bg-slate-900 text-slate-400'}`}>{vanitySyncState === 'offline' ? <CloudOff className="w-3.5 h-3.5" /> : <Cloud className="w-3.5 h-3.5" />}<span>{vanitySyncState === 'synced' ? 'MongoDB Synced' : 'Syncing…'}</span></span>
          <button type="button" onClick={() => void runMongoSync()} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-slate-100 cursor-pointer"><RefreshCw className="w-3 h-3" /><span>Sync</span></button>
          <span className="inline-flex items-center gap-1.5 text-slate-300">{status === 'running' && <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sky-400 motion-safe:animate-pulse motion-reduce:animate-none" />}<span>Status: <strong className={status === 'running' ? 'text-sky-400' : 'text-slate-400'}>{status.toUpperCase()}</strong></span></span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 border-b border-slate-800 pb-2.5">
        <button type="button" onClick={() => setActiveTab('search')} className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'search' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900/70 text-slate-300 border border-slate-800 hover:bg-slate-800'}`}><Search className="w-3.5 h-3.5 shrink-0" /><span className="truncate">1. Search ({patterns.length})</span></button>
        <button type="button" onClick={() => setActiveTab('quick-start')} className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'quick-start' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900/70 text-slate-300 border border-slate-800 hover:bg-slate-800'}`}><Compass className="w-3.5 h-3.5 shrink-0" /><span className="truncate">2. Quick Start</span></button>
        <button type="button" onClick={() => setActiveTab('presets-history')} className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'presets-history' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900/70 text-slate-300 border border-slate-800 hover:bg-slate-800'}`}><Bookmark className="w-3.5 h-3.5 shrink-0" /><span className="truncate">3. Presets ({presets.length}/{history.length})</span></button>
        <button type="button" onClick={() => setActiveTab('diagnostics')} className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer ${activeTab === 'diagnostics' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900/70 text-slate-300 border border-slate-800 hover:bg-slate-800'}`}><Activity className="w-3.5 h-3.5 shrink-0" /><span className="truncate">4. Diagnostics</span></button>
      </div>

      {status === 'running' && <VanityActivityLog lines={logLines} bestMatch={bestMatch} workerAttemptsPerSec={workerSpeed} seedsPerSec={seedsPerSec} generationMode={generationMode} workerCount={workerCount} perWorkerSpeeds={perWorkerSpeeds} elapsedMs={elapsedMs} nearMissCount={nearMissCount} isLogPaused={isLogPaused} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; setLogLines([]); setBestMatch(null); setNearMissCount(0) }} />}
      {funnelNotice && activeTab === 'search' && <div role="status" className="px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-200 flex items-center justify-between"><span>✓ {funnelNotice}</span><button type="button" onClick={() => setFunnelNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">Dismiss</button></div>}

      {activeTab === 'search' && (
        chainMode === 'base58' ? <VanityBase58Panel /> : (
          <div className="space-y-5">
            <section className="p-3.5 sm:p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
              <VanitySeedControls generationMode={generationMode} onChangeGenerationMode={(m) => { setMeasuredSpeed(0); setIsBenchmarking(true); setGenerationMode(m) }} seedScanMode={seedScanMode} onChangeSeedScanMode={(s) => { setMeasuredSpeed(0); setIsBenchmarking(true); setSeedScanMode(s) }} addressesPerSecond={effectiveSpeed} disabled={status === 'running'} />
              <VanityPatternList patterns={patterns} onChangePattern={(idx, next) => applyPatternsChange((p) => p.map((item, i) => i === idx ? next : item))} onAddPattern={() => { if (patterns.length < MAX_VANITY_PATTERNS) applyPatternsChange((p) => [...p, { id: `pat-${Date.now()}`, mode: 'prefix', prefix: '', suffix: '' }]) }} onRemovePattern={(idx) => { if (patterns.length > 1) applyPatternsChange((p) => p.filter((_, i) => i !== idx)) }} onStartWithPatterns={(nextPats) => handleStart(confirmedOver24h, nextPats)} onResetNewPattern={handleResetToNewPattern} onStartCurrent={() => handleStart(false)} workerCount={workerCount} onChangeWorkerCount={(c) => { setIsBenchmarking(true); setWorkerCount(c) }} validation={validation} effectiveSpeed={measuredModeSpeed} confirmedOver9={confirmedOver24h} onChangeConfirmedOver9={setConfirmedOver24h} patternStats={patternStats} disabled={false} />
              <VanitySafeguardsBar stopMode={stopMode} onChangeStopMode={setStopMode} targetMatches={targetMatches} onChangeTargetMatches={setTargetMatches} targetSeconds={targetSeconds} onChangeTargetSeconds={setTargetSeconds} maxRunMinutes={maxRunMinutes} onChangeMaxRunMinutes={setMaxRunMinutes} maxAttemptsCap={maxAttemptsCap} onChangeMaxAttemptsCap={setMaxAttemptsCap} meanSeconds={meanSeconds} medianSeconds={medianSeconds} confirmedOver24h={confirmedOver24h} onChangeConfirmedOver24h={setConfirmedOver24h} measuredSpeed={measuredModeSpeed} isBenchmarking={isBenchmarking} onRunBenchmark={handleRunBenchmark} isRunning={status === 'running'} elapsedMs={elapsedMs} attempts={attempts} />
              {(errorMessage || !validation.valid) && <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md"><AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage ?? validation.error}</span></div>}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                <button type="button" disabled={!validation.valid || startBlocked} onClick={() => handleStart(false)} className="w-full sm:w-auto justify-center inline-flex items-center gap-2 px-4 py-2.5 sm:py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>{status === 'running' ? 'Restart with Pattern & Auto-Save' : 'Start & Auto-Save to DB'}</span></button>
                <button type="button" disabled={status !== 'running'} onClick={handleStopAll} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
                <button type="button" onClick={handleResetToNewPattern} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-sky-200 bg-sky-950/50 border border-sky-700/60 rounded-lg hover:bg-sky-900/50 cursor-pointer"><Sparkles className="w-3.5 h-3.5 text-sky-400" /><span>New Pattern</span></button>
                <button type="button" onClick={() => { handleStopAll(); seenMatchesRef.current.clear(); setStopReason(null); setAttempts(0); setElapsedMs(0); setBulkProgress(null); setStatus('idle') }} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>Reset Counters</span></button>
                <label title="All found vanity matches (address and secret) are automatically saved directly to your MongoDB database and Wallets list." className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-700/50 bg-emerald-950/30 text-xs text-emerald-300 cursor-pointer select-none"><input type="checkbox" checked={autoSaveMatches} onChange={(e) => handleToggleAutoSave(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-emerald-400 cursor-pointer" /><span>Auto-save found matches to DB</span></label>
              </div>
            </section>
            <VanityStatsCard probText={probReadout.text} probBarPct={probReadout.barPct} expectedAttempts={expectedAttempts} expectedMatches={expectedMatches} meanSeconds={meanSeconds} medianSeconds={medianSeconds} matchCount={results.length} attempts={attempts} attemptsPerSecond={attemptsPerSecond} effectiveSpeed={effectiveSpeed} stopReason={stopReason} elapsedMs={elapsedMs} autoSavePaused={autoSaveCapped} />
            <VanityResultsList results={results} isGeneratorRunning={status === 'running'} activeRunId={activeRunRef.current?.id ?? null} sortParam={sortParam} onSortParamChange={setSortParam} onUpdateMatchStatuses={(updates) => setResults((prev) => prev.map((r) => updates[r.id] ? { ...r, syncStatus: updates[r.id] } : r))} onClearResults={() => { seenMatchesRef.current.clear(); setResults([]); void writeThroughClearVanityMatches() }} />
          </div>
        )
      )}

      {activeTab === 'quick-start' && (
        <div className="space-y-5">
          <VanityDesignWizard validation={validation} effectiveSpeed={effectiveSpeed} meanSeconds={meanSeconds} medianSeconds={medianSeconds} confirmedOver24h={confirmedOver24h} onChangeConfirmedOver24h={setConfirmedOver24h} isRunning={status === 'running'} onApplyPatterns={(nextPats) => applyPatternsChange(nextPats)} onAddGoalPattern={(entry) => handleAddPatternAndSwitch(entry, `Added "${entry.label ?? entry.prefix}" to Search pattern list`)} onSwitchToSearch={() => { setChainMode('evm'); setActiveTab('search') }} onStart={() => { showFunnelToSearch('Started guided vanity search'); handleStart(false) }} onStop={handleStopAll} latestMatch={results[0] ?? null} matchCount={results.length} />
          <VanityWordToHex effectiveSpeed={effectiveSpeed} patternCount={patterns.length} disabled={false} onAddHexCandidate={(hex, mode) => handleAddPatternAndSwitch({ id: `pat-${Date.now()}`, mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '', label: `Leet ${hex}`, labelAuto: true }, `Added Word-to-Hex 0x${hex.toUpperCase()} (${mode}) to Search`)} onStartWithCandidate={(hex, mode, wordLabel) => { const entry: VanityPatternInput = { id: `pat-${Date.now()}`, mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '', label: wordLabel.slice(0, 30), labelAuto: true }; showFunnelToSearch(`Started Word-to-Hex 0x${hex.toUpperCase()} (${mode})`); handleStart(true, [entry]) }} />
        </div>
      )}

      {activeTab === 'presets-history' && (
        <div className="space-y-5">
          <VanityLinkBar mode="controls" shareState={shareState} savedPresets={presets} onApplyParsedUrl={() => {}} />
          <VanityMyPresets disabled={false} presets={presets} onSavePreset={(name) => void handleCreatePreset({ id: `pr-${Date.now()}`, name, patterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, updatedAt: new Date().toISOString() })} onApplyPreset={(pr) => { applyPatternsChange(pr.patterns); setWorkerCount(pr.workerCount); setStopMode(pr.stopMode); setTargetMatches(pr.targetMatches); setMaxRunMinutes(pr.maxRunMinutes); setMaxAttemptsCap(pr.maxAttemptsCap); showFunnelToSearch(`Loaded preset "${pr.name}" into Search`) }} onStartPreset={(pr) => { setWorkerCount(pr.workerCount); setStopMode(pr.stopMode); setTargetMatches(pr.targetMatches); setMaxRunMinutes(pr.maxRunMinutes); setMaxAttemptsCap(pr.maxAttemptsCap); showFunnelToSearch(`Started preset "${pr.name}"`); handleStart(true, pr.patterns) }} onRenamePreset={(id, name) => { setPresets((p) => saveVanityPresets(p.map((x) => x.id === id ? { ...x, name } : x))); void writeThroughRenamePreset(id, name) }} onDeletePreset={(id) => { setPresets((p) => saveVanityPresets(p.filter((x) => x.id !== id))); void writeThroughDeletePreset(id) }} onSyncPresets={async () => { await runMongoSync(); setSyncNotice('Synced'); setTimeout(() => setSyncNotice(null), 2500) }} syncStatus={syncNotice} />
          <VanityHistoryTab history={history} sortParam={histSortParam} onSortParamChange={setHistSortParam} onRerunEntry={(e) => { setWorkerCount(e.workerCount); setStopMode(e.stopMode); setTargetMatches(e.targetMatches); showFunnelToSearch(`Rerunning "${e.patternSummary}"`); handleStart(true, e.patterns) }} onSaveEntryAsPreset={(e) => void handleCreatePreset({ id: `pr-${Date.now()}`, name: e.patternSummary.slice(0, 32), patterns: e.patterns, workerCount: e.workerCount, stopMode: e.stopMode, targetMatches: e.targetMatches, targetSeconds: e.targetSeconds, maxRunMinutes: e.maxRunMinutes, maxAttemptsCap: e.maxAttemptsCap, updatedAt: new Date().toISOString() })} onDeleteEntry={(id) => { setHistory((prev) => saveVanityHistory(prev.filter((h) => h.id !== id))); void writeThroughDeleteRun(id) }} onClearHistory={() => { setHistory(saveVanityHistory([])); void writeThroughClearRuns() }} />
        </div>
      )}

      {activeTab === 'diagnostics' && <div className="space-y-5"><VanityBenchmarkPanel patterns={validation.compiledPatterns} seedScanMode={seedScanMode} disabled={status === 'running'} /></div>}
    </div>
  )
}
