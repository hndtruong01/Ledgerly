// scripts/test-watchlist-bulk-perf.ts — Performance and correctness test for unlimited Watchlist bulk-add in 500-item chunks and shared count source
import {
  executeWatchlistBulkChunked,
  getSharedWatchlistTrackedCount,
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

const parseChunkLength = (rawBody: string): number => {
  const parsed: unknown = JSON.parse(rawBody)
  if (typeof parsed === 'object' && parsed !== null && 'items' in parsed && Array.isArray(parsed.items)) {
    return parsed.items.length
  }
  return 0
}

async function runPerformanceSuite(): Promise<void> {
  const items1000 = makeSyntheticWatchItems(1000)

  const capStart = performance.now()
  const capCheck = validateWatchlistBulkCap(items1000, [])
  const capElapsedMs = performance.now() - capStart

  assert(capCheck.allowedItems.length === 1000, `Expected 1000 allowed items, got ${capCheck.allowedItems.length}`)
  assert(capCheck.excessCount === 0, `Expected 0 excess items, got ${capCheck.excessCount}`)
  assert(capCheck.warningMessage === null, `Unexpected warningMessage: ${String(capCheck.warningMessage)}`)
  assert(capElapsedMs < 50, `Upfront validation took too long: ${capElapsedMs.toFixed(2)}ms`)

  useWalletStore.setState({ trackedAddresses: [] })
  let storeCapRenderCount = 0
  const unsubCap = useWalletStore.subscribe(() => {
    storeCapRenderCount += 1
  })
  const chunkedApiCalls: number[] = []
  const mockFetchUnlimited: typeof fetch = async (_input, init) => {
    await new Promise((r) => setTimeout(r, 5))
    const count = parseChunkLength(String(init?.body ?? '{}'))
    chunkedApiCalls.push(count)
    return new Response(
      JSON.stringify({ ok: true, total: count, succeededCount: count, failedCount: 0, failures: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }

  const saveStart = performance.now()
  const saveRes = await useWalletStore.getState().addWatchAddressesBulk(items1000, {
    chunkSize: WATCHLIST_BULK_CHUNK_SIZE,
    customFetch: mockFetchUnlimited,
  })
  const saveElapsedMs = performance.now() - saveStart
  unsubCap()

  assert(saveRes.allowedCount === 1000, `Expected allowedCount 1000, got ${saveRes.allowedCount}`)
  assert(saveRes.excessCount === 0, `Expected excessCount 0, got ${saveRes.excessCount}`)
  assert(saveRes.warningMessage === null, `Expected null warning message, got ${String(saveRes.warningMessage)}`)
  assert(
    chunkedApiCalls.length === 2 && chunkedApiCalls[0] === 500 && chunkedApiCalls[1] === 500,
    `Expected 2 bulk API calls of 500, got ${JSON.stringify(chunkedApiCalls)}`,
  )
  assert(storeCapRenderCount === 2, `Expected 2 store updates for 2 chunks of 500, got ${storeCapRenderCount}`)
  assert(
    getSharedWatchlistTrackedCount(useWalletStore.getState().trackedAddresses) === 1000,
    `Expected 1000 trackedAddresses in shared count`,
  )

  let trackedState: TrackedAddress[] = []
  let chunkCommitCount = 0
  const bulkChunkSizes: number[] = []
  const progressSnapshots: number[] = []

  const mockFetch1000: typeof fetch = async (_input, init) => {
    await new Promise((r) => setTimeout(r, 10))
    const count = parseChunkLength(String(init?.body ?? '{}'))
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
    customFetch: mockFetch1000,
    onProgress: (prog) => {
      progressSnapshots.push(prog.processed)
    },
  })
  const bulk1000ElapsedMs = performance.now() - bulk1000Start

  assert(full1000Res.processed === 1000, `Expected 1000 processed, got ${full1000Res.processed}`)
  assert(full1000Res.succeeded === 1000, `Expected 1000 succeeded, got ${full1000Res.succeeded}`)
  assert(getSharedWatchlistTrackedCount(trackedState) === 1000, `Expected 1000 tracked records in state`)
  assert(
    bulkChunkSizes.length === 2 && bulkChunkSizes[0] === 500 && bulkChunkSizes[1] === 500,
    `Expected 2 bulk API requests of 500 items each, got ${JSON.stringify(bulkChunkSizes)}`,
  )
  assert(chunkCommitCount === 2, `Expected 2 chunk state updates, got ${chunkCommitCount}`)
  assert(
    progressSnapshots.length === 2 && progressSnapshots[0] === 500 && progressSnapshots[1] === 1000,
    `Expected progress updates at [500, 1000], got ${JSON.stringify(progressSnapshots)}`,
  )
  assert(saveElapsedMs < 5000 && bulk1000ElapsedMs < 5000, `Bulk add exceeded 5000ms budget`)
  process.stdout.write(`PASS: test-watchlist-bulk-perf (${bulk1000ElapsedMs.toFixed(2)}ms)\n`)
}

void runPerformanceSuite()
