// scripts/test-vanity-draft-store.ts — Offline tests for Vanity draft store (500 patterns + 150 plan addresses, IndexedDB + localStorage fallback, legacy import, URL invariants)
import assert from 'node:assert/strict'
import {
  clearVanityDraft,
  createDebouncedDraftSaver,
  createDefaultVanityDraftState,
  estimateVanityDraftBytes,
  importLegacyVanityUrlToDraft,
  loadVanityDraft,
  saveVanityDraft,
  serializeCompactDraft,
  stripLegacyVanityParamsFromUrl,
  type DraftStorageLike,
  type DraftStoreWindowLike,
  type VanityDraftState,
} from '../lib/vanity-draft-store'
import { createDefaultAddressPlanConfig } from '../lib/vanity-plan/build-plan'
import type { VanityPatternInput } from '../lib/vanity-rules'

class MemoryStorage implements DraftStorageLike {
  private map = new Map<string, string>()
  getItem(k: string): string | null { return this.map.get(k) ?? null }
  setItem(k: string, v: string): void { this.map.set(k, v) }
  removeItem(k: string): void { this.map.delete(k) }
  clear(): void { this.map.clear() }
}

const makeMockIdbFactory = (backing: Map<string, string>): IDBFactory => {
  const makeRequest = <T,>(run: () => T): IDBRequest<T> => {
    const req: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null }
    queueMicrotask(() => {
      try {
        req.result = run()
        if (typeof req.onsuccess === 'function') req.onsuccess({ target: req })
      } catch (err) {
        req.error = err
        if (typeof req.onerror === 'function') req.onerror({ target: req })
      }
    })
    return req as unknown as IDBRequest<T>
  }
  const factory: Record<string, unknown> = {
    open: (_name: string) => {
      const db: Record<string, unknown> = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => ({}),
        close: () => {},
        transaction: () => {
          const tx: Record<string, unknown> = {
            oncomplete: null,
            objectStore: () => ({
              get: (k: string) => makeRequest(() => backing.get(k)),
              put: (v: string, k: string) => makeRequest(() => { backing.set(k, v); return k }),
              delete: (k: string) => makeRequest(() => { backing.delete(k) }),
            }),
          }
          return tx
        },
      }
      const openReq: Record<string, unknown> = { result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null }
      queueMicrotask(() => {
        if (typeof openReq.onupgradeneeded === 'function') openReq.onupgradeneeded({ target: openReq })
        if (typeof openReq.onsuccess === 'function') openReq.onsuccess({ target: openReq })
      })
      return openReq
    },
  }
  return factory as unknown as IDBFactory
}

const build500Patterns = (): VanityPatternInput[] =>
  Array.from({ length: 500 }, (_, i) => ({
    id: `pat-${i}`,
    mode: i % 3 === 0 ? 'both' : i % 2 === 0 ? 'suffix' : 'prefix',
    prefix: i % 2 === 1 || i % 3 === 0 ? (0x100 + i).toString(16).padStart(4, '0') : '',
    suffix: i % 2 === 0 ? (0x200 + i).toString(16).padStart(4, '0') : '',
    ...(i % 10 === 0 ? { targetGroupId: 'grp-1', targetGroupLabel: 'Core' } : {}),
    label: `Pattern-${i}`,
  }))

const build150Addresses = (): { addresses: string[]; configs: VanityDraftState['addressPlan']['configs'] } => {
  const addresses: string[] = []
  const configs: VanityDraftState['addressPlan']['configs'] = {}
  for (let i = 0; i < 150; i += 1) {
    const addr = `0x${(i + 1).toString(16).padStart(40, 'a')}`
    addresses.push(addr)
    const cfg = createDefaultAddressPlanConfig(`Wallet ${i}`, i % 2 === 0 ? ['prefix', 'suffix'] : ['both', 'traits'])
    cfg.prefixLen = (i % 4) + 2
    configs[addr.toLowerCase()] = cfg
  }
  return { addresses, configs }
}

const makeFakeWindow = (initialPathSearch: string): DraftStoreWindowLike & { currentUrl: string; replaceCalls: number } => {
  const url = new URL(`https://ledgerly.local${initialPathSearch}`)
  const win: DraftStoreWindowLike & { currentUrl: string; replaceCalls: number } = {
    currentUrl: `${url.pathname}${url.search}${url.hash}`,
    replaceCalls: 0,
    location: {
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
    },
    history: {
      state: null,
      replaceState: (_d, _u, nextUrl) => {
        const parsed = new URL(nextUrl, 'https://ledgerly.local')
        win.location.pathname = parsed.pathname
        win.location.search = parsed.search
        win.location.hash = parsed.hash
        win.currentUrl = `${parsed.pathname}${parsed.search}${parsed.hash}`
        win.replaceCalls += 1
      },
    },
  }
  return win
}

const runTests = async (): Promise<void> => {
  const idbBacking = new Map<string, string>()
  const idbMock = makeMockIdbFactory(idbBacking)
  const lsMock = new MemoryStorage()
  const { addresses, configs } = build150Addresses()

  const bigDraft = createDefaultVanityDraftState(false)
  bigDraft.patterns = build500Patterns()
  bigDraft.targetGroups = [{ id: 'grp-1', label: 'Core', mode: 'and-all', minRules: 2, enforcement: 'worker' }]
  bigDraft.addressPlan = {
    addresses,
    configs,
    defaultKinds: ['prefix', 'suffix'],
    groupByAddress: true,
    planRunMode: 'one-by-one',
    dropFulfilledPatterns: false,
  }
  bigDraft.options.workerCount = 8
  bigDraft.options.generationMode = 'seed-12'
  bigDraft.options.seedWordCount = 24

  // Case 1: Round-trip 500 patterns + 150 plan addresses via IndexedDB
  const compactBytes = estimateVanityDraftBytes(bigDraft)
  assert.ok(compactBytes > 0 && compactBytes < 100_000, `Expected compact draft < 100KB, got ${compactBytes}`)
  assert.equal(await saveVanityDraft(bigDraft, { indexedDB: idbMock, localStorage: lsMock }), true)
  lsMock.clear() // Force read purely from IndexedDB
  const fromIdb = await loadVanityDraft({ indexedDB: idbMock, localStorage: lsMock })
  assert.ok(fromIdb)
  assert.equal(fromIdb.patterns.length, 500)
  assert.equal(fromIdb.addressPlan.addresses.length, 150)
  assert.equal(Object.keys(fromIdb.addressPlan.configs).length, 150)
  assert.equal(fromIdb.addressPlan.groupByAddress, true)
  assert.equal(fromIdb.addressPlan.planRunMode, 'one-by-one')
  assert.equal(fromIdb.options.generationMode, 'seed-12')
  assert.equal(fromIdb.options.seedWordCount, 24)
  console.log(`PASS case 1: round-trip 500 patterns + 150 plan addresses through IndexedDB (${compactBytes} bytes compact)`)

  // Case 2: localStorage fallback when IndexedDB unavailable + debounced persistence
  await clearVanityDraft({ indexedDB: idbMock, localStorage: lsMock })
  const saver = createDebouncedDraftSaver(20, { indexedDB: null, localStorage: lsMock })
  saver.schedule(bigDraft)
  assert.equal(saver.isPending(), true)
  assert.equal(await saver.flush(), true)
  assert.equal(saver.isPending(), false)
  const fromLsFallback = await loadVanityDraft({ indexedDB: null, localStorage: lsMock })
  assert.ok(fromLsFallback)
  assert.equal(fromLsFallback.patterns.length, 500)
  assert.equal(fromLsFallback.addressPlan.addresses.length, 150)
  console.log('PASS case 2: localStorage fallback and debounced flush round-trip 500 patterns + 150 plan addresses')

  // Case 3: One-time legacy URL import + URL strip
  const win = makeFakeWindow('/vanity?v=1&p=prefix:dead:lbl=Vault,suffix:beef!&w=6&stop=duration&t=15&gen=seed-12&scan=wide&wc=24&save=1#patterns')
  const imported = await importLegacyVanityUrlToDraft({ deps: { indexedDB: idbMock, localStorage: lsMock }, win })
  assert.equal(imported.imported, true)
  assert.equal(imported.strippedUrl, true)
  assert.equal(win.location.search, '')
  assert.equal(win.currentUrl, '/vanity#patterns')
  assert.equal(imported.draft.patterns.length, 2)
  assert.equal(imported.draft.patterns[0].prefix, 'dead')
  assert.equal(imported.draft.patterns[0].label, 'Vault')
  assert.equal(imported.draft.options.workerCount, 6)
  assert.equal(imported.draft.options.stopMode, 'duration')
  assert.equal(imported.draft.options.generationMode, 'seed-12')
  assert.equal(imported.draft.options.seedWordCount, 24)
  assert.equal(imported.draft.options.autoSaveMatches, true)
  console.log('PASS case 3: legacy URL parameters imported once into draft store and stripped to clean /vanity#patterns')

  // Case 4: URL unchanged across edits and preserves explicit ?plan=id while stripping legacy p=
  const editBeforeUrl = win.currentUrl
  bigDraft.patterns[0].prefix = 'cafe'
  await saveVanityDraft(bigDraft, { indexedDB: idbMock, localStorage: lsMock })
  stripLegacyVanityParamsFromUrl(win)
  assert.equal(win.location.search, '')
  assert.equal(win.currentUrl, editBeforeUrl)
  const planWin = makeFakeWindow('/vanity?plan=AbCdEfGhIjKlMnOpQrStUv&p=prefix:cafe')
  stripLegacyVanityParamsFromUrl(planWin)
  assert.equal(planWin.location.search, '?plan=AbCdEfGhIjKlMnOpQrStUv')
  console.log('PASS case 4: URL remains clean with zero patterns/addresses after edits while preserving ?plan=id until loaded')

  // Case 5: Reject secret fields in draft persistence & verify compact serialized string size
  const secretDraft = createDefaultVanityDraftState(true)
  secretDraft.patterns[0].label = 'abandon ability able about above absent absorb abstract absurd abuse access accident'
  assert.equal(await saveVanityDraft(secretDraft, { indexedDB: null, localStorage: lsMock }), false)
  assert.ok(serializeCompactDraft(bigDraft).length < 100_000)
  console.log('PASS case 5: secret-contaminated draft rejected and compact JSON payload stays compact')
}

void runTests()
