// lib/wordlist-run-recorder.ts — Wordlist batch run history summary recorder (Sheet + vanity runs write-through + localStorage)
import { sheetUpsertRuns } from '@/lib/sheets/client'
import type { WordlistBatchRunSummary } from '@/components/vault/batch-generator-section'
import type { BatchRunMode, BatchSecretType } from '@/lib/batch-generator-worker'
import type { BitcoinAddressType } from '@/lib/btc'
import type { ChainFamily } from '@/types/wallet'

export const WORDLIST_RUNS_STORAGE_KEY = 'ledgerly.wordlist.runs.v1'

export interface RecordWordlistRunParams {
  runId: string
  genCount: number
  validCount: number
  savedCount?: number
  elapsed: number
  stopReason?: string
  runMode: BatchRunMode
  secretType: BatchSecretType
  chainFamily: ChainFamily
  addressType?: BitcoinAddressType
  labelPrefix: string
  recordHistory: boolean
  onAddRun?: (entry: WordlistBatchRunSummary) => void
}

export const recordWordlistRunToServices = (params: RecordWordlistRunParams): void => {
  const { runId, genCount, validCount, savedCount = 0, elapsed, stopReason = 'stopped', runMode, secretType, chainFamily, addressType, labelPrefix, recordHistory, onAddRun } = params
  const nowIso = new Date().toISOString()
  const speed = elapsed > 0 ? Math.round((genCount / elapsed) * 1000) : 0
  const patternSummary = `Wordlist (${chainFamily} · ${secretType})`
  void Promise.all([
    sheetUpsertRuns([{
      id: runId, runId, time: nowIso, timestamp: nowIso, source: 'wordlist', patterns: patternSummary, patternSummary,
      mode: runMode, workers: 1, workerCount: 1, attempts: genCount, valid: validCount, matchCount: validCount, savedCount,
      durationMs: elapsed, durationSec: Number((elapsed / 1000).toFixed(2)), speed, stopReason, chainFamily, labelPrefix,
    }]),
    fetch('/api/vanity/runs', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: runId, timestamp: nowIso, source: 'wordlist',
        patterns: [{ id: 'wl-0', mode: 'prefix', prefix: '0', suffix: '', label: (labelPrefix || 'Wordlist').slice(0, 30) }],
        patternSummary, mode: runMode, workerCount: 1, stopMode: 'manual', targetMatches: Math.min(50, Math.max(1, validCount || 1)),
        targetSeconds: Math.max(1, Math.round(elapsed / 1000)), maxRunMinutes: 60, maxAttemptsCap: Math.max(10_000, genCount),
        attempts: genCount, durationMs: elapsed, speed, stopReason: 'User stop', matchCount: validCount, savedCount,
      }),
    }),
  ]).catch(() => {})
  if (!recordHistory) return
  const entry: WordlistBatchRunSummary = { id: runId, timestamp: nowIso, runMode, secretType, chainFamily, ...(addressType ? { addressType } : {}), generated: genCount, valid: validCount, elapsedMs: elapsed, labelPrefix }
  onAddRun?.(entry)
}
