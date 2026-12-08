// lib/vanity-draft-store.ts — Versioned Vanity draft store (IndexedDB primary + localStorage fallback), debounced save, and one-time legacy URL import + strip
import { parseUrlStateForPage } from '@/lib/url-state/parser'
import { PLAN_DEFAULT_KINDS_STORAGE_KEY, parseStoredPlanDefaultKinds } from '@/lib/vanity-plan/default-kinds'
import { loadWorkingBase58State, loadWorkingVanityPatterns, saveWorkingBase58State, VANITY_BASE58_STATE_KEY, VANITY_WORKING_PATTERNS_KEY } from '@/lib/vanity-pattern-storage'
import type { SavedVanityPreset } from '@/lib/vanity-presets'
import { parseNonEvmVanityQueryParams } from '@/lib/vanity-quick-use-non-evm'
import { hasSecretFieldsInPlanPayload } from '@/lib/vanity-shared-plan'
import { parseVanitySearchParams } from '@/lib/vanity-url'
import { parseCompactDraftJson, serializeCompactDraft } from '@/lib/vanity-draft-codec'
import {
  createDefaultVanityDraftState,
  DEFAULT_DRAFT_SAVE_DEBOUNCE_MS,
  VANITY_DRAFT_IDB_KEY,
  VANITY_DRAFT_IDB_NAME,
  VANITY_DRAFT_IDB_STORE,
  VANITY_DRAFT_STORAGE_KEY,
  type VanityDraftState,
} from '@/lib/vanity-draft-types'

export * from '@/lib/vanity-draft-types'
export { compactVanityDraft, estimateVanityDraftBytes, expandVanityDraft, parseCompactDraftJson, serializeCompactDraft } from '@/lib/vanity-draft-codec'

export interface DraftStorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export interface DraftStoreWindowLike {
  location: { pathname: string; search: string; hash?: string }
  history: { replaceState: (data: unknown, unused: string, url: string) => void; state?: unknown }
}

export interface DraftStoreDeps {
  indexedDB?: IDBFactory | null
  localStorage?: DraftStorageLike | null
}

export const LEGACY_VANITY_URL_PARAM_KEYS: ReadonlyArray<string> = [
  'v', 'p', 'patterns', 'w', 'workers', 'stop', 'n', 'secs', 't', 'max', 'preset',
  'save', 'autosave', 'gen', 'scan', 'wc', 'sort', 'histSort',
  'chainMode', 'b58Chain', 'b58Mode', 'b58Pat', 'b58Cs', 'b58Secret', 'addr', 'addresses',
]

const resolveLocalStorage = (deps?: DraftStoreDeps): DraftStorageLike | null => {
  if (deps && 'localStorage' in deps) return deps.localStorage ?? null
  if (typeof window === 'undefined') return null
  try { return window.localStorage } catch { return null }
}

const resolveIdbFactory = (deps?: DraftStoreDeps): IDBFactory | null => {
  if (deps && 'indexedDB' in deps) return deps.indexedDB ?? null
  if (typeof indexedDB !== 'undefined') return indexedDB
  return null
}

const openDraftDb = (factory: IDBFactory): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    try {
      const req = factory.open(VANITY_DRAFT_IDB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(VANITY_DRAFT_IDB_STORE)) {
          db.createObjectStore(VANITY_DRAFT_IDB_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
    } catch (err) {
      reject(err instanceof Error ? err : new Error('IndexedDB unavailable'))
    }
  })

const idbGetRaw = async (factory: IDBFactory): Promise<string | null> => {
  const db = await openDraftDb(factory)
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VANITY_DRAFT_IDB_STORE, 'readonly')
      const req = tx.objectStore(VANITY_DRAFT_IDB_STORE).get(VANITY_DRAFT_IDB_KEY)
      req.onsuccess = () => {
        const val: unknown = req.result
        resolve(typeof val === 'string' ? val : null)
      }
      req.onerror = () => resolve(null)
      tx.oncomplete = () => { try { db.close() } catch {} }
    } catch {
      try { db.close() } catch {}
      resolve(null)
    }
  })
}

const idbPutRaw = async (factory: IDBFactory, value: string): Promise<boolean> => {
  const db = await openDraftDb(factory)
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VANITY_DRAFT_IDB_STORE, 'readwrite')
      const req = tx.objectStore(VANITY_DRAFT_IDB_STORE).put(value, VANITY_DRAFT_IDB_KEY)
      req.onsuccess = () => resolve(true)
      req.onerror = () => resolve(false)
      tx.oncomplete = () => { try { db.close() } catch {} }
    } catch {
      try { db.close() } catch {}
      resolve(false)
    }
  })
}

const idbDeleteRaw = async (factory: IDBFactory): Promise<void> => {
  const db = await openDraftDb(factory)
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VANITY_DRAFT_IDB_STORE, 'readwrite')
      const req = tx.objectStore(VANITY_DRAFT_IDB_STORE).delete(VANITY_DRAFT_IDB_KEY)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      tx.oncomplete = () => { try { db.close() } catch {} }
    } catch {
      try { db.close() } catch {}
      resolve()
    }
  })
}

const migrateLegacyLocalStorageDraft = (ls: DraftStorageLike | null): VanityDraftState | null => {
  if (!ls) return null
  const base = createDefaultVanityDraftState(false)
  let found = false
  if (ls.getItem(VANITY_WORKING_PATTERNS_KEY) && typeof window !== 'undefined' && ls === window.localStorage) {
    const legacy = loadWorkingVanityPatterns()
    if (legacy && legacy.patterns.length > 0) {
      base.patterns = legacy.patterns
      base.targetGroups = legacy.targetGroups ?? []
      found = true
    }
  }
  if (typeof window !== 'undefined' && ls === window.localStorage) {
    const b58 = loadWorkingBase58State()
    if (b58) { base.base58 = b58; found = true }
  }
  const rawKinds = ls.getItem(PLAN_DEFAULT_KINDS_STORAGE_KEY)
  const parsedKinds = parseStoredPlanDefaultKinds(rawKinds)
  if (parsedKinds && parsedKinds.length > 0) {
    base.addressPlan.defaultKinds = parsedKinds
    found = true
  }
  return found ? base : null
}

export const loadVanityDraft = async (deps?: DraftStoreDeps): Promise<VanityDraftState | null> => {
  const idb = resolveIdbFactory(deps)
  if (idb) {
    try {
      const idbRaw = await idbGetRaw(idb)
      const parsedIdb = parseCompactDraftJson(idbRaw)
      if (parsedIdb) return parsedIdb
    } catch { /* fall through to localStorage */ }
  }
  const ls = resolveLocalStorage(deps)
  if (ls) {
    try {
      const lsRaw = ls.getItem(VANITY_DRAFT_STORAGE_KEY)
      const parsedLs = parseCompactDraftJson(lsRaw)
      if (parsedLs) return parsedLs
      return migrateLegacyLocalStorageDraft(ls)
    } catch { /* ignore */ }
  }
  return null
}

export const saveVanityDraft = async (draft: VanityDraftState, deps?: DraftStoreDeps): Promise<boolean> => {
  if (hasSecretFieldsInPlanPayload(draft)) return false
  const serialized = serializeCompactDraft(draft)
  let wrote = false
  const ls = resolveLocalStorage(deps)
  if (ls) {
    try { ls.setItem(VANITY_DRAFT_STORAGE_KEY, serialized); wrote = true } catch { /* ignore */ }
  }
  const idb = resolveIdbFactory(deps)
  if (idb) {
    try { if (await idbPutRaw(idb, serialized)) wrote = true } catch { /* localStorage fallback already written */ }
  }
  return wrote
}

export const clearVanityDraftSync = (deps?: DraftStoreDeps): void => {
  const ls = resolveLocalStorage(deps)
  if (ls) {
    try {
      ls.removeItem(VANITY_DRAFT_STORAGE_KEY)
      ls.removeItem(VANITY_WORKING_PATTERNS_KEY)
      ls.removeItem(VANITY_BASE58_STATE_KEY)
    } catch { /* ignore */ }
  }
  const idb = resolveIdbFactory(deps)
  if (idb) void idbDeleteRaw(idb).catch(() => {})
}

export const clearVanityDraft = async (deps?: DraftStoreDeps): Promise<void> => {
  const ls = resolveLocalStorage(deps)
  if (ls) {
    try {
      ls.removeItem(VANITY_DRAFT_STORAGE_KEY)
      ls.removeItem(VANITY_WORKING_PATTERNS_KEY)
      ls.removeItem(VANITY_BASE58_STATE_KEY)
    } catch { /* ignore */ }
  }
  const idb = resolveIdbFactory(deps)
  if (idb) {
    try { await idbDeleteRaw(idb) } catch { /* ignore */ }
  }
}

export const hasLegacyVanityUrlParams = (searchInput: string | URLSearchParams): boolean => {
  const params = typeof searchInput === 'string'
    ? new URLSearchParams(searchInput.startsWith('?') ? searchInput.slice(1) : searchInput)
    : searchInput
  for (const key of LEGACY_VANITY_URL_PARAM_KEYS) {
    if (key !== 'v' && params.has(key)) return true
  }
  return false
}

export const stripLegacyVanityParamsFromUrl = (winOverride?: DraftStoreWindowLike): boolean => {
  const win = winOverride ?? (typeof window !== 'undefined' ? window : null)
  if (!win) return false
  try {
    const cur = new URLSearchParams(win.location.search.startsWith('?') ? win.location.search.slice(1) : win.location.search)
    let changed = false
    for (const k of LEGACY_VANITY_URL_PARAM_KEYS) {
      if (cur.has(k)) { cur.delete(k); changed = true }
    }
    if (!changed) return false
    const qs = cur.toString()
    const hash = win.location.hash || ''
    const nextUrl = qs ? `${win.location.pathname}?${qs}${hash}` : `${win.location.pathname}${hash}`
    win.history.replaceState(win.history.state ?? null, '', nextUrl)
    return true
  } catch {
    return false
  }
}

export const importLegacyVanityUrlToDraft = async (options?: {
  search?: string
  savedPresets?: SavedVanityPreset[]
  baseDraft?: VanityDraftState | null
  deps?: DraftStoreDeps
  win?: DraftStoreWindowLike
}): Promise<{ imported: boolean; draft: VanityDraftState; strippedUrl: boolean; appliedParts: string[] }> => {
  const win = options?.win ?? (typeof window !== 'undefined' ? window : null)
  const rawSearch = options?.search ?? win?.location.search ?? ''
  const draft = options?.baseDraft ? { ...options.baseDraft, addressPlan: { ...options.baseDraft.addressPlan }, options: { ...options.baseDraft.options } } : createDefaultVanityDraftState(true)
  if (!hasLegacyVanityUrlParams(rawSearch)) {
    const stripped = stripLegacyVanityParamsFromUrl(win ?? undefined)
    return { imported: false, draft, strippedUrl: stripped, appliedParts: [] }
  }
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch)
  const parsedSchema = parseUrlStateForPage('vanity', params)
  const legacyParsed = parseVanitySearchParams(params, options?.savedPresets ?? [])
  const nonEvm = parseNonEvmVanityQueryParams(params)
  const applied = [...parsedSchema.appliedParts]

  if (!params.get('plan')?.trim()) {
    if (legacyParsed.patterns && legacyParsed.patterns.length > 0) {
      draft.patterns = legacyParsed.patterns
    } else if (parsedSchema.appliedParts.some((k) => k.startsWith('patterns='))) {
      draft.patterns = parsedSchema.state.patterns
    } else if (parsedSchema.state.preset && options?.savedPresets?.length) {
      const matched = options.savedPresets.find((p) => p.name.toLowerCase() === parsedSchema.state.preset.toLowerCase())
      if (matched) {
        draft.patterns = matched.patterns
        draft.targetGroups = matched.targetGroups ?? []
      }
    }
    if (parsedSchema.appliedParts.some((k) => k.startsWith('workers='))) draft.options.workerCount = parsedSchema.state.workers
    if (parsedSchema.appliedParts.some((k) => k.startsWith('stop='))) draft.options.stopMode = parsedSchema.state.stop
    if (parsedSchema.appliedParts.some((k) => k.startsWith('n='))) draft.options.targetMatches = parsedSchema.state.n
    if (parsedSchema.appliedParts.some((k) => k.startsWith('secs='))) draft.options.targetSeconds = parsedSchema.state.secs
    if (parsedSchema.appliedParts.some((k) => k.startsWith('t='))) draft.options.maxRunMinutes = parsedSchema.state.t
    if (parsedSchema.appliedParts.some((k) => k.startsWith('max='))) draft.options.maxAttemptsCap = parsedSchema.state.max
    if (parsedSchema.appliedParts.some((k) => k.startsWith('gen='))) draft.options.generationMode = parsedSchema.state.gen
    if (parsedSchema.appliedParts.some((k) => k.startsWith('scan='))) draft.options.seedScanMode = parsedSchema.state.scan
    if (parsedSchema.appliedParts.some((k) => k.startsWith('wc='))) draft.options.seedWordCount = parsedSchema.state.wc
    if (parsedSchema.appliedParts.some((k) => k.startsWith('sort='))) draft.options.sort = parsedSchema.state.sort
    if (parsedSchema.appliedParts.some((k) => k.startsWith('histSort='))) draft.options.histSort = parsedSchema.state.histSort
    if (params.get('save') === '1' || params.get('autosave') === '1' || params.get('save') === 'true') draft.options.autoSaveMatches = true
    if (params.get('chainMode') === 'base58' || nonEvm) {
      draft.options.chainMode = 'base58'
      if (nonEvm) {
        draft.base58 = nonEvm
        saveWorkingBase58State(nonEvm)
      }
      applied.push('chainMode=base58')
    }
    draft.updatedAt = Date.now()
    await saveVanityDraft(draft, options?.deps)
  }

  const strippedUrl = stripLegacyVanityParamsFromUrl(win ?? undefined)
  return { imported: true, draft, strippedUrl, appliedParts: applied }
}

export interface DebouncedDraftSaver {
  schedule: (draft: VanityDraftState) => void
  flush: () => Promise<boolean>
  cancel: () => void
  isPending: () => boolean
}

export const createDebouncedDraftSaver = (
  delayMs: number = DEFAULT_DRAFT_SAVE_DEBOUNCE_MS,
  deps?: DraftStoreDeps
): DebouncedDraftSaver => {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pendingDraft: VanityDraftState | null = null

  const flush = async (): Promise<boolean> => {
    if (timer !== null) { clearTimeout(timer); timer = null }
    if (!pendingDraft) return false
    const snap = pendingDraft
    pendingDraft = null
    return saveVanityDraft(snap, deps)
  }

  const schedule = (draft: VanityDraftState): void => {
    pendingDraft = draft
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      if (!pendingDraft) return
      const snap = pendingDraft
      pendingDraft = null
      void saveVanityDraft(snap, deps)
    }, delayMs)
  }

  const cancel = (): void => {
    if (timer !== null) { clearTimeout(timer); timer = null }
    pendingDraft = null
  }

  return { schedule, flush, cancel, isPending: () => pendingDraft !== null }
}
