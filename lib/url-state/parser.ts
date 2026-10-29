// lib/url-state/parser.ts — Parse, clamp, omit-defaults serialize, legacy alias resolution, and secret denylist validation
import {
  DEFAULT_ACTIVITY_URL_STATE,
  DEFAULT_RECOVER_URL_STATE,
  DEFAULT_SETTINGS_URL_STATE,
  DEFAULT_VANITY_URL_STATE,
  DEFAULT_WALLETS_URL_STATE,
  DEFAULT_WORDLIST_URL_STATE,
  PAGE_URL_SCHEMAS,
  SECRET_KEY_DENYLIST,
  URL_STATE_VERSION,
  type ActivityUrlState,
  type RecoverUrlState,
  type SettingsUrlState,
  type UrlPageId,
  type VanityUrlState,
  type WalletsUrlState,
  type WordlistUrlState,
} from '@/lib/url-state/schemas'

export type PageStateMap = {
  vanity: VanityUrlState
  wordlist: WordlistUrlState
  recover: RecoverUrlState
  wallets: WalletsUrlState
  activity: ActivityUrlState
  settings: SettingsUrlState
}

export interface ParsedUrlStateResult<K extends UrlPageId> {
  state: PageStateMap[K]
  loadedFromLink: boolean
  appliedParts: string[]
  ignoredParts: string[]
}

const clampInt = (raw: string | null, min: number, max: number, fallback: number): { val: number; clamped: boolean; valid: boolean } => {
  if (raw === null || raw.trim() === '') return { val: fallback, clamped: false, valid: false }
  const n = Number(raw)
  if (!Number.isFinite(n)) return { val: fallback, clamped: false, valid: false }
  const rounded = Math.round(n)
  const clampedVal = Math.max(min, Math.min(max, rounded))
  return { val: clampedVal, clamped: clampedVal !== rounded, valid: true }
}

const parseBool = (raw: string | null): boolean | null => {
  if (raw === '1' || raw === 'true') return true
  if (raw === '0' || raw === 'false') return false
  return null
}

export const validateSchemasAgainstSecretDenylist = (): { ok: boolean; violations: string[] } => {
  const violations: string[] = []
  const strictForbidden = new Set([
    'seed', 'seeds', 'key', 'keys', 'phrase', 'passphrase', 'passphrases',
    'pass', 'mnemonic', 'secret', 'privatekey', 'poolwords', 'knownwords',
    'hints', 'showseeds', 'show-seeds', 'results', 'snapshot',
  ])
  for (const [page, schema] of Object.entries(PAGE_URL_SCHEMAS)) {
    for (const [fieldKey, fieldSchema] of Object.entries(schema.shape)) {
      const lower = fieldKey.toLowerCase()
      if (strictForbidden.has(lower)) violations.push(`${page}.${fieldKey} is in SECRET_KEY_DENYLIST`)
      if (lower === 'words' && fieldSchema.safeParse('abandon ability').success) {
        violations.push(`${page}.${fieldKey} accepts string seed words`)
      }
    }
  }
  return { ok: violations.length === 0, violations }
}

const parseVanityPatterns = (raw: string): VanityUrlState['patterns'] => {
  const chunks = raw.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 5)
  const out: VanityUrlState['patterns'] = []
  for (let i = 0; i < chunks.length; i += 1) {
    const token = chunks[i]
    const mBoth = /^both:([0-9a-fA-F]{1,10})\.\.([0-9a-fA-F]{1,10})(:cs)?$/i.exec(token)
    const mPre = /^prefix:([0-9a-fA-F]{1,10})(:cs)?$/i.exec(token)
    const mSuf = /^suffix:([0-9a-fA-F]{1,10})(:cs)?$/i.exec(token)
    if (mBoth) out.push({ id: `pat-${i}`, mode: 'both', prefix: mBoth[1], suffix: mBoth[2], ...(mBoth[3] ? { caseSensitive: true } : {}) })
    else if (mPre) out.push({ id: `pat-${i}`, mode: 'prefix', prefix: mPre[1], suffix: '', ...(mPre[2] ? { caseSensitive: true } : {}) })
    else if (mSuf) out.push({ id: `pat-${i}`, mode: 'suffix', prefix: '', suffix: mSuf[1], ...(mSuf[2] ? { caseSensitive: true } : {}) })
  }
  return out
}

const serializeVanityPatterns = (patterns: VanityUrlState['patterns']): string =>
  patterns.map((p) => {
    const cs = p.caseSensitive ? ':cs' : ''
    if (p.mode === 'both' && p.prefix && p.suffix) return `both:${p.prefix}..${p.suffix}${cs}`
    if (p.mode === 'suffix' && p.suffix) return `suffix:${p.suffix}${cs}`
    if (p.prefix) return `prefix:${p.prefix}${cs}`
    return ''
  }).filter(Boolean).join('|')

export function parseUrlStateForPage<K extends UrlPageId>(page: K, searchInput: string | URLSearchParams, options?: { allowLinkAutostart?: boolean }): ParsedUrlStateResult<K>
export function parseUrlStateForPage(page: UrlPageId, searchInput: string | URLSearchParams, options?: { allowLinkAutostart?: boolean }): ParsedUrlStateResult<UrlPageId> {
  const params = typeof searchInput === 'string' ? new URLSearchParams(searchInput.startsWith('?') ? searchInput.slice(1) : searchInput) : searchInput
  const allowAuto = options?.allowLinkAutostart ?? false, applied: string[] = [], ignored: string[] = []
  const hasAnyParam = Array.from(params.keys()).length > 0
  const checkUnknownAndSecrets = (allowedKeys: Set<string>): void => {
    for (const key of params.keys()) {
      const lower = key.toLowerCase()
      if (SECRET_KEY_DENYLIST.includes(lower) && !(page === 'wordlist' && key === 'words')) ignored.push(`${key} (blocked secret key)`)
      else if (!allowedKeys.has(key)) ignored.push(`${key} (unknown key)`)
    }
  }
  const finish = (state: PageStateMap[UrlPageId]): ParsedUrlStateResult<UrlPageId> => ({
    state, loadedFromLink: hasAnyParam && (applied.length > 0 || ignored.length > 0), appliedParts: applied, ignoredParts: ignored,
  })

  if (page === 'vanity') {
    checkUnknownAndSecrets(new Set(['v', 'p', 'patterns', 'w', 'workers', 'stop', 'n', 'secs', 't', 'max', 'preset', 'save', 'autostart', 'delay']))
    const st: VanityUrlState = { ...DEFAULT_VANITY_URL_STATE, patterns: [...DEFAULT_VANITY_URL_STATE.patterns] }
    const rawP = params.get('patterns') ?? params.get('p')
    if (rawP !== null) { const parsedP = parseVanityPatterns(rawP); if (parsedP.length > 0) { st.patterns = parsedP; applied.push(`patterns=${parsedP.length}`) } else ignored.push('patterns (invalid)') }
    const rawW = params.get('workers') ?? params.get('w')
    if (rawW !== null) { const c = clampInt(rawW, 1, 16, st.workers); if (c.valid) { st.workers = c.val; applied.push(`workers=${c.val}`); if (c.clamped) ignored.push(`workers clamped to ${c.val}`) } else ignored.push('workers') }
    const rawStop = params.get('stop')
    if (rawStop !== null) {
      if (rawStop === 'matches' || rawStop === 'duration' || rawStop === 'manual') { st.stop = rawStop; applied.push(`stop=${rawStop}`) }
      else if (rawStop === 'until') { st.stop = 'manual'; applied.push('stop=manual') } else ignored.push('stop')
    }
    for (const [k, min, max] of [['n', 1, 50], ['secs', 1, 86400], ['t', 1, 1440], ['max', 0, 1_000_000_000], ['delay', 1, 3600]] as const) {
      const raw = params.get(k)
      if (raw !== null) { const c = clampInt(raw, min, max, st[k]); if (c.valid) { st[k] = c.val; applied.push(`${k}=${c.val}`); if (c.clamped) ignored.push(`${k} clamped to ${c.val}`) } else ignored.push(k) }
    }
    const rawPreset = params.get('preset')
    if (rawPreset !== null) { st.preset = rawPreset.slice(0, 64); applied.push(`preset=${st.preset}`) }
    for (const bk of ['save', 'autostart'] as const) {
      const b = parseBool(params.get(bk))
      if (b !== null) {
        if (bk === 'autostart') st.autostart = b
        if (b && !allowAuto) ignored.push(`${bk} (requires allowLinkAutostart)`)
        else { st[bk] = b; applied.push(`${bk}=${b}`) }
      }
    }
    return finish(st)
  }

  if (page === 'wordlist') {
    checkUnknownAndSecrets(new Set(['v', 'tab', 'type', 'words', 'mode', 'qty', 'secs', 'prefix', 'throttle', 'source', 'effects', 'history', 'autosave', 'save', 'autostart', 'delay']))
    const st: WordlistUrlState = { ...DEFAULT_WORDLIST_URL_STATE }
    const rawTab = params.get('tab')?.trim().toLowerCase() ?? null
    if (rawTab !== null) { if (rawTab === 'generate' || rawTab === 'inspect' || rawTab === 'directory') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push('tab') }
    const rawType = params.get('type')?.trim().toLowerCase() ?? null
    if (rawType !== null) {
      if (rawType === 'seed' || rawType === 'key') { st.type = rawType; applied.push(`type=${rawType}`) }
      else if (rawType === 'private-key') { st.type = 'key'; applied.push('type=key') } else ignored.push('type')
    }
    const rawWords = params.get('words')?.trim() ?? null
    if (rawWords !== null) {
      if (rawWords === '12') { st.words = 12; applied.push('words=12') }
      else if (rawWords === '24') { st.words = 24; applied.push('words=24') } else ignored.push('words (must be 12 or 24, never seed words)')
    }
    const rawMode = params.get('mode')?.trim().toLowerCase() ?? null
    if (rawMode !== null) {
      if (rawMode === 'qty' || rawMode === 'secs' || rawMode === 'until') { st.mode = rawMode; applied.push(`mode=${rawMode}`) }
      else if (rawMode === 'quantity') { st.mode = 'qty'; applied.push('mode=qty') }
      else if (rawMode === 'duration') { st.mode = 'secs'; applied.push('mode=secs') }
      else if (rawMode === 'until-stopped') { st.mode = 'until'; applied.push('mode=until') } else ignored.push('mode')
    }
    for (const [k, min, max] of [['qty', 1, 1000], ['secs', 1, 60], ['delay', 1, 3600]] as const) {
      const raw = params.get(k)
      if (raw !== null) { const c = clampInt(raw, min, max, st[k]); if (c.valid) { st[k] = c.val; applied.push(`${k}=${c.val}`); if (c.clamped) ignored.push(`${k} clamped to ${c.val}`) } else ignored.push(k) }
    }
    const rawPrefix = params.get('prefix')
    if (rawPrefix !== null) { const sanitized = rawPrefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30); if (sanitized.length > 0) { st.prefix = sanitized; applied.push(`prefix=${st.prefix}`) } else ignored.push('prefix') }
    const rawThrottle = params.get('throttle')?.trim().toLowerCase() ?? null
    if (rawThrottle !== null) { if (rawThrottle === 'low' || rawThrottle === 'medium' || rawThrottle === 'high') { st.throttle = rawThrottle; applied.push(`throttle=${rawThrottle}`) } else ignored.push('throttle') }
    const rawSource = params.get('source')?.trim().toLowerCase() ?? null
    if (rawSource !== null) { if (rawSource === 'full' || rawSource === 'pool') { st.source = rawSource; applied.push(`source=${rawSource}`) } else ignored.push('source') }
    for (const bk of ['effects', 'history'] as const) { const b = parseBool(params.get(bk)); if (b !== null) { st[bk] = b; applied.push(`${bk}=${b}`) } else if (params.get(bk) !== null) ignored.push(bk) }
    const rawAutosave = params.get('autosave') ?? params.get('save')
    if (rawAutosave !== null) { const b = parseBool(rawAutosave); if (b !== null) { if (b && !allowAuto) ignored.push('autosave (requires allowLinkAutostart)'); else { st.autosave = b; applied.push(`autosave=${b}`) } } else ignored.push('autosave') }
    const rawAutostart = params.get('autostart')
    if (rawAutostart !== null) { const b = parseBool(rawAutostart); if (b !== null) { st.autostart = b; if (b && !allowAuto) ignored.push('autostart (requires allowLinkAutostart)'); else applied.push(`autostart=${b}`) } else ignored.push('autostart') }
    return finish(st)
  }

  if (page === 'recover') {
    checkUnknownAndSecrets(new Set(['v', 'target', 'mode', 'missing', 'preset', 'from', 'to']))
    const st: RecoverUrlState = { ...DEFAULT_RECOVER_URL_STATE }
    const rawTarget = params.get('target')
    if (rawTarget !== null) { st.target = rawTarget.trim().slice(0, 128); applied.push(`target=${st.target.slice(0, 12)}`) }
    const rawMode = params.get('mode')
    if (rawMode !== null) { if (rawMode === 'missing-words' || rawMode === 'passphrase' || rawMode === 'derivation-scan') { st.mode = rawMode; applied.push(`mode=${rawMode}`) } else ignored.push('mode') }
    const rawMissing = params.get('missing')
    if (rawMissing !== null) { const c = clampInt(rawMissing, 1, 2, st.missing); if (c.valid) { st.missing = c.val; applied.push(`missing=${c.val}`); if (c.clamped) ignored.push(`missing clamped to ${c.val}`) } else ignored.push('missing') }
    const rawPreset = params.get('preset')
    if (rawPreset !== null) { if (rawPreset === 'ethereum' || rawPreset === 'ledger-live' || rawPreset === 'legacy-mew' || rawPreset === 'bitcoin-bip84' || rawPreset === 'solana') { st.preset = rawPreset; applied.push(`preset=${rawPreset}`) } else ignored.push('preset') }
    for (const [k, min, max] of [['from', 0, 999], ['to', 1, 1000]] as const) {
      const raw = params.get(k)
      if (raw !== null) { const c = clampInt(raw, min, max, st[k]); if (c.valid) { st[k] = c.val; applied.push(`${k}=${c.val}`); if (c.clamped) ignored.push(`${k} clamped to ${c.val}`) } else ignored.push(k) }
    }
    if (st.to <= st.from) st.to = Math.min(1000, st.from + 1)
    return finish(st)
  }

  if (page === 'wallets') {
    checkUnknownAndSecrets(new Set(['v', 'q', 'batch', 'type', 'chain', 'filter', 'sort', 'page', 'bal']))
    const st: WalletsUrlState = { ...DEFAULT_WALLETS_URL_STATE }
    for (const [k, maxLen] of [['q', 80], ['batch', 64], ['chain', 32]] as const) { const raw = params.get(k); if (raw !== null) { st[k] = raw.slice(0, maxLen); applied.push(`${k}=${st[k]}`) } }
    const rawType = params.get('type')
    if (rawType !== null) { if (rawType === 'all' || rawType === 'seed' || rawType === 'key' || rawType === 'watch') { st.type = rawType; applied.push(`type=${rawType}`) } else ignored.push('type') }
    const rawFilter = params.get('filter')
    if (rawFilter !== null) { if (rawFilter === 'all' || rawFilter === 'funded' || rawFilter === 'empty' || rawFilter === 'unchecked' || rawFilter === 'tracked') { st.filter = rawFilter; applied.push(`filter=${rawFilter}`) } else ignored.push('filter') }
    const rawSort = params.get('sort')
    if (rawSort !== null) { if (rawSort === 'newest' || rawSort === 'oldest' || rawSort === 'label' || rawSort === 'balance') { st.sort = rawSort; applied.push(`sort=${rawSort}`) } else ignored.push('sort') }
    const rawPage = params.get('page')
    if (rawPage !== null) { const c = clampInt(rawPage, 1, 10_000, 1); if (c.valid) { st.page = c.val; applied.push(`page=${c.val}`); if (c.clamped) ignored.push(`page clamped to ${c.val}`) } else ignored.push('page') }
    const rawBal = parseBool(params.get('bal'))
    if (rawBal !== null) { st.bal = rawBal; applied.push(`bal=${rawBal}`) }
    return finish(st)
  }

  if (page === 'activity') {
    checkUnknownAndSecrets(new Set(['v', 'chain', 'tab', 'blocks', 'dir', 'mine', 'min', 'hideContract', 'contains', 'addr', 'autostart', 'delay']))
    const st: ActivityUrlState = { ...DEFAULT_ACTIVITY_URL_STATE }
    const rawChain = params.get('chain')
    if (rawChain !== null) { st.chain = rawChain.slice(0, 32); applied.push(`chain=${st.chain}`) }
    const rawTab = params.get('tab')
    if (rawTab !== null) { if (rawTab === 'feed' || rawTab === 'history' || rawTab === 'lookup') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push('tab') }
    const rawBlocks = params.get('blocks')
    if (rawBlocks !== null) { const c = clampInt(rawBlocks, 1, 25, st.blocks); if (c.valid) { st.blocks = c.val; applied.push(`blocks=${c.val}`); if (c.clamped) ignored.push(`blocks clamped to ${c.val}`) } else ignored.push('blocks') }
    const rawDir = params.get('dir')
    if (rawDir !== null) { if (rawDir === 'ALL' || rawDir === 'IN' || rawDir === 'OUT' || rawDir === 'SELF') { st.dir = rawDir; applied.push(`dir=${rawDir}`) } else ignored.push('dir') }
    for (const bk of ['mine', 'hideContract'] as const) { const b = parseBool(params.get(bk)); if (b !== null) { st[bk] = b; applied.push(`${bk}=${b}`) } }
    const rawMin = params.get('min')
    if (rawMin !== null) { const n = Number(rawMin); if (Number.isFinite(n)) { st.min = Math.max(0, Math.min(1_000_000_000, n)); applied.push(`min=${st.min}`) } else ignored.push('min') }
    for (const [k, maxLen] of [['contains', 64], ['addr', 128]] as const) { const raw = params.get(k); if (raw !== null) { st[k] = raw.slice(0, maxLen); applied.push(`${k}=${st[k]}`) } }
    const bAuto = parseBool(params.get('autostart'))
    if (bAuto !== null) { st.autostart = bAuto; if (bAuto && !allowAuto) ignored.push('autostart (requires allowLinkAutostart)'); else applied.push(`autostart=${bAuto}`) }
    const rawDelay = params.get('delay')
    if (rawDelay !== null) { const c = clampInt(rawDelay, 1, 3600, st.delay); if (c.valid) { st.delay = c.val; applied.push(`delay=${c.val}`) } else ignored.push('delay') }
    return finish(st)
  }

  checkUnknownAndSecrets(new Set(['v', 'tab']))
  const st: SettingsUrlState = { ...DEFAULT_SETTINGS_URL_STATE }
  const rawTab = params.get('tab')
  if (rawTab !== null) { if (rawTab === 'chains' || rawTab === 'display' || rawTab === 'data' || rawTab === 'security') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push('tab') }
  return finish(st)
}

export function serializeUrlStateForPage<K extends UrlPageId>(page: K, state: Partial<PageStateMap[K]>): string {
  const params = new URLSearchParams()
  if (page === 'vanity') {
    const s: VanityUrlState = { ...DEFAULT_VANITY_URL_STATE, ...state }
    const defP = serializeVanityPatterns(DEFAULT_VANITY_URL_STATE.patterns), curP = serializeVanityPatterns(s.patterns)
    if (curP && curP !== defP) params.set('p', curP)
    if (s.workers !== DEFAULT_VANITY_URL_STATE.workers) params.set('w', String(s.workers))
    if (s.stop !== DEFAULT_VANITY_URL_STATE.stop) params.set('stop', s.stop)
    if (s.n !== DEFAULT_VANITY_URL_STATE.n) params.set('n', String(s.n))
    if (s.secs !== DEFAULT_VANITY_URL_STATE.secs) params.set('secs', String(s.secs))
    if (s.t !== DEFAULT_VANITY_URL_STATE.t) params.set('t', String(s.t))
    if (s.max !== DEFAULT_VANITY_URL_STATE.max) params.set('max', String(s.max))
    if (s.preset) params.set('preset', s.preset)
    if (s.save) params.set('save', '1')
    if (s.autostart) params.set('autostart', '1')
    if (s.delay !== DEFAULT_VANITY_URL_STATE.delay) params.set('delay', String(s.delay))
  } else {
    const defaults: Record<string, unknown> = page === 'wordlist' ? DEFAULT_WORDLIST_URL_STATE : page === 'recover' ? DEFAULT_RECOVER_URL_STATE : page === 'wallets' ? DEFAULT_WALLETS_URL_STATE : page === 'activity' ? DEFAULT_ACTIVITY_URL_STATE : DEFAULT_SETTINGS_URL_STATE
    const merged: Record<string, unknown> = { ...defaults, ...state }
    for (const [k, v] of Object.entries(merged)) {
      if (k === 'v' || v === undefined || v === defaults[k]) continue
      params.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v))
    }
  }
  if (Array.from(params.keys()).length === 0) return ''
  const out = new URLSearchParams({ v: String(URL_STATE_VERSION) })
  params.forEach((val, key) => out.set(key, val))
  return out.toString()
}
