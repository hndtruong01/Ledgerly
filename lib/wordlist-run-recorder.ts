// lib/wordlist-run-recorder.ts — Wordlist batch run history summary recorder (Sheet + /api/vanity/runs write-through)
import { sheetUpsertRuns } from '@/lib/sheets/client'
import { isRunDeletedInCache } from '@/lib/sheets/runs-client'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { BatchRunMode, BatchSecretType } from '@/lib/batch-generator-worker'
import type { BitcoinAddressType } from '@/lib/btc'
import type { ChainFamily } from '@/types/wallet'

export const WORDLIST_RUNS_STORAGE_KEY = 'ledgerly.wordlist.runs.v1'

export interface WordlistBatchRunSummary {
  id: string; timestamp: string; runMode: BatchRunMode; secretType: BatchSecretType
  chainFamily?: ChainFamily; chainSlug?: string; addressType?: BitcoinAddressType; generated: number
  valid: number; savedCount?: number; elapsedMs: number; labelPrefix: string
}

export interface RecordWordlistRunParams {
  runId: string; timestamp?: string; genCount: number; validCount: number; savedCount?: number
  elapsed: number; stopReason?: string; runMode: BatchRunMode; secretType: BatchSecretType
  chainFamily: ChainFamily; chainSlug?: string; addressType?: BitcoinAddressType; labelPrefix: string
  recordHistory: boolean; onAddRun?: (entry: WordlistBatchRunSummary) => void
}

const mapWordlistStopReason = (raw: string): string => {
  const lower = raw.trim().toLowerCase()
  if (lower.includes('duration')) return 'Time limit reached'
  if (lower.includes('cap')) return 'Attempts limit reached'
  if (lower.includes('quantity') || lower.includes('target')) return 'Target matches reached'
  return 'User stop'
}

export const recordWordlistRunToServices = async (params: RecordWordlistRunParams): Promise<boolean> => {
  const {
    runId, timestamp, genCount, validCount, savedCount = 0, elapsed,
    stopReason = 'User stop', runMode, secretType, chainFamily, chainSlug, addressType,
    labelPrefix, recordHistory, onAddRun,
  } = params
  if (isRunDeletedInCache(runId)) return false
  const nowIso = formatVietnamIsoTimestamp(timestamp)
  const speed = elapsed > 0 ? Math.round((genCount / elapsed) * 1000) : 0
  const patternSummary = `Wordlist (${chainSlug ?? chainFamily} · ${secretType})`
  const mappedReason = mapWordlistStopReason(stopReason)

  if (recordHistory) {
    const entry: WordlistBatchRunSummary = {
      id: runId, timestamp: nowIso, runMode, secretType, chainFamily,
      ...(chainSlug ? { chainSlug } : {}), ...(addressType ? { addressType } : {}), generated: genCount, valid: validCount,
      savedCount, elapsedMs: elapsed, labelPrefix,
    }
    onAddRun?.(entry)
  }

  try {
    const [sheetRes, mongoRes] = await Promise.all([
      sheetUpsertRuns([{
        id: runId, runId, time: nowIso, timestamp: nowIso, source: 'wordlist',
        patterns: patternSummary, patternSummary, mode: runMode, workers: 1, workerCount: 1,
        attempts: genCount, valid: validCount, matchCount: validCount, savedCount,
        durationMs: elapsed, durationSec: Number((elapsed / 1000).toFixed(2)), speed,
        stopReason: mappedReason, chainFamily, labelPrefix,
      }]),
      fetch('/api/vanity/runs', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: runId, timestamp: nowIso, source: 'wordlist',
          patterns: [{ id: 'wl-0', mode: 'prefix', prefix: '0', suffix: '', label: (labelPrefix || 'Wordlist').slice(0, 30) }],
          patternSummary, mode: runMode, workerCount: 1, stopMode: 'manual',
          targetMatches: Math.min(50, Math.max(1, validCount || 1)),
          targetSeconds: Math.max(1, Math.round(elapsed / 1000)),
          maxRunMinutes: 60, maxAttemptsCap: Math.max(10_000, genCount),
          attempts: genCount, durationMs: elapsed, speed,
          stopReason: mappedReason, matchCount: validCount, savedCount,
        }),
      }),
    ])
    if (isRunDeletedInCache(runId)) {
      await fetch(`/api/vanity/runs?id=${encodeURIComponent(runId)}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => null)
      return false
    }
    return sheetRes.ok && mongoRes.ok
  } catch {
    return false
  }
}
