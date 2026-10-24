// components/vault/vanity-panel.tsx — Multi-pattern vanity generator with MongoDB write-through presets/runs, per-pattern counters, and URL sync
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Cloud, CloudOff, History, Play, RefreshCw, RotateCcw, Sparkles, Square } from 'lucide-react'
import { VanityActivityLog, type VanityActivityLogLine } from '@/components/vault/vanity-activity-log'
import { VanityHistoryTab } from '@/components/vault/vanity-history-tab'
import { VanityLinkBar } from '@/components/vault/vanity-link-bar'
import { VanityMyPresets } from '@/components/vault/vanity-my-presets'
import { VanityPatternList } from '@/components/vault/vanity-pattern-list'
import { VanityResultsList, type VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { VanitySafeguardsBar } from '@/components/vault/vanity-safeguards-bar'
import { VanityWordToHex } from '@/components/vault/vanity-word-to-hex'
import { compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatDurationEta, formatProbabilityReadout, getDefaultWorkerCount, MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_PATTERNS, verifyAndFormatMatch, type VanityPatternInput, type VanityPerPatternCounters, type VanityStopMode, type VanityStopReason } from '@/lib/vanity'
import { createVanityWorkerPool, runVanityBenchmark } from '@/lib/vanity-pool'
import { clearInProgressVanityRun, loadVanityHistory, loadVanityPresets, saveInProgressVanityRun, saveVanityHistory, saveVanityPresets, type HexPlacementMode, type SavedVanityPreset, type VanityRunHistoryEntry, type VanitySyncStatus } from '@/lib/vanity-presets'
import { hydrateAndSyncVanityPersistence, writeThroughClearRuns, writeThroughCreatePreset, writeThroughDeletePreset, writeThroughDeleteRun, writeThroughRecordRun, writeThroughRenamePreset } from '@/lib/vanity-sync'
import type { VanityUrlParseResult } from '@/lib/vanity-url'

type GeneratorStatus = 'idle' | 'running' | 'stopped' | 'error'
const DEFAULT_BASELINE_SPEED_PER_WORKER = 45000

export const VanityPanel = (): React.ReactElement => {
  const [activeTab, setActiveTab] = useState<'generator' | 'history'>('generator')
  const [patterns, setPatterns] = useState<VanityPatternInput[]>([{ id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' }, { id: 'pat-1', mode: 'suffix', prefix: '', suffix: 'beef' }])
  const [workerCount, setWorkerCount] = useState<number>(() => getDefaultWorkerCount())
  const [stopMode, setStopMode] = useState<VanityStopMode>('matches')
  const [targetMatches, setTargetMatches] = useState<number>(5)
  const [targetSeconds, setTargetSeconds] = useState<number>(30)
  const [maxRunMinutes, setMaxRunMinutes] = useState<number>(10)
  const [maxAttemptsCap, setMaxAttemptsCap] = useState<number>(50_000_000)
  const [confirmedOver24h, setConfirmedOver24h] = useState<boolean>(false)
  const [presets, setPresets] = useState<SavedVanityPreset[]>(() => loadVanityPresets())
  const [history, setHistory] = useState<VanityRunHistoryEntry[]>(() => loadVanityHistory())
  const [vanitySyncState, setVanitySyncState] = useState<VanitySyncStatus>('syncing')
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
  const [measuredSpeed, setMeasuredSpeed] = useState<number>(0)
  const [isBenchmarking, setIsBenchmarking] = useState<boolean>(true)
  const [status, setStatus] = useState<GeneratorStatus>('idle')
  const [stopReason, setStopReason] = useState<VanityStopReason | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0)
  const [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [results, setResults] = useState<VanityMatchEntry[]>([])
  const [logLines, setLogLines] = useState<VanityActivityLogLine[]>([])
  const [bestMatch, setBestMatch] = useState<{ len: number; targetLen: number; address: string } | null>(null)
  const [workerSpeed, setWorkerSpeed] = useState<number>(0)
  const [nearMissCount, setNearMissCount] = useState<number>(0)
  const [patternStats, setPatternStats] = useState<VanityPerPatternCounters>({})
  const [isLogPaused, setIsLogPaused] = useState<boolean>(false)

  const poolRef = useRef<{ stop: () => void; workerCount: number } | null>(null)
  const benchRef = useRef<{ cancel: () => void } | null>(null)
  const ringBufferRef = useRef<VanityActivityLogLine[]>([])
  const bestMatchRef = useRef<{ len: number; targetLen: number; address: string } | null>(null)
  const workerSpeedRef = useRef<number>(0)
  const nearMissRef = useRef<number>(0)
  const patternStatsRef = useRef<VanityPerPatternCounters>({})
  const sampleIdRef = useRef<number>(0)
  const isLogPausedRef = useRef<boolean>(false)
  const lastRafFlushMsRef = useRef<number>(0)
  const rafIdRef = useRef<number | null>(null)
  const seenMatchesRef = useRef<Set<string>>(new Set())
  const activeRunRef = useRef<Omit<VanityRunHistoryEntry, 'stopReason' | 'interrupted'> | null>(null)

  useEffect(() => { isLogPausedRef.current = isLogPaused }, [isLogPaused])
  const spawnWorker = useCallback(() => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }), [])
  const runMongoSync = useCallback(async (): Promise<void> => {
    setVanitySyncState('syncing'); const res = await hydrateAndSyncVanityPersistence()
    setPresets(res.presets); setHistory(res.runs); setVanitySyncState(res.syncState)
  }, [])

  useEffect(() => {
    let active = true
    void hydrateAndSyncVanityPersistence().then((res) => { if (active) { setPresets(res.presets); setHistory(res.runs); setVanitySyncState(res.syncState) } })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const flushInterrupted = (): void => {
      const snap = activeRunRef.current; if (!snap) return
      activeRunRef.current = null; clearInProgressVanityRun()
      const entry: VanityRunHistoryEntry = { ...snap, stopReason: 'Interrupted by reload', interrupted: true }
      saveVanityHistory([entry, ...loadVanityHistory().filter((r) => r.id !== entry.id)]); void writeThroughRecordRun(entry, true)
    }
    window.addEventListener('beforeunload', flushInterrupted); window.addEventListener('pagehide', flushInterrupted)
    return () => { window.removeEventListener('beforeunload', flushInterrupted); window.removeEventListener('pagehide', flushInterrupted) }
  }, [])

  const applyPatternsChange = useCallback((updater: VanityPatternInput[] | ((prev: VanityPatternInput[]) => VanityPatternInput[])): void => {
    setConfirmedOver24h(false); seenMatchesRef.current.clear(); patternStatsRef.current = {}; setPatternStats({}); setResults([]); setPatterns(updater)
  }, [])

  const handleRunBenchmark = useCallback((): void => {
    benchRef.current?.cancel(); setIsBenchmarking(true)
    benchRef.current = runVanityBenchmark({ workerCount, durationMs: 3000, spawnWorker, onUpdate: (r) => { if (r > 0) setMeasuredSpeed(r) }, onComplete: (s) => { setMeasuredSpeed(s); setIsBenchmarking(false); benchRef.current = null } })
  }, [workerCount, spawnWorker])

  useEffect(() => {
    benchRef.current?.cancel()
    benchRef.current = runVanityBenchmark({ workerCount, durationMs: 3000, spawnWorker, onUpdate: (r) => { if (r > 0) setMeasuredSpeed(r) }, onComplete: (s) => { setMeasuredSpeed(s); setIsBenchmarking(false); benchRef.current = null } })
    return () => { benchRef.current?.cancel(); benchRef.current = null }
  }, [workerCount, spawnWorker])

  const handleStopAll = useCallback((): void => {
    benchRef.current?.cancel(); benchRef.current = null; setIsBenchmarking(false); poolRef.current?.stop(); poolRef.current = null
    if (rafIdRef.current !== null) { cancelAnimationFrame(rafIdRef.current); rafIdRef.current = null }
  }, [])
  useEffect(() => () => handleStopAll(), [handleStopAll])

  const handleApplyParsedUrl = useCallback((parsed: VanityUrlParseResult): void => {
    if (parsed.patterns?.length) applyPatternsChange(parsed.patterns)
    if (parsed.workerCount !== undefined) setWorkerCount(parsed.workerCount)
    if (parsed.stopMode !== undefined) setStopMode(parsed.stopMode)
    if (parsed.targetMatches !== undefined) setTargetMatches(parsed.targetMatches)
    if (parsed.maxRunMinutes !== undefined) setMaxRunMinutes(parsed.maxRunMinutes)
    if (parsed.maxAttemptsCap !== undefined) setMaxAttemptsCap(parsed.maxAttemptsCap)
  }, [applyPatternsChange])

  const validation = useMemo(() => compileVanityConfig({ patterns }), [patterns])
  const expectedAttempts = validation.combinedExpectedAttempts
  const effectiveSpeed = attemptsPerSecond > 0 ? attemptsPerSecond : measuredSpeed > 0 ? measuredSpeed : DEFAULT_BASELINE_SPEED_PER_WORKER * workerCount
  const meanSeconds = expectedAttempts / Math.max(1, effectiveSpeed)
  const medianSeconds = meanSeconds * 0.693
  const exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS
  const exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS
  const startBlockedBySafeguard = exceeds30d || (exceeds24h && !confirmedOver24h)
  const probReadout = useMemo(() => formatProbabilityReadout(attempts, expectedAttempts), [attempts, expectedAttempts])
  const expectedMatches = attempts / Math.max(1, expectedAttempts)
  const shareState = useMemo(() => ({ patterns, workerCount, stopMode, targetMatches, maxRunMinutes, maxAttemptsCap }), [patterns, workerCount, stopMode, targetMatches, maxRunMinutes, maxAttemptsCap])

  const handleAddHexCandidate = (hex: string, mode: HexPlacementMode): void => {
    const entry: VanityPatternInput = { id: `pat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '' }
    applyPatternsChange((prev) => {
      const emptyIdx = prev.findIndex((p) => !p.prefix && !p.suffix && !p.freeChars)
      return emptyIdx !== -1 ? prev.map((item, i) => (i === emptyIdx ? entry : item)) : prev.length >= MAX_VANITY_PATTERNS ? prev : [...prev, entry]
    })
  }

  const handleCreatePreset = async (preset: SavedVanityPreset): Promise<void> => {
    setPresets((prev) => saveVanityPresets([preset, ...prev.filter((p) => p.id !== preset.id)]))
    setVanitySyncState('syncing'); const ok = await writeThroughCreatePreset(preset); setVanitySyncState(ok ? 'synced' : 'offline')
  }

  const handleStart = (): void => {
    if (!validation.valid) { setErrorMessage(validation.error); return }
    if (exceeds30d) { setErrorMessage('Pattern too hard for the browser, shorten it'); return }
    if (exceeds24h && !confirmedOver24h) { setErrorMessage('Confirm the >24h expected time checkbox before starting.'); return }
    handleStopAll(); seenMatchesRef.current.clear(); ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; patternStatsRef.current = {}
    setErrorMessage(null); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setResults([]); setLogLines([]); setBestMatch(null); setNearMissCount(0); setPatternStats({}); setStatus('running')
    const baseRun = { id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: new Date().toISOString(), patterns: [...patterns], patternSummary: validation.compiledPatterns.map((c) => c.label).join(' | '), mode: Array.from(new Set(validation.compiledPatterns.map((c) => c.mode))).join(', '), workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, attempts: 0, durationMs: 0, speed: effectiveSpeed, matchCount: 0 }
    activeRunRef.current = baseRun; saveInProgressVanityRun(baseRun)

    poolRef.current = createVanityWorkerPool({
      patterns: validation.compiledPatterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunSeconds: maxRunMinutes * 60, maxAttempts: maxAttemptsCap, spawnWorker,
      onProgress: (total, rate, elapsed, stats) => {
        setAttempts(total); setAttemptsPerSecond(rate); setElapsedMs(elapsed); if (rate > 0) setMeasuredSpeed(rate)
        if (activeRunRef.current) { activeRunRef.current = { ...activeRunRef.current, attempts: total, durationMs: elapsed, speed: rate || effectiveSpeed, matchCount: seenMatchesRef.current.size }; saveInProgressVanityRun(activeRunRef.current) }
        if (stats) {
          nearMissRef.current = stats.totalNearMisses; patternStatsRef.current = stats.perPatternStats
          setNearMissCount(stats.totalNearMisses); setPatternStats(stats.perPatternStats)
          if (stats.bestMatch) { bestMatchRef.current = { len: stats.bestMatch.matchedPrefixLen, targetLen: stats.bestMatch.targetLen, address: stats.bestMatch.address }; setBestMatch({ ...bestMatchRef.current }) }
        }
      },
      onSample: (sample, wSpeed, stats) => {
        workerSpeedRef.current = wSpeed; nearMissRef.current = stats.totalNearMisses; patternStatsRef.current = stats.perPatternStats
        if (stats.bestMatch) bestMatchRef.current = { len: stats.bestMatch.matchedPrefixLen, targetLen: stats.bestMatch.targetLen, address: stats.bestMatch.address }
        if (!isLogPausedRef.current) {
          sampleIdRef.current += 1; const now = new Date()
          ringBufferRef.current = [{ id: sampleIdRef.current, timeText: `${now.toTimeString().slice(0, 8)}.${now.getMilliseconds().toString().padStart(3, '0')}`, ...sample }, ...ringBufferRef.current.slice(0, 49)]
        }
        if (rafIdRef.current === null) {
          rafIdRef.current = window.requestAnimationFrame((now) => {
            rafIdRef.current = null; if (now - lastRafFlushMsRef.current < 200) return; lastRafFlushMsRef.current = now
            setLogLines([...ringBufferRef.current]); setBestMatch(bestMatchRef.current ? { ...bestMatchRef.current } : null); setWorkerSpeed(workerSpeedRef.current); setNearMissCount(nearMissRef.current); setPatternStats({ ...patternStatsRef.current })
          })
        }
      },
      onFound: (address, privateKey, matchedPattern, highlightRanges, total, elapsed) => {
        const verified = verifyAndFormatMatch(privateKey, address)
        const keyLower = verified.toLowerCase(); if (seenMatchesRef.current.has(keyLower)) return
        seenMatchesRef.current.add(keyLower); setAttempts(total); setElapsedMs(elapsed)
        if (activeRunRef.current) { activeRunRef.current = { ...activeRunRef.current, attempts: total, durationMs: elapsed, matchCount: seenMatchesRef.current.size }; saveInProgressVanityRun(activeRunRef.current) }
        setResults((prev) => prev.some((r) => r.address.toLowerCase() === keyLower) ? prev : [{ id: `match-${Date.now()}-${prev.length}`, address: verified, privateKey, matchedPattern, highlightRanges, attempts: total, elapsedMs: elapsed }, ...prev])
      },
      onStopped: (total, elapsed, reason, stats) => {
        activeRunRef.current = null; clearInProgressVanityRun(); setAttempts(total); setElapsedMs(elapsed); setStopReason(reason); setStatus('stopped')
        if (stats) { setNearMissCount(stats.totalNearMisses); setPatternStats(stats.perPatternStats); if (stats.bestMatch) setBestMatch({ len: stats.bestMatch.matchedPrefixLen, targetLen: stats.bestMatch.targetLen, address: stats.bestMatch.address }) }
        const speed = stats?.totalSpeed || (elapsed > 0 ? Math.round((total / elapsed) * 1000) : effectiveSpeed)
        const entry: VanityRunHistoryEntry = { ...baseRun, attempts: total, durationMs: elapsed, speed, stopReason: reason, interrupted: false, matchCount: seenMatchesRef.current.size }
        setHistory((prev) => saveVanityHistory([entry, ...prev.filter((r) => r.id !== entry.id)])); setVanitySyncState('syncing')
        void writeThroughRecordRun(entry).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline'))
      },
      onError: (msg) => { activeRunRef.current = null; clearInProgressVanityRun(); setErrorMessage(msg); setStatus('error') },
    })
  }

  return (
    <div className="space-y-5">
      <VanityLinkBar shareState={shareState} savedPresets={presets} onApplyParsedUrl={handleApplyParsedUrl} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-1 gap-1">
          <button type="button" onClick={() => setActiveTab('generator')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${activeTab === 'generator' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-slate-100'}`}><Sparkles className="w-3.5 h-3.5" /><span>Vanity Generator</span></button>
          <button type="button" onClick={() => setActiveTab('history')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${activeTab === 'history' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-slate-100'}`}><History className="w-3.5 h-3.5" /><span>Run History ({history.length})</span></button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border ${vanitySyncState === 'synced' ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : vanitySyncState === 'syncing' ? 'border-sky-700/60 bg-sky-950/30 text-sky-300' : 'border-amber-700/60 bg-amber-950/30 text-amber-300'}`}>
            {vanitySyncState === 'offline' ? <CloudOff className="w-3.5 h-3.5" /> : <Cloud className="w-3.5 h-3.5" />}
            <span>{vanitySyncState === 'synced' ? 'MongoDB Synced' : vanitySyncState === 'syncing' ? 'Syncing MongoDB…' : 'Offline Cache'}</span>
          </span>
          <button type="button" onClick={() => void runMongoSync()} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-slate-100 cursor-pointer" title="Sync Vanity presets and run history with MongoDB"><RefreshCw className={`w-3 h-3 ${vanitySyncState === 'syncing' ? 'animate-spin text-sky-400' : ''}`} /><span>Sync</span></button>
          <span className="text-slate-300">Status: <strong className={status === 'running' ? 'text-sky-400' : status === 'stopped' ? 'text-amber-400' : 'text-slate-400'}>{status.toUpperCase()}{status === 'stopped' && stopReason ? ` (${stopReason})` : ''}</strong></span>
        </div>
      </div>
      {activeTab === 'history' ? (
        <VanityHistoryTab history={history} onRerunEntry={(e) => { applyPatternsChange(e.patterns); setWorkerCount(e.workerCount); setStopMode(e.stopMode); setTargetMatches(e.targetMatches); setTargetSeconds(e.targetSeconds); setMaxRunMinutes(e.maxRunMinutes); setMaxAttemptsCap(e.maxAttemptsCap); setActiveTab('generator') }} onSaveEntryAsPreset={(e) => void handleCreatePreset({ id: `pr-${Date.now()}`, name: e.patternSummary.slice(0, 32) || 'History Preset', patterns: e.patterns, workerCount: e.workerCount, stopMode: e.stopMode, targetMatches: e.targetMatches, targetSeconds: e.targetSeconds, maxRunMinutes: e.maxRunMinutes, maxAttemptsCap: e.maxAttemptsCap, updatedAt: new Date().toISOString() })} onDeleteEntry={(id) => { setHistory((prev) => saveVanityHistory(prev.filter((h) => h.id !== id))); void writeThroughDeleteRun(id).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline')) }} onClearHistory={() => { setHistory(saveVanityHistory([])); void writeThroughClearRuns().then((ok) => setVanitySyncState(ok ? 'synced' : 'offline')) }} />
      ) : (
        <>
          <VanityMyPresets disabled={status === 'running'} presets={presets} onSavePreset={(name) => void handleCreatePreset({ id: `pr-${Date.now()}`, name, patterns, workerCount, stopMode, targetMatches, targetSeconds, maxRunMinutes, maxAttemptsCap, updatedAt: new Date().toISOString() })} onApplyPreset={(pr) => { applyPatternsChange(pr.patterns); setWorkerCount(pr.workerCount); setStopMode(pr.stopMode); setTargetMatches(pr.targetMatches); setTargetSeconds(pr.targetSeconds); setMaxRunMinutes(pr.maxRunMinutes); setMaxAttemptsCap(pr.maxAttemptsCap) }} onRenamePreset={(id, name) => { setPresets((prev) => saveVanityPresets(prev.map((p) => (p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p)))); void writeThroughRenamePreset(id, name).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline')) }} onDeletePreset={(id) => { setPresets((prev) => saveVanityPresets(prev.filter((p) => p.id !== id))); void writeThroughDeletePreset(id).then((ok) => setVanitySyncState(ok ? 'synced' : 'offline')) }} onSyncPresets={async () => { await runMongoSync(); setSyncNotice('Synced with MongoDB'); setTimeout(() => setSyncNotice(null), 2500) }} syncStatus={syncNotice} />
          <VanityWordToHex effectiveSpeed={effectiveSpeed} patternCount={patterns.length} disabled={status === 'running'} onAddHexCandidate={handleAddHexCandidate} />
          <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
            <VanityPatternList patterns={patterns} onChangePattern={(idx, next) => applyPatternsChange((p) => p.map((item, i) => (i === idx ? next : item)))} onAddPattern={() => { if (patterns.length < MAX_VANITY_PATTERNS) applyPatternsChange((p) => [...p, { id: `pat-${Date.now()}`, mode: 'prefix', prefix: '', suffix: '' }]) }} onRemovePattern={(idx) => { if (patterns.length > 1) applyPatternsChange((p) => p.filter((_, i) => i !== idx)) }} workerCount={workerCount} onChangeWorkerCount={(c) => { setIsBenchmarking(true); setWorkerCount(c) }} validation={validation} effectiveSpeed={effectiveSpeed} patternStats={patternStats} disabled={status === 'running'} />
            <VanitySafeguardsBar stopMode={stopMode} onChangeStopMode={setStopMode} targetMatches={targetMatches} onChangeTargetMatches={setTargetMatches} targetSeconds={targetSeconds} onChangeTargetSeconds={setTargetSeconds} maxRunMinutes={maxRunMinutes} onChangeMaxRunMinutes={setMaxRunMinutes} maxAttemptsCap={maxAttemptsCap} onChangeMaxAttemptsCap={setMaxAttemptsCap} meanSeconds={meanSeconds} medianSeconds={medianSeconds} confirmedOver24h={confirmedOver24h} onChangeConfirmedOver24h={setConfirmedOver24h} measuredSpeed={effectiveSpeed} isBenchmarking={isBenchmarking} onRunBenchmark={handleRunBenchmark} isRunning={status === 'running'} elapsedMs={elapsedMs} attempts={attempts} />
            {(errorMessage || !validation.valid) && <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md"><AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage ?? validation.error}</span></div>}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
              <button type="button" disabled={!validation.valid || status === 'running' || isBenchmarking || startBlockedBySafeguard} onClick={handleStart} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>{exceeds30d ? 'Pattern too hard for the browser, shorten it' : 'Start'}</span></button>
              <button type="button" disabled={status !== 'running'} onClick={handleStopAll} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
              <button type="button" onClick={() => { handleStopAll(); seenMatchesRef.current.clear(); setStopReason(null); setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setResults([]); ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; patternStatsRef.current = {}; setLogLines([]); setBestMatch(null); setNearMissCount(0); setPatternStats({}); setStatus('idle') }} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>Reset</span></button>
            </div>
          </section>
          <section className="p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 font-mono"><span>Cumulative Probability: {probReadout.text} (1 in {expectedAttempts.toLocaleString()}) · Expected Matches: {expectedMatches.toFixed(3)}</span><span>Mean: {formatDurationEta(meanSeconds)} · Median: {formatDurationEta(medianSeconds)}</span></div>
            <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800"><div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${probReadout.barPct}%` }} /></div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1 font-mono tabular-nums text-xs">
              <div><span className="text-slate-400 block">Matches Found</span><strong className="text-sm text-emerald-400">{results.length}</strong></div>
              <div><span className="text-slate-400 block">Expected Matches</span><strong className="text-sm text-violet-300">{expectedMatches.toFixed(3)}</strong></div>
              <div><span className="text-slate-400 block">Attempts</span><strong className="text-sm text-slate-100">{attempts.toLocaleString()}</strong></div>
              <div><span className="text-slate-400 block">Speed</span><strong className="text-sm text-sky-300">{attemptsPerSecond > 0 ? `${attemptsPerSecond.toLocaleString()} /s` : `~${effectiveSpeed.toLocaleString()} /s`}</strong></div>
              <div><span className="text-slate-400 block">Stop Reason</span><strong className="text-sm text-slate-100">{stopReason ?? '—'}</strong></div>
              <div><span className="text-slate-400 block">Elapsed Time</span><strong className="text-sm text-amber-300">{(elapsedMs / 1000).toFixed(2)}s</strong></div>
            </div>
          </section>
          <VanityActivityLog lines={logLines} bestMatch={bestMatch} workerAttemptsPerSec={workerSpeed} nearMissCount={nearMissCount} isLogPaused={isLogPaused} onTogglePauseLog={() => setIsLogPaused((p) => !p)} onClearLog={() => { ringBufferRef.current = []; bestMatchRef.current = null; nearMissRef.current = 0; setLogLines([]); setBestMatch(null); setNearMissCount(0) }} />
          <VanityResultsList results={results} isGeneratorRunning={status === 'running'} onClearResults={() => { seenMatchesRef.current.clear(); setResults([]) }} />
        </>
      )}
    </div>
  )
}
