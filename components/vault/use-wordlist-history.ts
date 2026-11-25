// components/vault/use-wordlist-history.ts — Hook managing MongoDB + Sheet run history sync and acknowledged savedCount updates for Wordlist
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { appendWordlistRun } from '@/components/vault/batch-worker-handler'
import type { BatchRunMode, BatchSecretType } from '@/lib/batch-generator-worker'
import type { BitcoinAddressType } from '@/lib/btc'
import { isRunDeletedInCache, markRunsDeletedInCache } from '@/lib/sheets/runs-client'
import { loadVanityHistory, saveVanityHistory, type VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { VanityStopReason } from '@/lib/vanity-rules'
import { writeThroughClearRuns, writeThroughDeleteRun } from '@/lib/vanity-sync'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { recordWordlistRunToServices, WORDLIST_RUNS_STORAGE_KEY, type WordlistBatchRunSummary } from '@/lib/wordlist-run-recorder'
import type { ChainFamily } from '@/types/wallet'

interface LastWordlistRunMeta {
  runId: string; timestamp: string; genCount: number; validCount: number; elapsed: number; stopReason: string
  runMode: BatchRunMode; secretType: BatchSecretType; chainFamily: ChainFamily; chainSlug?: string; addressType?: BitcoinAddressType; labelPrefix: string; recordHistory: boolean
}

const mapToVanityStopReason = (raw: string): VanityStopReason => {
  const lower = raw.trim().toLowerCase()
  if (lower.includes('duration')) return 'Time limit reached'
  if (lower.includes('cap')) return 'Attempts limit reached'
  if (lower.includes('quantity') || lower.includes('target')) return 'Target matches reached'
  return 'User stop'
}

const toVanityHistoryEntry = (meta: LastWordlistRunMeta, savedCount: number): VanityRunHistoryEntry => ({
  id: meta.runId, timestamp: meta.timestamp, source: 'wordlist',
  patterns: [{ id: 'wl-0', mode: 'prefix', prefix: '0', suffix: '', label: (meta.labelPrefix || 'Wordlist').slice(0, 30) }],
  patternSummary: `Wordlist (${meta.chainSlug ?? meta.chainFamily} · ${meta.secretType})`,
  mode: meta.runMode, workerCount: 1, stopMode: 'manual',
  targetMatches: Math.min(50, Math.max(1, meta.validCount || 1)),
  targetSeconds: Math.max(1, Math.round(meta.elapsed / 1000)),
  maxRunMinutes: 60, maxAttemptsCap: Math.max(10_000, meta.genCount),
  attempts: meta.genCount, durationMs: meta.elapsed,
  speed: meta.elapsed > 0 ? Math.round((meta.genCount / meta.elapsed) * 1000) : 0,
  stopReason: mapToVanityStopReason(meta.stopReason),
  matchCount: meta.validCount, savedCount,
})

export const useWordlistHistory = () => {
  const [mergedHistory, setMergedHistory] = useState<VanityRunHistoryEntry[]>(() => loadVanityHistory().filter((r) => !isRunDeletedInCache(r.id)))
  const [sheetRefreshKey, setSheetRefreshKey] = useState<number>(0)
  const lastRunRef = useRef<LastWordlistRunMeta | null>(null)
  const lastAckedSentRef = useRef<{ runId: string; savedCount: number } | null>(null)

  useEffect(() => {
    let active = true
    const loadRemoteRuns = async (): Promise<void> => {
      try {
        const res = await fetch('/api/vanity/runs', { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } })
        if (!res.ok) return
        const data: { runs?: VanityRunHistoryEntry[] } = await res.json()
        if (!active || !Array.isArray(data.runs)) return
        const local = loadVanityHistory()
        const seen = new Set<string>()
        const next: VanityRunHistoryEntry[] = []
        for (const item of [...data.runs, ...local]) {
          if (!item?.id || seen.has(item.id) || isRunDeletedInCache(item.id)) continue
          seen.add(item.id)
          next.push(item)
        }
        setMergedHistory(saveVanityHistory(next))
      } catch {}
    }
    void loadRemoteRuns()
    return () => { active = false }
  }, [])

  const recordFinishedRun = useCallback((meta: Omit<LastWordlistRunMeta, 'timestamp'>, savedCount: number): void => {
    const fullMeta: LastWordlistRunMeta = { ...meta, timestamp: formatVietnamIsoTimestamp() }
    lastRunRef.current = fullMeta
    lastAckedSentRef.current = { runId: fullMeta.runId, savedCount }
    const histEntry = toVanityHistoryEntry(fullMeta, savedCount)
    if (fullMeta.recordHistory) {
      setMergedHistory((prev) => saveVanityHistory([histEntry, ...prev.filter((e) => e.id !== histEntry.id && !isRunDeletedInCache(e.id))]))
    }
    void recordWordlistRunToServices({
      ...fullMeta, savedCount,
      onAddRun: (wlEntry: WordlistBatchRunSummary) => {
        try {
          const raw = window.localStorage.getItem(WORDLIST_RUNS_STORAGE_KEY)
          const parsed: unknown = raw ? JSON.parse(raw) : []
          const prev = Array.isArray(parsed) ? parsed : []
          appendWordlistRun(prev, wlEntry)
        } catch {}
      },
    }).then(() => { if (!isRunDeletedInCache(fullMeta.runId)) setSheetRefreshKey((k) => k + 1) })
  }, [])

  const syncAckSavedCount = useCallback((runId: string, savedCount: number): void => {
    const meta = lastRunRef.current
    if (!meta || meta.runId !== runId || isRunDeletedInCache(runId)) return
    if (lastAckedSentRef.current?.runId === runId && lastAckedSentRef.current.savedCount === savedCount) return
    lastAckedSentRef.current = { runId, savedCount }
    const updated = toVanityHistoryEntry(meta, savedCount)
    if (meta.recordHistory) {
      setMergedHistory((prev) => saveVanityHistory([updated, ...prev.filter((e) => e.id !== updated.id && !isRunDeletedInCache(e.id))]))
    }
    void recordWordlistRunToServices({ ...meta, savedCount }).then(() => { if (!isRunDeletedInCache(runId)) setSheetRefreshKey((k) => k + 1) })
  }, [])

  const handleDeleteEntry = useCallback((id: string): void => {
    markRunsDeletedInCache([id])
    if (lastRunRef.current?.runId === id) lastRunRef.current = null
    setMergedHistory((prev) => saveVanityHistory(prev.filter((e) => e.id !== id && !isRunDeletedInCache(e.id))))
    try {
      const raw = window.localStorage.getItem(WORDLIST_RUNS_STORAGE_KEY), parsed: unknown = raw ? JSON.parse(raw) : null
      if (Array.isArray(parsed)) window.localStorage.setItem(WORDLIST_RUNS_STORAGE_KEY, JSON.stringify(parsed.filter((r) => !(r && typeof r === 'object' && 'id' in r && r.id === id))))
    } catch {}
    void writeThroughDeleteRun(id)
  }, [])

  const handleClearHistory = useCallback((): void => {
    lastRunRef.current = null
    setMergedHistory((prev) => { markRunsDeletedInCache(prev.map((e) => e.id)); return saveVanityHistory([]) })
    try { window.localStorage.removeItem(WORDLIST_RUNS_STORAGE_KEY) } catch {}
    void writeThroughClearRuns()
  }, [])

  return { mergedHistory, sheetRefreshKey, recordFinishedRun, syncAckSavedCount, handleDeleteEntry, handleClearHistory }
}
