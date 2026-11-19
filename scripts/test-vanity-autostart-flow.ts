// scripts/test-vanity-autostart-flow.ts — Deterministic verification tests for login redirect preservation, secret URL stripping, auth gating, and one-shot autostart guard
import assert from 'node:assert/strict'
import { resolvePostLoginRedirectTarget } from '../components/vault/site-login-form'
import { buildLoginRedirectUrl, hasSecretQueryParams, sanitizeRedirectTarget } from '../lib/auth/redirect-target'
import { clampAutostartDelay, parseAutostartQueryParams } from '../lib/autostart-manager'
import { parseUrlStateForPage } from '../lib/url-state/parser'
import {
  claimVanityAutostartOnLoad,
  clearVanityAutostartStrictCache,
  markVanityAutostartInactive,
  resetVanityAutostartMemoryForTests,
  verifyAuthAndLoadAutostartSettings,
  type StorageLike,
} from '../lib/vanity-autostart-guard'

const createMemoryStorage = (seed?: Record<string, string>): { store: StorageLike; dump: () => Record<string, string> } => {
  const data = new Map<string, string>(Object.entries(seed ?? {}))
  return {
    store: {
      getItem: (k: string): string | null => data.get(k) ?? null,
      setItem: (k: string, v: string): void => { data.set(k, v) },
    },
    dump: (): Record<string, string> => Object.fromEntries(data.entries()),
  }
}

const run = async (): Promise<void> => {
  // 1. Login redirect preserves full Vanity link and strips secrets
  const fullVanity = '/vanity?v=1&p=prefix:dead|suffix:cafe&w=4&stop=matches&n=5&autostart=1&delay=7&save=1'
  const loginUrl = buildLoginRedirectUrl('https://ledgerly.local/vanity', fullVanity)
  const extractedNext = loginUrl.searchParams.get('next')
  assert.equal(extractedNext, fullVanity)
  assert.equal(resolvePostLoginRedirectTarget(extractedNext ?? undefined), fullVanity)

  const leakyTarget = '/vanity?v=1&p=prefix:dead&autostart=1&seed=abandon+ability&privateKey=0x1234&token=abc&passcode=9999&wif=5K'
  const cleanedTarget = sanitizeRedirectTarget(leakyTarget)
  assert.equal(cleanedTarget.includes('seed='), false)
  assert.equal(cleanedTarget.includes('privateKey='), false)
  assert.equal(cleanedTarget.includes('token='), false)
  assert.equal(cleanedTarget.includes('passcode='), false)
  assert.equal(cleanedTarget.includes('wif='), false)
  assert.equal(cleanedTarget.includes('p=prefix%3Adead'), true)
  assert.equal(cleanedTarget.includes('autostart=1'), true)

  assert.equal(sanitizeRedirectTarget('//evil.com/vanity'), '/wallets')
  assert.equal(sanitizeRedirectTarget('/login?next=/vanity'), '/wallets')
  assert.equal(sanitizeRedirectTarget('/wordlist?words=12&autostart=1'), '/wordlist?words=12&autostart=1')
  assert.equal(resolvePostLoginRedirectTarget(fullVanity, '#results'), `${fullVanity}#results`)
  assert.equal(resolvePostLoginRedirectTarget(fullVanity, '#token=secret123'), fullVanity)
  assert.equal(hasSecretQueryParams(new URL('https://ledgerly.local/vanity?v=1&session=deadbeef')), true)
  assert.equal(hasSecretQueryParams(new URL('https://ledgerly.local/wordlist?words=12&autostart=1')), false)

  // 2. Delay clamping & configured default delay fallback
  assert.equal(clampAutostartDelay(0), 30)
  assert.equal(clampAutostartDelay(-5), 1)
  assert.equal(clampAutostartDelay(9999), 3600)
  assert.equal(clampAutostartDelay(12), 12)

  const noDelay = parseAutostartQueryParams(new URLSearchParams('v=1&p=prefix:dead&autostart=1'), 15)
  assert.equal(noDelay.autostart, true)
  assert.equal(noDelay.hasExplicitDelay, false)
  assert.equal(noDelay.delay, 15)

  const parsedPage = parseUrlStateForPage('vanity', 'v=1&p=prefix:dead&autostart=1', {
    allowLinkAutostart: true,
    defaultDelaySeconds: 18,
  })
  assert.equal(parsedPage.state.delay, 18)
  assert.equal(parsedPage.state.autostart, true)

  // 3. Auth verification strictly gates autostart
  const unauthFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ ok: false, authenticated: false }), { status: 401 })
  const unauthResult = await verifyAuthAndLoadAutostartSettings(unauthFetch)
  assert.equal(unauthResult.authenticated, false)
  assert.equal(unauthResult.allowLinkAutostart, false)

  // 4. First load claims once (StrictMode safe), refresh & duplicate open never re-run
  const sess1 = createMemoryStorage()
  const loc = createMemoryStorage()
  let clearedCount = 0
  const search = '?v=1&p=prefix:dead&autostart=1&delay=5'
  const baseTime = 1_700_000_000_000

  resetVanityAutostartMemoryForTests()
  const firstClaim = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search,
    navigationType: 'navigate',
    sessionStorage: sess1.store,
    localStorage: loc.store,
    nowMs: baseTime,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(firstClaim.requested, true)
  assert.equal(firstClaim.blockedReason, null)
  assert.equal(firstClaim.delay, 5)
  assert.equal(clearedCount, 1)

  // StrictMode immediate double-invoke AFTER clearUrlFn stripped autostart & delay from search
  markVanityAutostartInactive(firstClaim.signature, loc.store, baseTime + 10)
  const strictReplayAfterStrip = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search: '?v=1&p=prefix:dead',
    navigationType: 'navigate',
    sessionStorage: sess1.store,
    localStorage: loc.store,
    nowMs: baseTime + 20,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(strictReplayAfterStrip.requested, true)
  assert.equal(strictReplayAfterStrip.delay, 5)

  // Explicit cancel clears StrictMode cache so stripped URL never replays
  clearVanityAutostartStrictCache()
  const afterCancel = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search: '?v=1&p=prefix:dead',
    navigationType: 'navigate',
    sessionStorage: sess1.store,
    localStorage: loc.store,
    nowMs: baseTime + 30,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(afterCancel.requested, false)

  // Simulated page refresh (new JS memory, reload navigation type) -> NEVER re-runs
  resetVanityAutostartMemoryForTests()
  const refreshBlocked = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search,
    navigationType: 'reload',
    sessionStorage: sess1.store,
    localStorage: loc.store,
    nowMs: baseTime + 3_000,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(refreshBlocked.requested, false)
  assert.equal(refreshBlocked.blockedReason, 'refresh')

  // Simulated Duplicate Tab with cloned sessionStorage -> NEVER re-runs
  resetVanityAutostartMemoryForTests()
  const clonedSess = createMemoryStorage(sess1.dump())
  const dupTabBlocked = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search,
    navigationType: 'navigate',
    sessionStorage: clonedSess.store,
    localStorage: loc.store,
    nowMs: baseTime + 4_000,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(dupTabBlocked.requested, false)

  // Simulated Second New Tab (fresh empty sessionStorage, shared localStorage) -> NEVER re-runs
  resetVanityAutostartMemoryForTests()
  markVanityAutostartInactive(firstClaim.signature, loc.store, baseTime + 5_000)
  const freshSess2 = createMemoryStorage()
  const secondWindowBlocked = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search,
    navigationType: 'navigate',
    sessionStorage: freshSess2.store,
    localStorage: loc.store,
    nowMs: baseTime + 6_000,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(secondWindowBlocked.requested, false)
  assert.equal(secondWindowBlocked.blockedReason, 'duplicate')

  // Different Vanity autostart link CAN still run in a new navigation
  resetVanityAutostartMemoryForTests()
  const otherLink = claimVanityAutostartOnLoad({
    pathname: '/vanity',
    search: '?v=1&p=prefix:cafe&autostart=1&delay=3',
    navigationType: 'navigate',
    sessionStorage: freshSess2.store,
    localStorage: loc.store,
    nowMs: baseTime + 7_000,
    clearUrlFn: () => { clearedCount += 1 },
  })
  assert.equal(otherLink.requested, true)

  console.log('ALL_VANITY_AUTOSTART_TESTS_PASSED')
}

void run()
