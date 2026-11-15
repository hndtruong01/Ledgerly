// scripts/test-vanity-bulk-strategy.ts — Unit & integration tests for lag-free Vanity bulk save and RAM micro-batch auto-save
import { computeAdaptiveChunkSize, createBulkSaveController } from '@/lib/bulk-save-controller'
import { saveWalletsChunkedBulk, WATCHLIST_BULK_CHUNK_SIZE, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { createVanityAutoSaveBatcher } from '@/lib/vanity-auto-save-batcher'
import type { VanityMatchSyncStatus } from '@/lib/vanity-match-saver'
import { writeThroughSaveVanityMatchesBulk } from '@/lib/vanity-match-meta-client'
import { sanitizeVanityMatchMetaDoc } from '@/lib/vanity-matches-bulk'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}

const makeRawKeyItem = (i: number, type: 'key' | 'seed' = 'key'): BulkWalletSaveItem => ({
  id: `wal-${i}`,
  label: `Vanity-${i}`,
  chain: 'ethereum',
  family: 'evm',
  address: `0x${(i + 1).toString(16).padStart(40, '0')}`,
  type,
  secretType: type,
  secret: type === 'seed'
    ? 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
    : `0x${(i + 1).toString(16).padStart(64, 'a')}`,
  derivationPath: type === 'seed' ? "m/44'/60'/0'/0/0" : 'vanity/secp256k1',
})

const toPrivHex = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, 'b')}`

const makeMatch = (i: number): VanityMatchEntry => ({
  id: `m-${i}`,
  address: `0x${(i + 100).toString(16).padStart(40, '0')}`,
  privateKey: toPrivHex(i + 100),
  matchedPattern: '0x000',
  highlightRanges: [[0, 3]],
  attempts: 100 + i,
  elapsedMs: 50 + i,
  secretType: 'key',
})

async function runTests(): Promise<void> {
  // 1. Adaptive chunk sizes
  assert(computeAdaptiveChunkSize([{ type: 'key' }], 'mongodb') === 100, 'MongoDB raw-key chunk must be 100')
  assert(computeAdaptiveChunkSize([{ type: 'seed', secretType: 'seed' }], 'mongodb') === 50, 'MongoDB seed chunk must be 50')
  assert(computeAdaptiveChunkSize([{ type: 'key' }], 'sheet') === 40, 'Sheet raw-key chunk must be 40')
  assert(computeAdaptiveChunkSize([{ type: 'seed', secretType: 'seed' }], 'sheet') === 25, 'Sheet seed chunk must be 25')
  assert(computeAdaptiveChunkSize([{ type: 'key' }], 'mongodb', WATCHLIST_BULK_CHUNK_SIZE) === 500, 'Explicit chunkSize must be respected')

  // 2. Pause / Resume / Cancel controller on saveWalletsChunkedBulk
  const items250 = Array.from({ length: 250 }, (_, i) => makeRawKeyItem(i))
  const controller = createBulkSaveController()
  let apiChunkCalls = 0
  const mockFetchPauseCancel: typeof fetch = async (input, init) => {
    const url = String(input)
    const parsed: unknown = JSON.parse(String(init?.body ?? '{}'))
    const count = typeof parsed === 'object' && parsed !== null && 'items' in parsed && Array.isArray(parsed.items) ? parsed.items.length : 0
    if (url.includes('/api/addresses/bulk')) {
      apiChunkCalls += 1
      if (apiChunkCalls === 1) controller.pause()
      if (apiChunkCalls === 2) controller.cancel()
    }
    return new Response(JSON.stringify({ ok: true, succeededCount: count, failedCount: 0, failures: [] }), { status: 200 })
  }

  const bulkPromise = saveWalletsChunkedBulk(items250, undefined, {
    actionType: 'manual-save',
    skipSessionBootstrap: true,
    controller,
    customFetch: mockFetchPauseCancel,
  })
  await new Promise((r) => setTimeout(r, 25))
  assert(controller.getState().paused && apiChunkCalls === 1, 'Controller must pause cleanly after chunk 1')
  controller.resume()
  const cancelRes = await bulkPromise
  assert(cancelRes.cancelled === true, 'Cancelled bulk save must mark cancelled=true')
  assert(cancelRes.processed === 200 && cancelRes.succeeded === 200, `Expected 200 processed/succeeded before cancel, got ${cancelRes.processed}/${cancelRes.succeeded}`)

  // 3. RAM Micro-Batch Auto-Save Queue (25 items threshold + live toggle guard + bulk meta)
  let liveToggle = true
  let backendBatches: number[] = []
  let metaBatches: number[] = []
  const statusUpdates: Record<string, VanityMatchSyncStatus> = {}
  let confirmedTotal = 0

  const batcher = createVanityAutoSaveBatcher({
    batchSize: 25,
    flushIntervalMs: 120,
    readLiveToggle: () => liveToggle,
    onStatusesBatch: (u) => Object.assign(statusUpdates, u),
    onConfirmedSaved: (_runId, n) => { confirmedTotal += n },
    saveBackend: async (items) => {
      backendBatches.push(items.length)
      return { processed: items.length, total: items.length, succeeded: items.length, failed: 0, failures: [] }
    },
    saveMetaBulk: async (matches) => {
      metaBatches.push(matches.length)
      return true
    },
  })

  for (let i = 0; i < 30; i += 1) batcher.enqueue(makeMatch(i), 'run-1')
  batcher.enqueue(makeMatch(0), 'run-1') // duplicate address ignored
  await new Promise((r) => setTimeout(r, 220))

  assert(backendBatches.length === 2 && backendBatches[0] === 25 && backendBatches[1] === 5, `Expected [25, 5] micro-batches, got ${JSON.stringify(backendBatches)}`)
  assert(metaBatches.length === 2 && metaBatches[0] === 25 && metaBatches[1] === 5, `Expected [25, 5] metadata calls, got ${JSON.stringify(metaBatches)}`)
  assert(confirmedTotal === 30, `Expected 30 confirmed saves, got ${confirmedTotal}`)
  assert(statusUpdates['m-0'] === 'Saved' && statusUpdates['m-29'] === 'Saved', 'All micro-batched matches must be Saved')

  // Live toggle turned OFF before queued flush must block backend writes
  liveToggle = false
  backendBatches = []
  batcher.enqueue(makeMatch(99), 'run-1')
  await batcher.flush()
  assert(backendBatches.length === 0, 'Live toggle OFF must prevent backend writes during queued flush')
  assert(statusUpdates['m-99'] === 'Not saved', 'Queued match flushed after toggle OFF must be Not saved')

  // 4. Bulk metadata client batches 500 items into <=200 chunks and strips secrets
  const metaPayloads: number[] = []
  let leakedSecret = false
  const okMeta = await writeThroughSaveVanityMatchesBulk(
    Array.from({ length: 450 }, (_, i) => ({ ...makeMatch(i), seedPhrase: 'abandon about' })),
    {
      ignoreSheetRouting: true,
      customFetch: async (_url, init) => {
        const raw = String(init?.body ?? '{}')
        if (raw.includes('privateKey') || raw.includes('seedPhrase') || raw.includes('abandon')) leakedSecret = true
        const parsed: unknown = JSON.parse(raw)
        if (typeof parsed === 'object' && parsed !== null && 'items' in parsed && Array.isArray(parsed.items)) metaPayloads.push(parsed.items.length)
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      },
    },
  )
  assert(okMeta && !leakedSecret, 'Bulk metadata client must never leak privateKey or seedPhrase')
  assert(metaPayloads.length === 3 && metaPayloads[0] === 200 && metaPayloads[1] === 200 && metaPayloads[2] === 50, `Expected [200, 200, 50] meta chunks, got ${JSON.stringify(metaPayloads)}`)

  const doc = sanitizeVanityMatchMetaDoc({ ...makeMatch(1), seedPhrase: 'secret words' }, 'u1')
  assert(doc !== null && doc.privateKey === '' && !('seedPhrase' in doc), 'Sanitized metadata doc must strip secrets')

  console.log('PASS: test-vanity-bulk-strategy (adaptive chunks, Pause/Resume/Cancel, RAM micro-batcher, bulk meta, no-secrets)')
}

void runTests()
