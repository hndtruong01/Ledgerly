// scripts/test-wordlist-url.ts — Round-trip, secret denylist, autostart gating, and bad-link resilience tests for Wordlist URL state
import {
  DEFAULT_WORDLIST_URL_STATE,
  parseUrlStateForPage,
  serializeUrlStateForPage,
  validateSchemasAgainstSecretDenylist,
  type WordlistUrlState,
} from '../lib/url-state'

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`)
  }
}

function runTests(): void {
  console.log('=== Wordlist URL State Verification Suite ===')

  // 1. Secret Denylist Schema Audit
  const schemaAudit = validateSchemasAgainstSecretDenylist()
  assert(schemaAudit.ok, `Schema denylist violations: ${schemaAudit.violations.join(', ')}`)
  console.log('[PASS] 1. validateSchemasAgainstSecretDenylist() passed with 0 violations')

  // 2. Default omission test
  const defaultQuery = serializeUrlStateForPage('wordlist', DEFAULT_WORDLIST_URL_STATE)
  assert(defaultQuery === '', `Expected empty query string for defaults, got "${defaultQuery}"`)
  console.log('[PASS] 2. Default values omitted from serialized URL ("")')

  // 3. Round-trip test for non-default Wordlist parameters
  const customState: Partial<WordlistUrlState> = {
    tab: 'inspect',
    type: 'key',
    words: 24,
    mode: 'secs',
    qty: 250,
    secs: 45,
    prefix: 'Audit-Batch-',
    throttle: 'high',
    source: 'pool',
    effects: false,
    history: false,
  }
  const serialized = serializeUrlStateForPage('wordlist', customState)
  assert(!serialized.includes('poolwords'), 'Pool words must never be serialized')
  const parsedRoundTrip = parseUrlStateForPage('wordlist', serialized, { allowLinkAutostart: false })
  assert(parsedRoundTrip.loadedFromLink === true, 'Expected loadedFromLink=true')
  assert(parsedRoundTrip.state.tab === 'inspect', `Expected tab=inspect, got ${parsedRoundTrip.state.tab}`)
  assert(parsedRoundTrip.state.type === 'key', `Expected type=key, got ${parsedRoundTrip.state.type}`)
  assert(parsedRoundTrip.state.words === 24, `Expected words=24, got ${parsedRoundTrip.state.words}`)
  assert(parsedRoundTrip.state.mode === 'secs', `Expected mode=secs, got ${parsedRoundTrip.state.mode}`)
  assert(parsedRoundTrip.state.qty === 250, `Expected qty=250, got ${parsedRoundTrip.state.qty}`)
  assert(parsedRoundTrip.state.secs === 45, `Expected secs=45, got ${parsedRoundTrip.state.secs}`)
  assert(parsedRoundTrip.state.prefix === 'Audit-Batch-', `Expected prefix=Audit-Batch-, got ${parsedRoundTrip.state.prefix}`)
  assert(parsedRoundTrip.state.throttle === 'high', `Expected throttle=high, got ${parsedRoundTrip.state.throttle}`)
  assert(parsedRoundTrip.state.source === 'pool', `Expected source=pool, got ${parsedRoundTrip.state.source}`)
  assert(parsedRoundTrip.state.effects === false, 'Expected effects=false')
  assert(parsedRoundTrip.state.history === false, 'Expected history=false')
  console.log(`[PASS] 3. Round-trip serialize -> parse verified: ?${serialized}`)

  // 4. Bad link resilience test (qty=99999, type=zzz, plus forbidden secret params)
  const badLink = '?qty=99999&type=zzz&secs=-15&words=abandon+ability&seeds=secret&keys=0x1234&showseeds=1&results=dump&passphrase=pw'
  const badParsed = parseUrlStateForPage('wordlist', badLink, { allowLinkAutostart: false })
  assert(badParsed.state.qty === 1000, `Expected qty=99999 to clamp to 1000, got ${badParsed.state.qty}`)
  assert(badParsed.state.secs === 1, `Expected secs=-15 to clamp to 1, got ${badParsed.state.secs}`)
  assert(badParsed.state.type === 'seed', `Expected invalid type=zzz to fallback to 'seed', got ${badParsed.state.type}`)
  assert(badParsed.state.words === 12, `Expected invalid words string to fallback to 12, got ${badParsed.state.words}`)
  assert(badParsed.ignoredParts.some((p) => p.includes('qty clamped to 1000')), 'Expected qty clamped notice')
  assert(badParsed.ignoredParts.some((p) => p.includes('type')), 'Expected type ignored notice')
  assert(badParsed.ignoredParts.some((p) => p.includes('seeds (blocked secret key)')), 'Expected seeds blocked notice')
  assert(badParsed.ignoredParts.some((p) => p.includes('keys (blocked secret key)')), 'Expected keys blocked notice')
  assert(badParsed.ignoredParts.some((p) => p.includes('showseeds (blocked secret key)')), 'Expected showseeds blocked notice')
  assert(badParsed.ignoredParts.some((p) => p.includes('results (blocked secret key)')), 'Expected results blocked notice')
  assert(badParsed.ignoredParts.some((p) => p.includes('passphrase (blocked secret key)')), 'Expected passphrase blocked notice')
  console.log(`[PASS] 4. Bad link (?qty=99999&type=zzz&...) safely clamped and blocked secrets: ignored=[${badParsed.ignoredParts.join('; ')}]`)

  // 5. Autostart and delay gating test
  const autoOff = parseUrlStateForPage('wordlist', '?autostart=1&delay=15', { allowLinkAutostart: false })
  assert(autoOff.state.autostart === false, 'Expected autostart=false when allowLinkAutostart is false')
  const autoOn = parseUrlStateForPage('wordlist', '?autostart=1&delay=15', { allowLinkAutostart: true })
  assert(autoOn.state.autostart === true && autoOn.state.delay === 15, 'Expected autostart=true and delay=15 when allowLinkAutostart is true')
  console.log('[PASS] 5. autostart and delay honored only when allowLinkAutostart is enabled')
}

runTests()
