// scripts/test-vanity-reset-and-sheets.ts — Unit tests for Vanity "New" reset defaults, single-file Sheet reads, and in-flight deduplication
import { buildSheetRequestKey, createInFlightDeduplicator, isReadOnlySheetAction } from '../lib/sheets/in-flight-dedup'
import { loadRunsFromSheetCached } from '../lib/sheets/runs-client'
import { loadWalletsFromSheet } from '../lib/sheets/wallets-sync'
import { VANITY_BASE58_STATE_KEY, VANITY_WORKING_PATTERNS_KEY } from '../lib/vanity-pattern-storage'
import { HISTORY_STORAGE_KEY, PRESETS_STORAGE_KEY } from '../lib/vanity-presets'
import {
  clearWorkingVanityState,
  createDefaultVanityPatterns,
  DEFAULT_BASE58_WORKING_STATE,
  VANITY_DEFAULT_CHAIN_MODE,
  VANITY_DEFAULT_TARGET_MATCHES,
} from '../lib/vanity-reset'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    console.error(`FAIL: ${msg}`)
    process.exit(1)
  }
  console.log(`PASS: ${msg}`)
}

const runTests = async (): Promise<void> => {
  // 1. Vanity defaults & safe working-state clear
  const pats = createDefaultVanityPatterns()
  assert(pats.length === 1 && pats[0].mode === 'prefix' && pats[0].prefix === 'dead', '1a. Default Vanity pattern is 0xdead prefix')
  assert(VANITY_DEFAULT_CHAIN_MODE === 'evm' && VANITY_DEFAULT_TARGET_MATCHES === 5, '1b. Default Vanity options match evm / 5 matches')
  assert(DEFAULT_BASE58_WORKING_STATE.chain === 'solana' && DEFAULT_BASE58_WORKING_STATE.pattern === 'ace', '1c. Default Base58 working state matches solana / ace')

  const store = new Map<string, string>([
    [VANITY_WORKING_PATTERNS_KEY, '{"patterns":[{"id":"p1"}]}'],
    [VANITY_BASE58_STATE_KEY, '{"pattern":"777"}'],
    [PRESETS_STORAGE_KEY, '[{"id":"pr-1"}]'],
    [HISTORY_STORAGE_KEY, '[{"id":"run-1"}]'],
  ])
  let replacedUrl = ''
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v) },
        removeItem: (k: string) => { store.delete(k) },
      },
      location: { pathname: '/vanity', search: '?pat=cafe' },
      history: { replaceState: (_s: unknown, _t: string, u: string) => { replacedUrl = u } },
    },
    configurable: true,
  })
  clearWorkingVanityState()
  assert(!store.has(VANITY_WORKING_PATTERNS_KEY) && !store.has(VANITY_BASE58_STATE_KEY), '1d. clearWorkingVanityState removes working pattern keys only')
  assert(store.has(PRESETS_STORAGE_KEY) && store.has(HISTORY_STORAGE_KEY), '1e. clearWorkingVanityState preserves presets & run history')
  assert(replacedUrl === '/vanity', '1f. clearWorkingVanityState strips Vanity URL query parameters')

  // 2. Canonical keys & read-only classification & in-flight deduplicator
  const k1 = buildSheetRequestKey('client', 'list', { date: '2026-11-14', offset: 0, limit: 500 })
  const k2 = buildSheetRequestKey('client', 'list', { limit: 500, offset: 0, date: '2026-11-14', extra: undefined })
  assert(k1 === k2, '2a. buildSheetRequestKey canonicalizes key order and strips undefined')
  assert(isReadOnlySheetAction('list') && isReadOnlySheetAction('listRuns') && !isReadOnlySheetAction('upsertWallets'), '2b. Read-only actions classified cleanly')

  const dedup = createInFlightDeduplicator<number>()
  let execCount = 0
  const slowFetch = (val: number): Promise<number> => {
    execCount += 1
    return new Promise((resolve) => setTimeout(() => resolve(val), 15))
  }
  const [r1, r2, r3] = await Promise.all([
    dedup.run('same', () => slowFetch(10)),
    dedup.run('same', () => slowFetch(99)),
    dedup.run('other', () => slowFetch(20)),
  ])
  assert(r1 === 10 && r2 === 10 && r3 === 20 && execCount === 2, '2c. Concurrent identical keys share 1 promise; distinct key runs separately')
  const r4 = await dedup.run('same', () => slowFetch(30))
  assert(r4 === 30 && execCount === 3 && dedup.size() === 0, '2d. Sequential call after completion re-executes cleanly')

  // 3. Single-file Sheet loads & fetch-level in-flight deduplication
  const fetchedActions: Array<{ action: string; date?: string }> = []
  const origFetch = globalThis.fetch
  const mockFetch = async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const parsed: { action?: string; date?: string } = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    const action = parsed.action ?? ''
    const date = parsed.date
    fetchedActions.push({ action, ...(date ? { date } : {}) })
    await new Promise((r) => setTimeout(r, 15))
    if (action === 'listIndex') {
      return new Response(JSON.stringify({
        ok: true,
        items: [
          { date: '2026-11-15', fileId: 'f15', url: 'https://docs.google.com/spreadsheets/d/f15/edit', wallets: 2, runs: 1, checked: 0, funded: 0 },
          { date: '2026-11-14', fileId: 'f14', url: 'https://docs.google.com/spreadsheets/d/f14/edit', wallets: 1, runs: 1, checked: 0, funded: 0 },
          { date: '2026-11-13', fileId: 'f13', url: 'https://docs.google.com/spreadsheets/d/f13/edit', wallets: 1, runs: 1, checked: 0, funded: 0 },
        ],
      }), { status: 200 })
    }
    if (action === 'list') {
      return new Response(JSON.stringify({
        ok: true,
        total: 1,
        items: [{ id: `w-${date}`, label: `Vanity-${date}`, address: '0x1111111111111111111111111111111111111111', chain: 'ethereum', family: 'evm', type: 'key', createdAt: `${date}T00:00:00Z` }],
      }), { status: 200 })
    }
    if (action === 'listRuns') {
      return new Response(JSON.stringify({
        ok: true,
        total: 1,
        items: [{ runId: `run-${date}`, time: `${date}T01:00:00Z`, source: 'vanity', patterns: '0xdead', mode: 'prefix', workers: 4, attempts: 100, durationSec: 1, speed: 100, stopReason: 'User stop', matchCount: 1, savedCount: 1 }],
      }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: false, error: 'unexpected' }), { status: 400 })
  }
  Object.defineProperty(globalThis, 'fetch', { value: mockFetch, configurable: true })

  try {
    fetchedActions.length = 0
    const [wA, wB] = await Promise.all([
      loadWalletsFromSheet({ date: '2026-11-14', forceRefresh: true }),
      loadWalletsFromSheet({ date: '2026-11-14', forceRefresh: true }),
    ])
    const walletListCalls = fetchedActions.filter((f) => f.action === 'list')
    assert(walletListCalls.length === 1 && walletListCalls[0].date === '2026-11-14', `3a. Concurrent loadWalletsFromSheet loads ONLY single requested date once (calls=${walletListCalls.length})`)
    assert(wA.items.length === 1 && wB.items.length === 1 && wA.state.dates.length === 3, '3b. Concurrent callers share result and receive available index dates')

    fetchedActions.length = 0
    const [runsA, runsB] = await Promise.all([
      loadRunsFromSheetCached({ forceRefresh: true }),
      loadRunsFromSheetCached({ forceRefresh: true }),
    ])
    const runListCalls = fetchedActions.filter((f) => f.action === 'listRuns')
    assert(runListCalls.length === 1 && runListCalls[0].date === '2026-11-15', `3c. loadRunsFromSheetCached loads ONLY single latest date once (calls=${runListCalls.length}, date=${runListCalls[0]?.date})`)
    assert(runsA.length === 1 && runsB.length === 1, '3d. Concurrent run callers share single fetch result')
  } finally {
    Object.defineProperty(globalThis, 'fetch', { value: origFetch, configurable: true })
  }
}

void runTests()
