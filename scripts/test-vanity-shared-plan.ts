// scripts/test-vanity-shared-plan.ts — Unit tests for 30+ pattern shared plan schema, secret rejection, inline threshold, and single-pass 35-pattern matching
import assert from 'node:assert/strict'
import { compileVanityConfig, createVanityStepper, MAX_VANITY_PATTERNS, type ActiveWorkerPattern, type VanityPatternInput } from '../lib/vanity'
import { MAX_PLAN_PATTERNS } from '../lib/vanity-plan/build-plan'
import { shouldRestoreWorkingPatterns } from '../lib/vanity-pattern-storage'
import {
  canUseInlineVanityQuery,
  hasSecretFieldsInPlanPayload,
  INLINE_QUERY_MAX_PATTERNS,
  sanitizeVanitySharedPlanPayload,
  VANITY_SHARED_PLAN_TTL_DAYS,
} from '../lib/vanity-shared-plan'
import { buildVanityPlanShareUrl } from '../lib/vanity-shared-plan-client'

const makePatterns = (count: number): VanityPatternInput[] =>
  Array.from({ length: count }, (_, idx) => ({
    id: `plan-pat-${idx}`,
    mode: idx % 2 === 0 ? 'prefix' : 'suffix',
    prefix: idx % 2 === 0 ? (0x1000 + idx).toString(16) : '',
    suffix: idx % 2 === 1 ? (0x2000 + idx).toString(16) : '',
    label: `Pat ${idx + 1}`,
  }))

const runTests = (): void => {
  assert.ok(MAX_VANITY_PATTERNS >= 35, `MAX_VANITY_PATTERNS must support 30+ patterns, got ${MAX_VANITY_PATTERNS}`)
  assert.equal(MAX_PLAN_PATTERNS, MAX_VANITY_PATTERNS, 'Address plan cap (MAX_PLAN_PATTERNS) must match MAX_VANITY_PATTERNS (100)')
  assert.equal(INLINE_QUERY_MAX_PATTERNS, 5, 'Inline query must be capped at 5 patterns')
  assert.equal(VANITY_SHARED_PLAN_TTL_DAYS, 30, 'Shared plans must expire in 30 days')

  // 1. Inline query allowed ONLY for <=5 short patterns without targetGroups
  assert.equal(canUseInlineVanityQuery({ patterns: makePatterns(5), targetGroups: [] }, 120), true)
  assert.equal(canUseInlineVanityQuery({ patterns: makePatterns(6), targetGroups: [] }, 120), false)
  assert.equal(canUseInlineVanityQuery({ patterns: makePatterns(35), targetGroups: [] }, 120), false)
  assert.equal(
    canUseInlineVanityQuery({ patterns: makePatterns(2), targetGroups: [{ id: 'g1', label: 'Group 1', mode: 'and-all', minRules: 2, enforcement: 'worker' }] }, 80),
    false
  )
  assert.equal(canUseInlineVanityQuery({ patterns: makePatterns(3), targetGroups: [] }, 250), false)

  // 2. Sanitize 35-pattern plan with groups and options
  const thirtyFive = makePatterns(35)
  thirtyFive[0].targetGroupId = 'tg-1'
  thirtyFive[1].targetGroupId = 'tg-1'
  const sanitized = sanitizeVanitySharedPlanPayload({
    patterns: thirtyFive,
    targetGroups: [{ id: 'tg-1', label: 'Vault A', mode: 'min-k', minRules: 2, enforcement: 'worker' }],
    options: {
      workerCount: 6,
      stopMode: 'matches',
      targetMatches: 12,
      targetSeconds: 45,
      maxRunMinutes: 20,
      maxAttemptsCap: 25_000_000,
      autoSaveMatches: true,
      generationMode: 'raw-key',
      seedScanMode: 'main',
      planRunMode: 'one-by-one',
      dropFulfilledPatterns: true,
    },
  })
  assert.equal(sanitized.ok, true, '35-pattern shared plan must sanitize cleanly')
  if (sanitized.ok) {
    assert.equal(sanitized.payload.patterns.length, 35)
    assert.equal(sanitized.payload.targetGroups.length, 1)
    assert.equal(sanitized.payload.options.workerCount, 6)
    assert.equal(sanitized.payload.options.planRunMode, 'one-by-one')
  }

  // 3. Reject secrets (keys, mnemonics, passcodes, tokens)
  assert.equal(hasSecretFieldsInPlanPayload({ privateKey: '0x1234' }), true)
  assert.equal(hasSecretFieldsInPlanPayload({ patterns: [{ prefix: 'a'.repeat(64) }] }), true)
  assert.equal(
    hasSecretFieldsInPlanPayload({
      patterns: [{ label: 'abandon ability able about above absent absorb abstract absurd abuse access accident' }],
    }),
    true
  )
  const rejected = sanitizeVanitySharedPlanPayload({
    patterns: makePatterns(2),
    options: { passcode: 'secret123' },
  })
  assert.equal(rejected.ok, false, 'Payloads with secret keys/passcodes must be rejected')

  // 4. Plan share URL carries only ?plan=id (+ optional autostart/delay)
  const shareUrl = buildVanityPlanShareUrl('https://ledgerly.local', 'AbCdEfGhIjKlMnOpQrStUv')
  assert.equal(shareUrl, 'https://ledgerly.local/vanity?plan=AbCdEfGhIjKlMnOpQrStUv')
  const autoUrl = buildVanityPlanShareUrl('https://ledgerly.local', 'AbCdEfGhIjKlMnOpQrStUv', { delaySeconds: 5 })
  assert.equal(autoUrl, 'https://ledgerly.local/vanity?plan=AbCdEfGhIjKlMnOpQrStUv&autostart=1&delay=5')

  // 5. Working localStorage must NOT overwrite incoming ?plan=id links
  assert.equal(
    shouldRestoreWorkingPatterns({ patterns: makePatterns(1), lastUrlP: '' }, new URLSearchParams('plan=AbCdEfGhIjKlMnOpQrStUv')),
    false
  )

  // 6. Confirm single-pass matching across 35 patterns
  const compiled = compileVanityConfig({ patterns: makePatterns(35) })
  assert.equal(compiled.valid, true)
  const active: ActiveWorkerPattern[] = compiled.compiledPatterns
  const stepper = createVanityStepper(undefined, BigInt(0x987654321))
  const batch = stepper.stepBatch(active, 500)
  for (const p of active) {
    assert.equal(batch.patternStats[p.id]?.tested, batch.attemptsDone, `Pattern ${p.id} must be checked on every step in one pass`)
  }

  console.log('PASS: vanity-shared-plan tests (35 patterns, 30d TTL, secret guard, <=5 inline rule, single-pass matcher)')
}

runTests()
