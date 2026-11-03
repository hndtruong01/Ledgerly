// scripts/test-watchlist-bulk-perf.ts — Performance and correctness test for 1000-address Watchlist bulk-add, upfront 500-item cap validation, chunked state updates, and main-thread responsiveness
import {
  executeWatchlistBulkChunked,
  MAX_WATCHLIST_WALLETS,
  validateWatchlistBulkCap,
  WATCHLIST_BULK_CHUNK_SIZE,
} from '@/lib/watchlist-bulk'
import { useWalletStore } from '@/store/wallets'
import type { TrackedAddress, WatchlistBulkItemInput } from '@/types/wallet'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`)
  }
}

const makeSyntheticWatchItems = (count: number): WatchlistBulkItemInput[] => {
  const out: WatchlistBulkItemInput[] = []
  for (let i = 0; i < count; i += 1) {
    const hexSuffix = (i + 1).toString(16).padStart(40, '0')
    const address = `0x${hexSuffix}`
    out.push({
      label: `Activity-${i + 1}-${address.slice(0, 6)}`,
      chain: 'ethereum',
      address,
      batchTag: 'Activity',
      track: true,
      note: `Seen in 1 tx(s) on ethereum`,
      seenIn: [
        {
          hash: `0x${(i + 1).toString(16).padStart(64, 'a')}`,
          block: 19_500_000 + i,
          time: '2026-11-02T12:00:00.000Z',
          value: '0.25',
          symbol: 'ETH',
          direction: i % 2 === 0 ? 'In' : 'Out',
          counterparty: `0x${(i + 10_000).toString(16).padStart(40, 'b')}`,
          gasPrice: '15.2 Gwei',
          source: 'Activity',
        },
      ],
    })
  }
  return out
}

async function runPerformanceSuite(): Promise<void> {
  const items1000 = makeSyntheticWatchItems(1000)

  // 1. Test upfront 500-item cap validation speed and message
  const capStart = performance.now()
  const capCheck = validateWatchlistBulkCap(items1000, [], MAX_WATCHLIST_WALLETS)
  const capElapsedMs = performance.now() - capStart

  assert(capCheck.allowedItems.length === 500, `Expected 500 allowed items, got ${capCheck.allowedItems.length}`)
  assert(capCheck.excessCount === 500, `Expected 500 excess items, got ${capCheck.excessCount}`)
  assert(
    capCheck.warningMessage === 'Only the first 500 will be added; 500 exceed the limit',
    `Unexpected warningMessage: ${String(capCheck.warningMessage)}`,
  )
  assert(capElapsedMs < 50, `Upfront cap validation took too long: ${capElapsedMs.toFixed(2)}ms`)

  // 2. Test store-integrated 1000-item selection with 500-item Watchlist cap enforced
  useWalletStore.setState({ trackedAddresses: [] })
  let storeCapRenderCount = 0
  const unsubCap = useWalletStore.subscribe(() => {
    storeCapRenderCount += 1
  })
  const cappedApiCalls: number[] = []
  const mockFetchCapped: typeof fetch = async (_input, init) => {
    await new Promise((r) => setTimeout(r, 5))
    const body = JSON.parse(String(init?.body ?? '{}')) as { items?: unknown[] }
    const count = body.items?.length ?? 0
    cappedApiCalls.push(count)
    return new Response(
      JSON.stringify({ ok: true, total: count, succeededCount: count, failedCount: 0, failures: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }

  const capSaveStart = performance.now()
  const capSaveRes = await useWalletStore.getState().addWatchAddressesBulk(items1000, {
    chunkSize: WATCHLIST_BULK_CHUNK_SIZE,
    enforceCap: true,
    maxCap: MAX_WATCHLIST_WALLETS,
    customFetch: mockFetchCapped,
  })
  const capSaveElapsedMs = performance.now() - capSaveStart
  unsubCap()

  assert(capSaveRes.allowedCount === 500, `Expected allowedCount 500, got ${capSaveRes.allowedCount}`)
  assert(capSaveRes.excessCount === 500, `Expected excessCount 500, got ${capSaveRes.excessCount}`)
  assert(
    capSaveRes.warningMessage === 'Only the first 500 will be added; 500 exceed the limit',
    `Expected exact cap warning message, got ${String(capSaveRes.warningMessage)}`,
  )
  assert(cappedApiCalls.length === 1 && cappedApiCalls[0] === 500, `Expected 1 bulk API call of 500, got ${JSON.stringify(cappedApiCalls)}`)
  assert(storeCapRenderCount === 1, `Expected 1 store update for 500-item chunk, got ${storeCapRenderCount}`)
  assert(useWalletStore.getState().trackedAddresses.length === 500, `Expected 500 trackedAddresses in store`)

  // 3. Simulate full 1000-address bulk-add (2 chunks of 500) and verify < 5000ms budget & non-blocking main thread
  let trackedState: TrackedAddress[] = []
  let chunkCommitCount = 0
  const bulkChunkSizes: number[] = []
  const progressSnapshots: number[] = []

  let lastTick = performance.now()
  let maxMainThreadBlockMs = 0
  const ticker = setInterval(() => {
    const now = performance.now()
    const delta = now - lastTick
    if (delta > maxMainThreadBlockMs) maxMainThreadBlockMs = delta
    lastTick = now
  }, 5)

  const mockFetch1000: typeof fetch = async (_input, init) => {
    await new Promise((r) => setTimeout(r, 10))
    const body = JSON.parse(String(init?.body ?? '{}')) as { items?: unknown[] }
    const count = body.items?.length ?? 0
    bulkChunkSizes.push(count)
    return new Response(
      JSON.stringify({ ok: true, total: count, succeededCount: count, failedCount: 0, failures: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }

  const bulk1000Start = performance.now()
  const full1000Res = await executeWatchlistBulkChunked({
    items: items1000,
    getTrackedAddresses: () => trackedState,
    commitChunkToStore: (next) => {
      trackedState = next
      chunkCommitCount += 1
    },
    chunkSize: WATCHLIST_BULK_CHUNK_SIZE,
    enforceCap: false,
    customFetch: mockFetch1000,
    onProgress: (prog) => {
      progressSnapshots.push(prog.processed)
    },
  })
  const bulk1000ElapsedMs = performance.now() - bulk1000Start
  clearInterval(ticker)

  assert(full1000Res.processed === 1000, `Expected 1000 processed, got ${full1000Res.processed}`)
  assert(full1000Res.succeeded === 1000, `Expected 1000 succeeded, got ${full1000Res.succeeded}`)
  assert(trackedState.length === 1000, `Expected 1000 tracked records in state, got ${trackedState.length}`)
  assert(
    bulkChunkSizes.length === 2 && bulkChunkSizes[0] === 500 && bulkChunkSizes[1] === 500,
    `Expected 2 bulk API requests of 500 items each, got ${JSON.stringify(bulkChunkSizes)}`,
  )
  assert(chunkCommitCount === 2, `Expected 2 chunk state updates (1 per chunk), got ${chunkCommitCount}`)
  assert(
    progressSnapshots.length === 2 && progressSnapshots[0] === 500 && progressSnapshots[1] === 1000,
    `Expected progress updates at [500, 1000], got ${JSON.stringify(progressSnapshots)}`,
  )
  assert(
    bulk1000ElapsedMs < 5000,
    `1000-address bulk-add exceeded 5000ms budget: took ${bulk1000ElapsedMs.toFixed(2)}ms`,
  )
  assert(
    maxMainThreadBlockMs < 500,
    `Main thread blocked for too long during 1000-address bulk-add: ${maxMainThreadBlockMs.toFixed(2)}ms`,
  )

  process.stdout.write(
    `PASS: test-watchlist-bulk-perf\n` +
      `  - Upfront 500-cap validation (1000 items): ${capElapsedMs.toFixed(2)}ms -> "${capCheck.warningMessage}"\n` +
      `  - Store 500-capped bulk save: ${capSaveElapsedMs.toFixed(2)}ms (API requests: ${cappedApiCalls.length}, store updates: ${storeCapRenderCount})\n` +
      `  - Full 1000-address chunked bulk save (2x500): ${bulk1000ElapsedMs.toFixed(2)}ms (< 5000ms budget), API requests: ${bulkChunkSizes.length}, store updates: ${chunkCommitCount}, max main-thread block: ${maxMainThreadBlockMs.toFixed(2)}ms\n`,
  )
}

void runPerformanceSuite()
