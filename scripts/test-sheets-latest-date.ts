// scripts/test-sheets-latest-date.ts — Offline tests for Sheets date selection, index-failure retry, and listRunsUnsupported + explicit date
import assert from 'node:assert/strict'
import type { SheetIndexItem } from '../lib/sheets/client'
import { resolveTargetDateEntry, resolveTargetRunDateEntry, toHoChiMinhDateKey } from '../lib/sheets/date-selection'
import { getInMemorySheetRuns, getSheetRunsMeta, loadRunsFromSheetCached } from '../lib/sheets/runs-client'
import { getInMemorySheetSyncState, getInMemorySheetWallets, loadWalletsFromSheet } from '../lib/sheets/wallets-sync'

const makeEntry = (date: string, overrides: Partial<SheetIndexItem> = {}): SheetIndexItem => ({
  date,
  fileId: `file-${date}`,
  url: `https://docs.google.com/spreadsheets/d/file-${date}/edit`,
  wallets: 0,
  runs: 0,
  checked: 0,
  funded: 0,
  ...overrides,
})

const installWindowMock = (): void => {
  const mem = new Map<string, string>()
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem: (k: string): string | null => mem.get(k) ?? null,
        setItem: (k: string, v: string): void => { mem.set(k, v) },
        removeItem: (k: string): void => { mem.delete(k) },
      },
      location: { pathname: '/vanity', search: '' },
    },
    configurable: true,
  })
}

const sampleIndex: SheetIndexItem[] = [
  makeEntry('2026-12-01', { wallets: 14, runs: 3 }),
  makeEntry('2026-12-02', { wallets: 0, runs: 0 }),
  makeEntry('2026-11-29', { wallets: 7, runs: 2 }),
]

// Case 1: Today empty plus yesterday populated
assert.equal(resolveTargetDateEntry(sampleIndex)?.date, '2026-12-01')
assert.equal(resolveTargetDateEntry(sampleIndex)?.wallets, 14)
assert.equal(resolveTargetRunDateEntry(sampleIndex)?.date, '2026-12-01')
assert.equal(resolveTargetRunDateEntry(sampleIndex)?.runs, 3)
const mixed: SheetIndexItem[] = [makeEntry('2026-12-02', { wallets: 5, runs: 0 }), makeEntry('2026-12-01', { wallets: 0, runs: 4 })]
assert.equal(resolveTargetDateEntry(mixed)?.date, '2026-12-02')
assert.equal(resolveTargetRunDateEntry(mixed)?.date, '2026-12-01')
console.log('PASS: case 1 - today empty plus yesterday populated selects newest populated date')

// Case 2: Only an empty day (and multiple empty days)
const onlyEmpty: SheetIndexItem[] = [makeEntry('2026-12-02', { wallets: 0, runs: 0 })]
assert.equal(resolveTargetDateEntry(onlyEmpty)?.date, '2026-12-02')
assert.equal(resolveTargetRunDateEntry(onlyEmpty)?.date, '2026-12-02')
const multiEmpty: SheetIndexItem[] = [makeEntry('2026-11-30'), makeEntry('2026-12-02'), makeEntry('2026-12-01')]
assert.equal(resolveTargetDateEntry(multiEmpty)?.date, '2026-12-02')
assert.equal(resolveTargetRunDateEntry(multiEmpty)?.date, '2026-12-02')
console.log('PASS: case 2 - only empty day(s) falls back to newest date')

// Case 3: Empty index
assert.equal(resolveTargetDateEntry([]), null)
assert.equal(resolveTargetRunDateEntry([]), null)
console.log('PASS: case 3 - empty index returns null')

// Case 4: Explicit date (existing empty day, missing date synthesized, ISO HCMC normalization, blank fallback)
assert.equal(resolveTargetDateEntry(sampleIndex, '2026-12-02')?.fileId, 'file-2026-12-02')
assert.equal(resolveTargetRunDateEntry(sampleIndex, '2026-12-02')?.fileId, 'file-2026-12-02')
const synthesized = resolveTargetDateEntry(sampleIndex, '2026-11-15')
assert.equal(synthesized?.date, '2026-11-15')
assert.equal(synthesized?.fileId, '')
assert.equal(toHoChiMinhDateKey('2026-11-30T18:00:00Z'), '2026-12-01')
assert.equal(resolveTargetDateEntry(sampleIndex, '2026-11-30T18:00:00Z')?.date, '2026-12-01')
assert.equal(resolveTargetDateEntry(sampleIndex, '   ')?.date, '2026-12-01')
console.log('PASS: case 4 - explicit date returns requested date or synthesizes entry')

const runAsyncCases = async (): Promise<void> => {
  installWindowMock()
  const origFetch = globalThis.fetch
  const calls: Array<{ action: string; date?: string }> = []
  let indexMode: 'http500' | 'networkErr' | 'ok' = 'http500'
  let listRunsMode: 'ok' | 'unknownAction' = 'ok'

  const mockFetch = async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const parsed: { action?: string; date?: string } = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    const action = parsed.action ?? ''
    calls.push({ action, ...(parsed.date ? { date: parsed.date } : {}) })
    if (action === 'listIndex') {
      if (indexMode === 'http500') return new Response(JSON.stringify({ ok: false, error: 'Index unavailable' }), { status: 500 })
      if (indexMode === 'networkErr') throw new Error('Network down')
      return new Response(JSON.stringify({ ok: true, items: [makeEntry('2026-12-02', { wallets: 0, runs: 0 }), makeEntry('2026-12-01', { wallets: 1, runs: 1 })] }), { status: 200 })
    }
    if (action === 'list') {
      return new Response(JSON.stringify({ ok: true, total: 1, items: [{ id: 'w-1', label: 'V-1', address: '0x1111111111111111111111111111111111111111', chain: 'ethereum', family: 'evm', type: 'key', createdAt: '2026-12-01T00:00:00Z' }] }), { status: 200 })
    }
    if (action === 'listRuns') {
      if (listRunsMode === 'unknownAction') return new Response(JSON.stringify({ ok: false, error: 'unknown_action: listRuns' }), { status: 400 })
      return new Response(JSON.stringify({ ok: true, total: 1, items: [{ runId: 'run-1', time: '2026-12-01T02:00:00Z', source: 'vanity', patterns: '0xdead', mode: 'prefix', workers: 4, attempts: 100, durationSec: 1, speed: 100, stopReason: 'User stop', matchCount: 1, savedCount: 1 }] }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: false, error: 'unexpected' }), { status: 400 })
  }

  Object.defineProperty(globalThis, 'fetch', { value: mockFetch, configurable: true })
  try {
    // Case 5: runs-client index-failure does not set hasLoadedSheetRunsOnce, keeps prior cache, records error, and retries
    indexMode = 'http500'
    const firstFail = await loadRunsFromSheetCached()
    assert.deepEqual(firstFail, [])
    assert.equal(getSheetRunsMeta().error, 'Index unavailable')
    assert.match(getSheetRunsMeta().status ?? '', /^Error: Index unavailable/)

    indexMode = 'ok'
    const retryOk = await loadRunsFromSheetCached()
    assert.equal(retryOk.length, 1)
    assert.equal(retryOk[0]?.runId, 'run-1')
    assert.equal(getSheetRunsMeta().activeDate, '2026-12-01')
    assert.equal(getSheetRunsMeta().error, null)

    indexMode = 'networkErr'
    const refreshFail = await loadRunsFromSheetCached({ forceRefresh: true })
    assert.equal(refreshFail.length, 1, 'Previous cache preserved when refresh fails on listIndex')
    assert.equal(getInMemorySheetRuns().length, 1)
    assert.equal(getSheetRunsMeta().error, 'Sheet network request failed')

    indexMode = 'ok'
    const retryAfterNetErr = await loadRunsFromSheetCached()
    assert.equal(retryAfterNetErr.length, 1)
    assert.equal(getSheetRunsMeta().error, null)
    console.log('PASS: case 5 - runs-client index failure preserves cache, records error status, and retries cleanly')

    // Case 6: wallets-sync index-failure does not cache empty result, keeps prior cache, records error, and retries
    indexMode = 'http500'
    await assert.rejects(() => loadWalletsFromSheet(), /Index unavailable/)
    assert.equal(getInMemorySheetWallets().length, 0)
    assert.equal(getInMemorySheetSyncState().activeDate, null)
    assert.equal(getInMemorySheetSyncState().error, 'Index unavailable')

    indexMode = 'ok'
    const walletsOk = await loadWalletsFromSheet()
    assert.equal(walletsOk.items.length, 1)
    assert.equal(walletsOk.state.activeDate, '2026-12-01')
    assert.equal(walletsOk.state.error, null)

    indexMode = 'networkErr'
    await assert.rejects(() => loadWalletsFromSheet({ forceRefresh: true }), /Sheet network request failed/)
    assert.equal(getInMemorySheetWallets().length, 1)
    assert.equal(getInMemorySheetSyncState().error, 'Sheet network request failed')

    indexMode = 'ok'
    const walletsRetry = await loadWalletsFromSheet()
    assert.equal(walletsRetry.items.length, 1)
    assert.equal(walletsRetry.state.error, null)
    console.log('PASS: case 6 - wallets-sync index failure does not cache empty result, keeps cache, and retries cleanly')

    // Case 7: listRunsUnsupported combined with explicit date skips listRuns RPC cleanly without erroring
    listRunsMode = 'unknownAction'
    indexMode = 'ok'
    await loadRunsFromSheetCached({ forceRefresh: true })
    calls.length = 0
    const unsupportedExplicit = await loadRunsFromSheetCached({ date: '2026-12-01', forceRefresh: true })
    assert.deepEqual(unsupportedExplicit, [])
    assert.equal(calls.filter((c) => c.action === 'listRuns').length, 0, 'Must not call listRuns when listRunsUnsupported is true')
    assert.equal(calls.filter((c) => c.action === 'listIndex').length, 1)
    assert.equal(getSheetRunsMeta().activeDate, '2026-12-01')
    assert.equal(getSheetRunsMeta().error, null)
    console.log('PASS: case 7 - listRunsUnsupported combined with explicit date avoids listRuns fetch and sets state cleanly')
  } finally {
    Object.defineProperty(globalThis, 'fetch', { value: origFetch, configurable: true })
  }
}

void runAsyncCases()
