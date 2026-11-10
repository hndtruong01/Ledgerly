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
  const { runId, genCount, validCount, elapsed, stopReason = 'stopped', runMode, secretType, chainFamily, addressType, labelPrefix, recordHistory, onAddRun } = params
  const nowIso = new Date().toISOString()
  void Promise.all([
    sheetUpsertRuns([{ id: runId, source: 'wordlist', timestamp: nowIso, mode: runMode, attempts: genCount, valid: validCount, durationMs: elapsed, stopReason, chainFamily, labelPrefix }]),
    fetch('/api/vanity/runs', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: runId, timestamp: nowIso, patterns: [{ id: 'wl-0', mode: 'prefix', prefix: '0', suffix: '', label: (labelPrefix || 'Wordlist').slice(0, 30) }],
        patternSummary: `Wordlist (${chainFamily} · ${secretType})`, mode: runMode, workerCount: 1, stopMode: 'manual', targetMatches: Math.min(50, Math.max(1, validCount || 1)),
        targetSeconds: Math.max(1, Math.round(elapsed / 1000)), maxRunMinutes: 60, maxAttemptsCap: Math.max(10_000, genCount), attempts: genCount, durationMs: elapsed,
        speed: elapsed > 0 ? Math.round((genCount / elapsed) * 1000) : 0, stopReason: 'User stop', matchCount: validCount,
      }),
    }),
  ]).catch(() => {})
  if (!recordHistory) return
  const entry: WordlistBatchRunSummary = { id: runId, timestamp: nowIso, runMode, secretType, chainFamily, ...(addressType ? { addressType } : {}), generated: genCount, valid: validCount, elapsedMs: elapsed, labelPrefix }
  onAddRun?.(entry)
}
