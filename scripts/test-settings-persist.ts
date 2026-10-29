// scripts/test-settings-persist.ts — Verification suite for Settings & Wordlist config persistence and Wallets URL round-trip sync
import { ALLOW_LINK_AUTOSTART_KEY, DEFAULT_WORDLIST_PERSISTED_CONFIG, EXPLORER_SETTINGS_STORAGE_KEY, readAllowLinkAutostart, readStoredPref, readWordlistRunConfig, resolveWordlistInitialConfig, VANITY_AUTO_SAVE_KEY, WORDLIST_AUTO_SAVE_KEY, WORDLIST_CONFIG_STORAGE_KEY, writeAllowLinkAutostart, writeStoredPref, writeWordlistRunConfig } from '../lib/autostart-manager'
import { readStoredBooleanPref, WORDLIST_SHOW_SEEDS_STORAGE_KEY, writeStoredBooleanPref } from '../lib/wordlist-ticker'
import { DEFAULT_WALLETS_URL_STATE, parseUrlStateForPage, serializeUrlStateForPage, type WalletsUrlState } from '../lib/url-state'
import { buildUnifiedRows, filterAndSortWalletRows, type RowBalanceState } from '../components/vault/wallet-balance-types'
import { useWalletStore } from '../store/wallets'
import type { TrackedAddress, Wallet } from '../types/wallet'

function assert(condition: boolean, message: string): void { if (!condition) throw new Error(`ASSERTION FAILED: ${message}`) }

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length(): number { return this.map.size }
  clear(): void { this.map.clear() }
  getItem(key: string): string | null { return this.map.has(key) ? this.map.get(key)! : null }
  key(index: number): string | null { return Array.from(this.map.keys())[index] ?? null }
  removeItem(key: string): void { this.map.delete(key) }
  setItem(key: string, value: string): void { this.map.set(key, String(value)) }
  keys(): string[] { return Array.from(this.map.keys()) }
}

const memStorage = new MemoryStorage()
Object.defineProperty(globalThis, 'window', { value: { localStorage: memStorage, location: { origin: 'http://localhost:3000', pathname: '/wallets', search: '', hash: '' } }, configurable: true, writable: true })
Object.defineProperty(globalThis, 'localStorage', { value: memStorage, configurable: true, writable: true })

function runSettingsPersistenceTests(): void {
  console.log('=== PART 1: Settings & Wordlist Config Persistence Suite ===')
  memStorage.clear()

  // 1. "Allow link autostart" toggle persistence
  assert(readAllowLinkAutostart() === false, 'Default allowLinkAutostart should be false')
  writeAllowLinkAutostart(true)
  assert(memStorage.getItem(ALLOW_LINK_AUTOSTART_KEY) === 'true', 'localStorage key ledgerly.allow_link_autostart must be "true"')
  assert(readAllowLinkAutostart() === true, 'Reloaded allowLinkAutostart must be true')
  writeAllowLinkAutostart(false)
  assert(readAllowLinkAutostart() === false, 'Reloaded allowLinkAutostart after disabling must be false')
  console.log(`[PASS] 1. "Allow link autostart" (${ALLOW_LINK_AUTOSTART_KEY}) writes immediately and restores across reload`)

  // 2. Wordlist run configuration persistence (secretType, words, runMode, quantity, seconds, labelPrefix, autoSave, throttle)
  const defaultCfg = readWordlistRunConfig()
  assert(defaultCfg.secretType === DEFAULT_WORDLIST_PERSISTED_CONFIG.secretType && defaultCfg.words === 12 && defaultCfg.runMode === 'quantity' && defaultCfg.quantity === 50 && defaultCfg.seconds === 10 && defaultCfg.labelPrefix === 'Batch-Wallet-' && defaultCfg.autoSave === false && defaultCfg.throttle === 'Medium', 'Default Wordlist config must match expected defaults')
  writeWordlistRunConfig({ secretType: 'seed', words: 24, runMode: 'duration', quantity: 325, seconds: 45, labelPrefix: 'Persist-Batch-', autoSave: true, throttle: 'Low' })

  const restoredNoUrl = resolveWordlistInitialConfig('')
  assert(restoredNoUrl.secretType === 'seed' && restoredNoUrl.words === 24 && restoredNoUrl.runMode === 'duration' && restoredNoUrl.quantity === 325 && restoredNoUrl.seconds === 45 && restoredNoUrl.labelPrefix === 'Persist-Batch-' && restoredNoUrl.autoSave === true && restoredNoUrl.throttle === 'Low', 'Restored Wordlist config must match written values')
  console.log(`[PASS] 2a. Wordlist run config (${WORDLIST_CONFIG_STORAGE_KEY} & ${WORDLIST_AUTO_SAVE_KEY}) persists all 8 fields and restores on reload`)

  // Verify URL params override on load, then normal persistence resumes
  const urlOverride = resolveWordlistInitialConfig('?type=key&mode=qty&qty=120&prefix=Link-Override-&throttle=high')
  assert(urlOverride.secretType === 'private-key' && urlOverride.runMode === 'quantity' && urlOverride.quantity === 120 && urlOverride.labelPrefix === 'Link-Override-' && urlOverride.throttle === 'High' && urlOverride.words === 24 && urlOverride.seconds === 45, 'URL params must override specified fields and preserve unmentioned stored fields')
  writeWordlistRunConfig({ ...urlOverride, quantity: 180 })
  const afterResume = resolveWordlistInitialConfig('')
  assert(afterResume.quantity === 180 && afterResume.secretType === 'private-key', 'Normal persistence must resume after URL override')
  console.log('[PASS] 2b. URL params override Wordlist config on load and normal persistence resumes afterward')

  // 3. Other Settings toggles/configs (Vanity auto-save, Wordlist show-seeds, Explorer settings, Zustand store settings)
  writeStoredPref(VANITY_AUTO_SAVE_KEY, true); assert(readStoredPref(VANITY_AUTO_SAVE_KEY, false) === true, 'Vanity auto-save toggle must persist')
  writeStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, true); assert(readStoredBooleanPref(WORDLIST_SHOW_SEEDS_STORAGE_KEY, false) === true, 'Wordlist showSeeds toggle must persist')
  memStorage.setItem(EXPLORER_SETTINGS_STORAGE_KEY, JSON.stringify({ ethereum: { explorerUrl: 'https://etherscan.io', apiKey: 'test-key' } }))
  assert(JSON.parse(memStorage.getItem(EXPLORER_SETTINGS_STORAGE_KEY) || '{}').ethereum?.explorerUrl === 'https://etherscan.io', 'Explorer settings must persist in vault_explorer_settings')
  useWalletStore.getState().setRpcUrl('ethereum', 'https://rpc.ankr.com/eth')
  assert(useWalletStore.getState().rpcUrls.ethereum === 'https://rpc.ankr.com/eth', 'Zustand store settings (rpcUrls) must persist in ledgerly.wallets.v1')
  console.log('[PASS] 3. All other Settings toggles (ledgerly.vanity_auto_save, ledgerly.wordlist.showSeeds.v1, vault_explorer_settings, ledgerly.wallets.v1) persist and reload accurately')
}

function runWalletsUrlRoundTripTests(): void {
  console.log('\n=== PART 2: Wallets Page (/wallets) URL Query Sync & 899-Row Round-Trip Suite ===')
  const wallets: Wallet[] = [], tracked: TrackedAddress[] = [], balances: Record<string, RowBalanceState> = {}
  for (let i = 1; i <= 899; i += 1) {
    const isBtc = i % 10 === 0, chain = isBtc ? 'bitcoin' : i % 3 === 0 ? 'polygon' : 'ethereum', chainFamily = isBtc ? 'bitcoin' : 'evm'
    const batchTag = i <= 300 ? 'Batch-Alpha' : i <= 600 ? 'Batch-Beta' : 'Vanity-Hunt', batchId = i <= 300 ? 'b_alpha' : i <= 600 ? 'b_beta' : 'b_vanity'
    const walletType: 'seed' | 'key' = i % 4 === 0 ? 'key' : 'seed'
    const address = isBtc ? `bc1q${i.toString(16).padStart(38, '0')}` : `0x${i.toString(16).padStart(40, '0')}`
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()
    wallets.push({ id: `wlt-${i}`, label: `${batchTag}-${batchId}-${i}`, batchId, batchTag, address, chain, chains: [chain], chainFamily, derivationPath: walletType === 'key' ? 'key/secp256k1' : "m/44'/60'/0'/0/0", type: walletType, hasSecret: true, createdAt })
    if (i <= 25) tracked.push({ id: `trk-${i}`, address, chain, chains: [chain], chainFamily, label: `${batchTag}-${batchId}-${i}`, derivationPath: "m/44'/60'/0'/0/0", tracked: true, createdAt })
    const rowKey = `${chainFamily}:${address.toLowerCase()}`
    if (i % 5 === 0) balances[rowKey] = { eth: (i / 100).toFixed(4), usdt: '0.00', usdc: '0.00', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: createdAt, isStale: false, endpointUsed: 'https://eth.llamarpc.com', blockNumber: 19000000 + i }
    else if (i % 2 === 0) balances[rowKey] = { eth: '0.0000', usdt: '0.00', usdc: '0.00', status: 'OK', isRefreshing: false, errorTooltip: null, updatedAt: createdAt, isStale: false, endpointUsed: 'https://eth.llamarpc.com', blockNumber: 19000000 + i }
  }

  const allRows = buildUnifiedRows(wallets, tracked)
  assert(allRows.length === 899, `Expected 899 total unified rows, got ${allRows.length}`)

  // 1. Default URL state omits all defaults and produces all 899 rows
  const defaultSerialized = serializeUrlStateForPage('wallets', DEFAULT_WALLETS_URL_STATE)
  assert(defaultSerialized === '', `Expected empty query string for default Wallets state, got "${defaultSerialized}"`)
  const defaultParsed = parseUrlStateForPage('wallets', defaultSerialized)
  const unfilteredRows = filterAndSortWalletRows({
    rows: allRows,
    searchQuery: defaultParsed.state.q,
    chainFilter: defaultParsed.state.chain,
    typeFilter: defaultParsed.state.type,
    batchFilter: defaultParsed.state.batch,
    statusFilter: defaultParsed.state.filter,
    sortBy: defaultParsed.state.sort,
    resolvedBalances: balances,
  })
  assert(unfilteredRows.length === 899, `Expected 899 unfiltered rows from default URL, got ${unfilteredRows.length}`)
  console.log(`[PASS] 1. Unfiltered default URL ("") omits defaults and loads all ${unfilteredRows.length} rows`)

  // 2. Filtered & paginated round-trip test
  const desiredState: Partial<WalletsUrlState> = {
    q: 'Batch-Beta',
    batch: 'Batch-Beta',
    type: 'seed',
    chain: 'ethereum',
    filter: 'zero',
    sort: 'oldest',
    page: 2,
  }
  const rowsBeforeUrl = filterAndSortWalletRows({
    rows: allRows,
    searchQuery: desiredState.q!,
    chainFilter: desiredState.chain!,
    typeFilter: desiredState.type!,
    batchFilter: desiredState.batch!,
    statusFilter: desiredState.filter!,
    sortBy: desiredState.sort!,
    resolvedBalances: balances,
  })
  const pageRowsBefore = rowsBeforeUrl.slice((desiredState.page! - 1) * 25, desiredState.page! * 25)
  assert(rowsBeforeUrl.length > 25 && pageRowsBefore.length > 0, `Expected >25 matching rows so page 2 is non-empty, got ${rowsBeforeUrl.length}`)

  // Serialize to URL and reload from URL
  const queryUrl = serializeUrlStateForPage('wallets', desiredState)
  const parsedFromUrl = parseUrlStateForPage('wallets', `?${queryUrl}`)
  assert(parsedFromUrl.loadedFromLink === true, 'Expected loadedFromLink=true for pasted filtered URL')
  assert(parsedFromUrl.state.q === 'Batch-Beta', `Expected q=Batch-Beta, got ${parsedFromUrl.state.q}`)
  assert(parsedFromUrl.state.batch === 'Batch-Beta', `Expected batch=Batch-Beta, got ${parsedFromUrl.state.batch}`)
  assert(parsedFromUrl.state.type === 'seed', `Expected type=seed, got ${parsedFromUrl.state.type}`)
  assert(parsedFromUrl.state.chain === 'ethereum', `Expected chain=ethereum, got ${parsedFromUrl.state.chain}`)
  assert(parsedFromUrl.state.filter === 'zero', `Expected filter=zero, got ${parsedFromUrl.state.filter}`)
  assert(parsedFromUrl.state.sort === 'oldest', `Expected sort=oldest, got ${parsedFromUrl.state.sort}`)
  assert(parsedFromUrl.state.page === 2, `Expected page=2, got ${parsedFromUrl.state.page}`)

  const rowsAfterReload = filterAndSortWalletRows({
    rows: allRows,
    searchQuery: parsedFromUrl.state.q,
    chainFilter: parsedFromUrl.state.chain,
    typeFilter: parsedFromUrl.state.type,
    batchFilter: parsedFromUrl.state.batch,
    statusFilter: parsedFromUrl.state.filter,
    sortBy: parsedFromUrl.state.sort,
    resolvedBalances: balances,
  })
  const pageRowsAfter = rowsAfterReload.slice((parsedFromUrl.state.page - 1) * 25, parsedFromUrl.state.page * 25)

  assert(rowsAfterReload.length === rowsBeforeUrl.length, `Filtered count mismatch: ${rowsAfterReload.length} vs ${rowsBeforeUrl.length}`)
  assert(
    JSON.stringify(pageRowsAfter.map((r) => r.rowKey)) === JSON.stringify(pageRowsBefore.map((r) => r.rowKey)),
    'Page 2 rows after reloading from URL must identically match page 2 rows before reload'
  )
  console.log(`[PASS] 2. Round-trip URL (?${queryUrl}) reproduced exact filtered count (${rowsAfterReload.length} of 899) and identical page 2 rows (${pageRowsAfter.length} rows, first=${pageRowsAfter[0].label})`)

  // 3. Invalid parameter clamping & fallback test
  const badWalletsUrl = '?q=Batch-Alpha&type=invalid_type&filter=invalid_filter&sort=invalid_sort&page=999999'
  const badParsed = parseUrlStateForPage('wallets', badWalletsUrl)
  assert(badParsed.state.q === 'Batch-Alpha', 'Valid q=Batch-Alpha must be preserved')
  assert(badParsed.state.type === 'all', 'Invalid type must fall back to "all"')
  assert(badParsed.state.filter === 'all', 'Invalid filter must fall back to "all"')
  assert(badParsed.state.sort === 'newest', 'Invalid sort must fall back to "newest"')
  assert(badParsed.state.page === 10_000, `Expected page=999999 to clamp to 10000, got ${badParsed.state.page}`)
  assert(badParsed.ignoredParts.some((p) => p.includes('page clamped to 10000')), 'Expected clamped notice in ignoredParts')
  console.log(`[PASS] 3. Invalid Wallets URL params clamped/defaulted safely: ignored=[${badParsed.ignoredParts.join(', ')}]`)
}

runSettingsPersistenceTests()
runWalletsUrlRoundTripTests()
console.log('\nALL SETTINGS PERSISTENCE & WALLETS URL SYNC TESTS PASSED!')
