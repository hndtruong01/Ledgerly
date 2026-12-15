// lib/url-state/parser.ts — Parse, clamp, omit-defaults serialize, legacy alias resolution, and secret denylist validation
import { DEFAULT_ACTIVITY_URL_STATE, DEFAULT_HOME_URL_STATE, DEFAULT_RECOVER_URL_STATE, DEFAULT_SETTINGS_URL_STATE, DEFAULT_VANITY_URL_STATE, DEFAULT_WALLETS_URL_STATE, DEFAULT_WORDLIST_URL_STATE, PAGE_URL_SCHEMAS, SECRET_KEY_DENYLIST, URL_STATE_VERSION, WALLETS_SORT_VALUES, type ActivityUrlState, type HomeUrlState, type RecoverUrlState, type SettingsUrlState, type UrlPageId, type VanityUrlState, type WalletsUrlState, type WordlistUrlState } from '@/lib/url-state/schemas'
import { MAX_VANITY_PATTERNS } from '@/lib/vanity-rules'

export type PageStateMap = { home: HomeUrlState; vanity: VanityUrlState; wordlist: WordlistUrlState; recover: RecoverUrlState; wallets: WalletsUrlState; activity: ActivityUrlState; settings: SettingsUrlState }
export interface ParsedUrlStateResult<K extends UrlPageId> { state: PageStateMap[K]; loadedFromLink: boolean; appliedParts: string[]; ignoredParts: string[] }

const clampInt = (raw: string | null, min: number, max: number, fallback: number): { val: number; clamped: boolean; valid: boolean } => {
  if (raw === null || raw.trim() === '') return { val: fallback, clamped: false, valid: false }
  const n = Number(raw); if (!Number.isFinite(n)) return { val: fallback, clamped: false, valid: false }
  const rounded = Math.round(n), clampedVal = Math.max(min, Math.min(max, rounded))
  return { val: clampedVal, clamped: clampedVal !== rounded, valid: true }
}

const parseBool = (raw: string | null): boolean | null => (raw === '1' || raw === 'true' ? true : raw === '0' || raw === 'false' ? false : null)

export const validateSchemasAgainstSecretDenylist = (): { ok: boolean; violations: string[] } => {
  const violations: string[] = [], strictForbidden = new Set(['seed', 'seeds', 'key', 'keys', 'phrase', 'passphrase', 'passphrases', 'pass', 'mnemonic', 'secret', 'privatekey', 'poolwords', 'knownwords', 'hints', 'showseeds', 'show-seeds', 'results', 'snapshot'])
  for (const [page, schema] of Object.entries(PAGE_URL_SCHEMAS)) {
    for (const [fieldKey, fieldSchema] of Object.entries(schema.shape)) {
      const lower = fieldKey.toLowerCase()
      if (strictForbidden.has(lower)) violations.push(`${page}.${fieldKey} is in SECRET_KEY_DENYLIST`)
      if (lower === 'words' && fieldSchema.safeParse('abandon ability').success) violations.push(`${page}.${fieldKey} accepts string seed words`)
    }
  }
  return { ok: violations.length === 0, violations }
}

const VALID_URL_MODES = ['prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere', 'mirror', 'same-ends', 'char-count', 'palindrome-anywhere', 'multi-substring-and', 'fixed-positions'] as const
const isVanityPatternMode = (v: string): v is VanityUrlState['patterns'][number]['mode'] => VALID_URL_MODES.some((m) => m === v)
const isWalletsSortValue = (v: string): v is WalletsUrlState['sort'] => WALLETS_SORT_VALUES.some((s) => s === v)

export const parseVanityPatterns = (raw: string): VanityUrlState['patterns'] => {
  const chunks = raw.split(/[|,]/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_VANITY_PATTERNS), out: VanityUrlState['patterns'] = []
  for (let i = 0; i < chunks.length; i += 1) {
    const parts = chunks[i].split(':'); if (parts.length < 2) continue
    const rawMode = parts[0].trim().toLowerCase(); if (!isVanityPatternMode(rawMode)) continue
    const mode = rawMode
    let body = parts[1].trim(), cs = false, freeChars = false, length: number | undefined, label: string | undefined, palindromeLengthMode: 'exact' | 'min' | undefined
    if (body.endsWith('!')) { cs = true; body = body.slice(0, -1).trim() }
    for (let j = 2; j < parts.length; j += 1) {
      const flag = parts[j].trim()
      if (flag === 'cs' || flag === 'cs!') cs = true
      else if (flag === 'free') freeChars = true
      else if (flag === 'min' || flag === 'exact') palindromeLengthMode = flag
      else if (flag.startsWith('len=')) { const n = Number(flag.slice(4)); if (Number.isFinite(n)) length = Math.max(1, Math.min(39, Math.floor(n))) }
      else if (flag.startsWith('lbl=')) { const rawLbl = flag.slice(4); try { label = decodeURIComponent(rawLbl).trim().slice(0, 30) } catch { label = rawLbl.trim().slice(0, 30) } }
    }
    const cleanHex = (h: string): string => (cs ? h.replace(/^0x/i, '') : h.replace(/^0x/i, '').toLowerCase()), extra = { ...(cs ? { caseSensitive: true } : {}), ...(label ? { label } : {}) }
    if (mode === 'palindrome-anywhere') {
      const parsedLen = length ?? (Number(body) || 7), oddLen = parsedLen % 2 === 0 ? Math.min(39, parsedLen + 1) : Math.max(3, Math.min(39, parsedLen))
      out.push({ id: `pat-${out.length}`, mode: 'palindrome-anywhere', prefix: String(oddLen), suffix: '', length: oddLen, freeChars: true, ...(palindromeLengthMode ? { palindromeLengthMode } : {}), ...extra })
    } else if (mode === 'char-count') out.push({ id: `pat-${out.length}`, mode: 'char-count', prefix: body.replace(/~/g, ':').slice(0, 64), suffix: '', ...extra })
    else if (mode === 'multi-substring-and') { const subs = body.split('+').map(cleanHex).filter((s) => /^[0-9a-fA-F]{1,12}$/.test(s)); if (subs.length >= 2) out.push({ id: `pat-${out.length}`, mode: 'multi-substring-and', prefix: subs.join('+').slice(0, 64), suffix: '', ...extra }) }
    else if (mode === 'fixed-positions') { const fpSpec = body.replace(/~/g, ':').replace(/\+/g, ',').slice(0, 64); if (fpSpec) out.push({ id: `pat-${out.length}`, mode: 'fixed-positions', prefix: fpSpec, suffix: '', ...extra }) }
    else if (mode === 'both') {
      const bParts = body.includes('..') ? body.split('..') : body.split('~')
      if (bParts.length === 2 && /^[0-9a-fA-F]{1,12}$/.test(cleanHex(bParts[0])) && /^[0-9a-fA-F]{1,12}$/.test(cleanHex(bParts[1]))) out.push({ id: `pat-${out.length}`, mode: 'both', prefix: cleanHex(bParts[0]), suffix: cleanHex(bParts[1]), ...extra })
    } else if (mode === 'suffix') {
      if (/^[0-9a-fA-F]{1,12}$/.test(cleanHex(body))) out.push({ id: `pat-${out.length}`, mode: 'suffix', prefix: '', suffix: cleanHex(body), ...extra })
    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere' || mode === 'mirror' || mode === 'same-ends') {
      const isFree = freeChars || body === '*' || body === '', pre = isFree ? '' : cleanHex(body)
      if (isFree || /^[0-9a-fA-F]{1,12}$/.test(pre)) out.push({ id: `pat-${out.length}`, mode, prefix: pre, suffix: '', ...(length !== undefined ? { length: Math.min(8, length) } : {}), ...(isFree ? { freeChars: true } : {}), ...extra })
    } else if (/^[0-9a-fA-F]{1,12}$/.test(cleanHex(body))) out.push({ id: `pat-${out.length}`, mode, prefix: cleanHex(body), suffix: '', ...extra })
  }
  return out
}

export const serializeVanityPatterns = (patterns: VanityUrlState['patterns']): string =>
  patterns.slice(0, MAX_VANITY_PATTERNS).map((p) => {
    const mode = p.mode || 'prefix', cs = p.caseSensitive ? ':cs' : '', pre = (p.prefix || '').replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12), suf = (p.suffix || '').replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').slice(0, 12)
    const lbl = p.label?.trim() ? `:lbl=${encodeURIComponent(p.label.trim().slice(0, 30)).replace(/!/g, '%21').replace(/~/g, '%7E')}` : ''
    if (mode === 'palindrome-anywhere') return `palindrome-anywhere:${p.length ?? 7}${p.palindromeLengthMode === 'min' ? ':min' : ''}${cs}${lbl}`
    if (mode === 'char-count') return p.prefix ? `char-count:${p.prefix.replace(/:/g, '~').slice(0, 64)}${cs}${lbl}` : ''
    if (mode === 'multi-substring-and') return p.prefix ? `multi-substring-and:${p.prefix.replace(/[^0-9a-fA-F+]/g, '').slice(0, 64)}${cs}${lbl}` : ''
    if (mode === 'fixed-positions') return p.prefix ? `fixed-positions:${p.prefix.replace(/:/g, '~').replace(/,/g, '+').slice(0, 64)}${cs}${lbl}` : ''
    if (mode === 'both') return pre && suf ? `both:${pre}..${suf}${cs}${lbl}` : ''
    if (mode === 'suffix') return (suf || pre) ? `suffix:${suf || pre}${cs}${lbl}` : ''
    if (mode === 'repeat-start' || mode === 'repeat-anywhere' || mode === 'mirror' || mode === 'same-ends') return `${mode}:${p.freeChars || !pre ? '*' : pre}${p.length !== undefined ? `:len=${Math.max(1, Math.min(8, Math.floor(p.length)))}` : ''}${p.freeChars || !pre ? ':free' : ''}${cs}${lbl}`
    return (pre || suf) ? `${mode}:${pre || suf}${cs}${lbl}` : ''
  }).filter(Boolean).join('|')

export function parseUrlStateForPage<K extends UrlPageId>(page: K, searchInput: string | URLSearchParams, options?: { allowLinkAutostart?: boolean; defaultDelaySeconds?: number }): ParsedUrlStateResult<K>
export function parseUrlStateForPage(page: UrlPageId, searchInput: string | URLSearchParams, options?: { allowLinkAutostart?: boolean; defaultDelaySeconds?: number }): ParsedUrlStateResult<UrlPageId> {
  const params = typeof searchInput === 'string' ? new URLSearchParams(searchInput.startsWith('?') ? searchInput.slice(1) : searchInput) : searchInput
  const allowAuto = options?.allowLinkAutostart ?? false, applied: string[] = [], ignored: string[] = [], hasAnyParam = Array.from(params.keys()).length > 0
  const fallbackDelay = typeof options?.defaultDelaySeconds === 'number' && Number.isFinite(options.defaultDelaySeconds) ? Math.max(1, Math.min(3600, Math.round(options.defaultDelaySeconds))) : DEFAULT_VANITY_URL_STATE.delay
  const checkUnknownAndSecrets = (allowedKeys: Set<string>): void => {
    for (const key of params.keys()) {
      const lower = key.toLowerCase()
      if (SECRET_KEY_DENYLIST.includes(lower) && !(page === 'wordlist' && key === 'words')) ignored.push(`${key} (blocked secret key)`)
      else if (!allowedKeys.has(key)) ignored.push(`${key}=${params.get(key) ?? ''}`)
    }
  }
  const finish = (state: PageStateMap[UrlPageId]): ParsedUrlStateResult<UrlPageId> => ({ state, loadedFromLink: hasAnyParam && (applied.length > 0 || ignored.length > 0), appliedParts: applied, ignoredParts: ignored })

  if (page === 'home') {
    checkUnknownAndSecrets(new Set(['v', 'tab', 'addr', 'label', 'chain', 'sort']))
    const st: HomeUrlState = { ...DEFAULT_HOME_URL_STATE }, rawTab = params.get('tab')?.trim().toLowerCase() ?? null
    if (rawTab !== null) { if (rawTab === 'overview' || rawTab === 'portfolio' || rawTab === 'alerts' || rawTab === 'address_book') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push(`tab=${rawTab}`) }
    for (const [k, maxLen] of [['addr', 128], ['label', 64], ['chain', 32], ['sort', 40]] as const) { const raw = params.get(k); if (raw !== null) { st[k] = raw.trim().slice(0, maxLen); applied.push(`${k}=${st[k]}`) } }
    return finish(st)
  }

  if (page === 'vanity') {
    checkUnknownAndSecrets(new Set(['v', 'plan', 'p', 'patterns', 'w', 'workers', 'stop', 'n', 'secs', 't', 'max', 'preset', 'save', 'autostart', 'delay', 'gen', 'scan', 'wc', 'sort', 'histSort', 'chainMode', 'b58Chain', 'b58Mode', 'b58Pat', 'b58Cs', 'b58Secret']))
    const st: VanityUrlState = { ...DEFAULT_VANITY_URL_STATE, delay: fallbackDelay, patterns: [...DEFAULT_VANITY_URL_STATE.patterns] }, rawPlan = params.get('plan')?.trim() ?? '', rawP = params.get('patterns') ?? params.get('p'), rawW = params.get('workers') ?? params.get('w'), rawStop = params.get('stop'), rawPreset = params.get('preset'), rawSort = params.get('sort'), rawHistSort = params.get('histSort'), rawGen = params.get('gen')?.trim() ?? null, rawScan = params.get('scan')?.trim() ?? null, rawWc = params.get('wc')?.trim() ?? null
    if (rawPlan) { st.plan = rawPlan.slice(0, 64) }
    if (rawP !== null) { const parsedP = parseVanityPatterns(rawP); if (parsedP.length > 0) { st.patterns = parsedP; applied.push(`patterns=${parsedP.length}`) } else ignored.push(`patterns=${rawP}`) }
    if (rawW !== null) { const c = clampInt(rawW, 1, 16, st.workers); if (c.valid) { st.workers = c.val; applied.push(`workers=${c.val}`); if (c.clamped) ignored.push(`workers=${rawW} (clamped to ${c.val})`) } else ignored.push(`workers=${rawW}`) }
    if (rawStop !== null) { if (rawStop === 'matches' || rawStop === 'duration' || rawStop === 'manual') { st.stop = rawStop; applied.push(`stop=${rawStop}`) } else if (rawStop === 'until') { st.stop = 'manual'; applied.push('stop=manual') } else ignored.push(`stop=${rawStop}`) }
    for (const [k, min, max] of [['n', 1, 50], ['secs', 1, 86400], ['t', 1, 1440], ['max', 0, 1_000_000_000], ['delay', 1, 3600]] as const) {
      const raw = params.get(k); if (raw !== null) { const c = clampInt(raw, min, max, st[k]); if (c.valid) { st[k] = c.val; applied.push(`${k}=${c.val}`); if (c.clamped) ignored.push(`${k}=${raw} (clamped to ${c.val})`) } else ignored.push(`${k}=${raw}`) }
    }
    if (rawPreset !== null) { st.preset = rawPreset.slice(0, 64); applied.push(`preset=${st.preset}`) }
    if (rawGen !== null) { if (rawGen === 'raw-key' || rawGen === 'seed-12') { st.gen = rawGen; applied.push(`gen=${rawGen}`) } else ignored.push(`gen=${rawGen}`) }
    if (rawScan !== null) { if (rawScan === 'main' || rawScan === 'fast' || rawScan === 'wide') { st.scan = rawScan; applied.push(`scan=${rawScan}`) } else ignored.push(`scan=${rawScan}`) }
    if (rawWc !== null) { if (rawWc === '12' || rawWc === '24') { st.wc = rawWc === '24' ? 24 : 12; applied.push(`wc=${st.wc}`) } else ignored.push(`wc=${rawWc}`) }
    if (rawSort !== null) { st.sort = rawSort.trim().slice(0, 40); applied.push(`sort=${st.sort}`) }
    if (rawHistSort !== null) { st.histSort = rawHistSort.trim().slice(0, 40); applied.push(`histSort=${st.histSort}`) }
    for (const bk of ['save', 'autostart'] as const) { const b = parseBool(params.get(bk)); if (b !== null) { if (b && !allowAuto) ignored.push(`${bk}=${params.get(bk)} (requires allowLinkAutostart)`); else { st[bk] = b; applied.push(`${bk}=${b}`) } } }
    return finish(st)
  }

  if (page === 'wordlist') {
    checkUnknownAndSecrets(new Set(['v', 'tab', 'type', 'words', 'mode', 'qty', 'secs', 'prefix', 'throttle', 'source', 'effects', 'history', 'autosave', 'save', 'autostart', 'delay', 'sort']))
    const st: WordlistUrlState = { ...DEFAULT_WORDLIST_URL_STATE, delay: fallbackDelay }, rawTab = params.get('tab')?.trim().toLowerCase() ?? null, rawType = params.get('type')?.trim().toLowerCase() ?? null, rawWords = params.get('words')?.trim() ?? null, rawMode = params.get('mode')?.trim().toLowerCase() ?? null
    if (rawTab !== null) { if (rawTab === 'generate' || rawTab === 'inspect' || rawTab === 'directory') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push(`tab=${rawTab}`) }
    if (rawType !== null) { if (rawType === 'seed' || rawType === 'key') { st.type = rawType; applied.push(`type=${rawType}`) } else if (rawType === 'private-key') { st.type = 'key'; applied.push('type=key') } else ignored.push(`type=${rawType}`) }
    if (rawWords !== null) { if (rawWords === '12') { st.words = 12; applied.push('words=12') } else if (rawWords === '24') { st.words = 24; applied.push('words=24') } else ignored.push(`words=${rawWords} (must be 12 or 24, never seed words)`) }
    if (rawMode !== null) {
      if (rawMode === 'qty' || rawMode === 'secs' || rawMode === 'until') { st.mode = rawMode; applied.push(`mode=${rawMode}`) }
      else if (rawMode === 'quantity') { st.mode = 'qty'; applied.push('mode=qty') }
      else if (rawMode === 'duration') { st.mode = 'secs'; applied.push('mode=secs') }
      else if (rawMode === 'until-stopped') { st.mode = 'until'; applied.push('mode=until') } else ignored.push(`mode=${rawMode}`)
    }
    for (const [k, min, max] of [['qty', 1, 1000], ['secs', 1, 60], ['delay', 1, 3600]] as const) {
      const raw = params.get(k); if (raw !== null) { const c = clampInt(raw, min, max, st[k]); if (c.valid) { st[k] = c.val; applied.push(`${k}=${c.val}`); if (c.clamped) ignored.push(`${k} clamped to ${c.val}`) } else ignored.push(`${k}=${raw}`) }
    }
    const rawPrefix = params.get('prefix'), rawThrottle = params.get('throttle')?.trim().toLowerCase() ?? null, rawSource = params.get('source')?.trim().toLowerCase() ?? null, rawAutosave = params.get('autosave') ?? params.get('save'), rawAutostart = params.get('autostart'), rawSort = params.get('sort')
    if (rawPrefix !== null) { const sanitized = rawPrefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30); if (sanitized.length > 0) { st.prefix = sanitized; applied.push(`prefix=${st.prefix}`) } else ignored.push(`prefix=${rawPrefix}`) }
    if (rawThrottle !== null) { if (rawThrottle === 'low' || rawThrottle === 'medium' || rawThrottle === 'high') { st.throttle = rawThrottle; applied.push(`throttle=${rawThrottle}`) } else ignored.push(`throttle=${rawThrottle}`) }
    if (rawSource !== null) { if (rawSource === 'full' || rawSource === 'pool') { st.source = rawSource; applied.push(`source=${rawSource}`) } else ignored.push(`source=${rawSource}`) }
    if (rawSort !== null) { st.sort = rawSort.trim().slice(0, 40); applied.push(`sort=${st.sort}`) }
    for (const bk of ['effects', 'history'] as const) { const b = parseBool(params.get(bk)); if (b !== null) { st[bk] = b; applied.push(`${bk}=${b}`) } else if (params.get(bk) !== null) ignored.push(`${bk}=${params.get(bk)}`) }
    if (rawAutosave !== null) { const b = parseBool(rawAutosave); if (b === false) { st.autosave = false; applied.push('autosave=false') } else ignored.push(`autosave=${rawAutosave} (cannot be enabled via URL)`) }
    if (rawAutostart !== null) { const b = parseBool(rawAutostart); if (b !== null) { if (b && !allowAuto) ignored.push('autostart (requires allowLinkAutostart)'); else { st.autostart = b; applied.push(`autostart=${b}`) } } else ignored.push(`autostart=${rawAutostart}`) }
    return finish(st)
  }

  if (page === 'recover') {
    checkUnknownAndSecrets(new Set(['v', 'target', 'mode', 'missing', 'preset', 'from', 'to']))
    const st: RecoverUrlState = { ...DEFAULT_RECOVER_URL_STATE }, rawTarget = params.get('target'), rawMode = params.get('mode'), rawMissing = params.get('missing'), rawPreset = params.get('preset')
    if (rawTarget !== null) { st.target = rawTarget.trim().slice(0, 128); applied.push(`target=${st.target.slice(0, 12)}`) }
    if (rawMode !== null) { if (rawMode === 'missing-words' || rawMode === 'passphrase' || rawMode === 'derivation-scan') { st.mode = rawMode; applied.push(`mode=${rawMode}`) } else ignored.push(`mode=${rawMode}`) }
    if (rawMissing !== null) { const c = clampInt(rawMissing, 1, 2, st.missing); if (c.valid) { st.missing = c.val; applied.push(`missing=${c.val}`); if (c.clamped) ignored.push(`missing clamped to ${c.val}`) } else ignored.push(`missing=${rawMissing}`) }
    if (rawPreset !== null) { if (rawPreset === 'ethereum' || rawPreset === 'ledger-live' || rawPreset === 'legacy-mew' || rawPreset === 'bitcoin-bip84' || rawPreset === 'solana') { st.preset = rawPreset; applied.push(`preset=${rawPreset}`) } else ignored.push(`preset=${rawPreset}`) }
    for (const [k, min, max] of [['from', 0, 999], ['to', 1, 1000]] as const) { const raw = params.get(k); if (raw !== null) { const c = clampInt(raw, min, max, st[k]); if (c.valid) { st[k] = c.val; applied.push(`${k}=${c.val}`); if (c.clamped) ignored.push(`${k} clamped to ${c.val}`) } else ignored.push(`${k}=${raw}`) } }
    if (st.to <= st.from) st.to = Math.min(1000, st.from + 1)
    return finish(st)
  }

  if (page === 'wallets') {
    checkUnknownAndSecrets(new Set(['v', 'tab', 'q', 'batch', 'group', 'runId', 'compare', 'tag', 'type', 'chain', 'filter', 'sort', 'batchSort', 'page', 'bal']))
    const st: WalletsUrlState = { ...DEFAULT_WALLETS_URL_STATE }, rawTab = params.get('tab')?.trim().toLowerCase() ?? null, rawType = params.get('type'), rawFilter = params.get('filter'), rawSort = params.get('sort'), rawBatchSort = params.get('batchSort'), rawPage = params.get('page'), rawBal = parseBool(params.get('bal')), rawGroup = params.get('group')
    if (rawTab !== null) { if (rawTab === 'my-wallets' || rawTab === 'create-import' || rawTab === 'batches' || rawTab === 'compatibility' || rawTab === 'analytics') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push(`tab=${rawTab}`) }
    for (const [k, maxLen] of [['q', 80], ['batch', 64], ['runId', 80], ['compare', 240], ['tag', 40], ['chain', 32]] as const) { const raw = params.get(k); if (raw !== null) { st[k] = raw.slice(0, maxLen); applied.push(`${k}=${st[k]}`) } }
    if (rawGroup !== null && params.get('batch') === null) { st.batch = rawGroup.slice(0, 64); applied.push(`batch=${st.batch}`) }
    if (rawType !== null) { if (rawType === 'all' || rawType === 'seed' || rawType === 'key' || rawType === 'watch' || rawType === 'eoa' || rawType === 'contract' || rawType === 'btc-address' || rawType === 'unknown' || rawType === 'not-checked') { st.type = rawType; applied.push(`type=${rawType}`) } else ignored.push(`type=${rawType}`) }
    if (rawFilter !== null) { if (rawFilter === 'all' || rawFilter === 'funded' || rawFilter === 'empty' || rawFilter === 'zero' || rawFilter === 'fresh' || rawFilter === 'active' || rawFilter === 'unchecked' || rawFilter === 'not-checked' || rawFilter === 'errors' || rawFilter === 'tracked') { st.filter = rawFilter; applied.push(`filter=${rawFilter}`) } else ignored.push(`filter=${rawFilter}`) }
    if (rawSort !== null) { if (isWalletsSortValue(rawSort)) { st.sort = rawSort; applied.push(`sort=${rawSort}`) } else ignored.push(`sort=${rawSort}`) }
    if (rawBatchSort !== null) { st.batchSort = rawBatchSort.trim().slice(0, 40); applied.push(`batchSort=${st.batchSort}`) }
    if (rawPage !== null) { const c = clampInt(rawPage, 1, 10_000, 1); if (c.valid) { st.page = c.val; applied.push(`page=${c.val}`); if (c.clamped) ignored.push(`page clamped to ${c.val}`) } else ignored.push(`page=${rawPage}`) }
    if (rawBal !== null) { st.bal = rawBal; applied.push(`bal=${rawBal}`) }
    return finish(st)
  }

  if (page === 'activity') {
    checkUnknownAndSecrets(new Set(['v', 'chain', 'tab', 'blocks', 'dir', 'mine', 'min', 'hideContract', 'contains', 'addr', 'autostart', 'delay', 'sort']))
    const st: ActivityUrlState = { ...DEFAULT_ACTIVITY_URL_STATE, delay: fallbackDelay }, rawChain = params.get('chain'), rawTab = params.get('tab'), rawBlocks = params.get('blocks'), rawDir = params.get('dir'), rawMin = params.get('min'), bAuto = parseBool(params.get('autostart')), rawDelay = params.get('delay'), rawSort = params.get('sort')
    if (rawChain !== null) { st.chain = rawChain.slice(0, 32); applied.push(`chain=${st.chain}`) }
    if (rawTab !== null) { if (rawTab === 'feed' || rawTab === 'history' || rawTab === 'lookup') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push(`tab=${rawTab}`) }
    if (rawBlocks !== null) { const c = clampInt(rawBlocks, 1, 25, st.blocks); if (c.valid) { st.blocks = c.val; applied.push(`blocks=${c.val}`); if (c.clamped) ignored.push(`blocks clamped to ${c.val}`) } else ignored.push(`blocks=${rawBlocks}`) }
    if (rawDir !== null) { if (rawDir === 'ALL' || rawDir === 'IN' || rawDir === 'OUT' || rawDir === 'SELF') { st.dir = rawDir; applied.push(`dir=${rawDir}`) } else ignored.push(`dir=${rawDir}`) }
    for (const bk of ['mine', 'hideContract'] as const) { const b = parseBool(params.get(bk)); if (b !== null) { st[bk] = b; applied.push(`${bk}=${b}`) } }
    if (rawMin !== null) { const n = Number(rawMin); if (Number.isFinite(n)) { st.min = Math.max(0, Math.min(1_000_000_000, n)); applied.push(`min=${st.min}`) } else ignored.push(`min=${rawMin}`) }
    for (const [k, maxLen] of [['contains', 64], ['addr', 128], ['sort', 40]] as const) { const raw = params.get(k); if (raw !== null) { st[k] = raw.slice(0, maxLen); applied.push(`${k}=${st[k]}`) } }
    if (bAuto !== null) { if (bAuto && !allowAuto) ignored.push('autostart (requires allowLinkAutostart)'); else { st.autostart = bAuto; applied.push(`autostart=${bAuto}`) } }
    if (rawDelay !== null) { const c = clampInt(rawDelay, 1, 3600, st.delay); if (c.valid) { st.delay = c.val; applied.push(`delay=${c.val}`) } else ignored.push(`delay=${rawDelay}`) }
    if (rawSort !== null) { st.sort = rawSort.trim().slice(0, 40) }
    return finish(st)
  }

  checkUnknownAndSecrets(new Set(['v', 'tab']))
  const st: SettingsUrlState = { ...DEFAULT_SETTINGS_URL_STATE }, rawTab = params.get('tab')
  if (rawTab !== null) { if (rawTab === 'chains' || rawTab === 'display' || rawTab === 'data' || rawTab === 'security') { st.tab = rawTab; applied.push(`tab=${rawTab}`) } else ignored.push(`tab=${rawTab}`) }
  return finish(st)
}

export function serializeUrlStateForPage<K extends UrlPageId>(page: K, state: Partial<PageStateMap[K]>): string {
  const params = new URLSearchParams()
  if (page === 'vanity') {
    const s: VanityUrlState = { ...DEFAULT_VANITY_URL_STATE, ...state }, curP = serializeVanityPatterns(s.patterns)
    if (curP) params.set('p', curP)
    if (s.workers !== DEFAULT_VANITY_URL_STATE.workers) params.set('w', String(s.workers))
    if (s.stop !== DEFAULT_VANITY_URL_STATE.stop) params.set('stop', s.stop)
    for (const k of ['n', 'secs', 't', 'max', 'delay'] as const) if (s[k] !== DEFAULT_VANITY_URL_STATE[k]) params.set(k, String(s[k]))
    if (s.preset) params.set('preset', s.preset)
    if (s.save) params.set('save', '1'); if (s.autostart) params.set('autostart', '1')
    if (s.gen !== DEFAULT_VANITY_URL_STATE.gen) params.set('gen', s.gen); if (s.scan !== DEFAULT_VANITY_URL_STATE.scan) params.set('scan', s.scan)
    if (s.wc !== DEFAULT_VANITY_URL_STATE.wc) params.set('wc', String(s.wc))
    if (s.sort && s.sort !== DEFAULT_VANITY_URL_STATE.sort) params.set('sort', s.sort); if (s.histSort && s.histSort !== DEFAULT_VANITY_URL_STATE.histSort) params.set('histSort', s.histSort)
  } else {
    const defaults: Record<string, unknown> = page === 'home' ? DEFAULT_HOME_URL_STATE : page === 'wordlist' ? DEFAULT_WORDLIST_URL_STATE : page === 'recover' ? DEFAULT_RECOVER_URL_STATE : page === 'wallets' ? DEFAULT_WALLETS_URL_STATE : page === 'activity' ? DEFAULT_ACTIVITY_URL_STATE : DEFAULT_SETTINGS_URL_STATE
    const merged: Record<string, unknown> = { ...defaults, ...state }
    for (const [k, v] of Object.entries(merged)) {
      if (k === 'v' || v === undefined || v === defaults[k] || (page === 'wallets' && k === 'sort' && (v === 'default' || v === 'newest' || v === 'createdAt:desc'))) continue
      params.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v))
    }
  }
  if (Array.from(params.keys()).length === 0) return ''
  const out = new URLSearchParams({ v: String(URL_STATE_VERSION) })
  params.forEach((val, key) => out.set(key, val))
  return out.toString()
}

export interface UseInNavigationTargets { activityLookupHref: string; activityHistoryHref: string; recoverTargetHref: string; addressBookHref: string }

export const buildUseInAddressUrls = (params: { address: string; chain?: string; label?: string }): UseInNavigationTargets => {
  const cleanAddr = params.address.trim(), cleanChain = (params.chain ?? 'ethereum').trim() || 'ethereum', cleanLabel = (params.label ?? '').trim()
  const activityLookupQuery = serializeUrlStateForPage('activity', { tab: 'lookup', addr: cleanAddr, chain: cleanChain })
  const activityHistoryQuery = serializeUrlStateForPage('activity', { tab: 'history', addr: cleanAddr, chain: cleanChain })
  const recoverQuery = serializeUrlStateForPage('recover', { target: cleanAddr })
  const addressBookQuery = serializeUrlStateForPage('home', { tab: 'address_book', addr: cleanAddr, ...(cleanLabel ? { label: cleanLabel } : {}), chain: cleanChain })
  return {
    activityLookupHref: activityLookupQuery ? `/activity?${activityLookupQuery}` : '/activity',
    activityHistoryHref: activityHistoryQuery ? `/activity?${activityHistoryQuery}` : '/activity',
    recoverTargetHref: recoverQuery ? `/recover?${recoverQuery}` : '/recover',
    addressBookHref: addressBookQuery ? `/?${addressBookQuery}` : '/',
  }
}
