// scripts/test-remove-gates.ts — Offline verification for removed typed-confirm delete gates and removed estimate-based Vanity Run blocks
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { getDeleteFlowDecision, needsDeleteConfirmation } from '../lib/delete-confirmation'
import { validateBase58Pattern } from '../lib/vanity-base58'
import { evaluateVanityRunAllowance } from '../lib/vanity-estimate-allow'
import { buildPlan } from '../lib/vanity-plan'
import { feasibility, feasibilityForPattern } from '../lib/vanity-positions'

const ROOT = process.cwd()

// 1. Delete threshold cases (1, 9, 10, 500)
assert.equal(needsDeleteConfirmation(1), false)
assert.equal(getDeleteFlowDecision(1), 'immediate')
assert.equal(needsDeleteConfirmation(9), false)
assert.equal(getDeleteFlowDecision(9), 'immediate')
assert.equal(needsDeleteConfirmation(10), true)
assert.equal(getDeleteFlowDecision(10), 'plain-dialog')
assert.equal(needsDeleteConfirmation(500), true)
assert.equal(getDeleteFlowDecision(500), 'plain-dialog')
console.log('PASS: Delete confirmation threshold (1 immediate, 9 immediate, 10 confirm, 500 confirm)')

// 2. Non-blocking estimate allowance helper (invalid vs Feasible vs >24h vs >30d vs >9 positions)
const invalidRes = evaluateVanityRunAllowance({ valid: false, error: 'Empty pattern', expectedSeconds: 0 })
assert.equal(invalidRes.canStart, false)
assert.equal(invalidRes.invalidReason, 'Empty pattern')

const fastRes = evaluateVanityRunAllowance({ valid: true, expectedSeconds: 12, positionCount: 4 })
assert.equal(fastRes.canStart, true)
assert.equal(fastRes.severity, 'none')
assert.equal(fastRes.warningNote, null)

const over24hRes = evaluateVanityRunAllowance({ valid: true, expectedSeconds: 120_000, positionCount: 7 })
assert.equal(over24hRes.canStart, true)
assert.equal(over24hRes.severity, 'warn-24h')
assert.ok(over24hRes.warningNote && over24hRes.warningNote.includes('Start remains allowed'))

const over30dRes = evaluateVanityRunAllowance({ valid: true, expectedSeconds: 4_000_000, positionCount: 8 })
assert.equal(over30dRes.canStart, true)
assert.equal(over30dRes.severity, 'warn-30d')
assert.ok(over30dRes.warningNote && over30dRes.warningNote.includes('>30 days'))

const over9Res = evaluateVanityRunAllowance({ valid: true, expectedSeconds: 5_000, positionCount: 10 })
assert.equal(over9Res.canStart, true)
assert.equal(over9Res.severity, 'warn-over9')
console.log('PASS: Vanity estimate allowance never blocks valid patterns (Feasible, >24h, >30d, >9 pos) and blocks invalid input')

// 3. Feasibility + Base58 + Address Plan are non-blocking even above 9 positions or >24h/>30d
const over9Feas = feasibility({ 0: 'a', 1: 'b', 2: 'c', 3: 'd', 4: 'e', 5: 'f', 6: '1', 7: '2', 8: '3', 9: '4' }, false, 50_000)
assert.equal(over9Feas.blocked, false)
assert.equal(over9Feas.band, 'red')

const b58Over24h = validateBase58Pattern({ rawPattern: 'So1ana', chain: 'solana', mode: 'prefix', caseSensitive: true, effectiveSpeed: 1_000 })
assert.equal(b58Over24h.valid, true)
assert.equal(b58Over24h.exceeds24h, true)
const b58Feas = feasibilityForPattern({ probability: b58Over24h.probability, positionCount: 6, speed: 1_000 })
assert.equal(b58Feas.blocked, false)
const b58Allow = evaluateVanityRunAllowance({ valid: b58Over24h.valid, expectedSeconds: b58Over24h.expectedSeconds, positionCount: 6 })
assert.equal(b58Allow.canStart, true)

const addr = '0xdeadbeefcafebabe111122223333444455556666'
const redPlan = buildPlan([addr], { [addr]: { enabledKinds: ['prefix'], prefixLen: 10 } }, { speed: 50_000 })
assert.equal(redPlan.patterns.length, 1)
assert.equal(redPlan.patterns[0]?.feasibility.band, 'red')
assert.equal(redPlan.patterns[0]?.feasibility.blocked, false)
console.log('PASS: Feasibility, Base58 >24h, and Address Plan red-band patterns remain non-blocking')

// 4. Static scan across app/, components/, lib/, hooks/ verifying removed gates
const scanDirs = ['app', 'components', 'lib', 'hooks']
const collectFiles = (dir: string): string[] => {
  const full = path.join(ROOT, dir)
  if (!fs.existsSync(full)) return []
  const out: string[] = []
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const p = path.join(full, entry.name)
    if (entry.isDirectory()) out.push(...collectFiles(path.join(dir, entry.name)))
    else if (p.endsWith('.ts') || p.endsWith('.tsx')) out.push(p)
  }
  return out
}

const forbiddenRegex = /Type DELETE|Type "CONFIRM"|confirmDeleteText|confirmInput|confirmedOver24h|confirmedOver9|startBlocked|activeBlocked|Confirm to enable Start/
const hits: string[] = []
for (const d of scanDirs) {
  for (const f of collectFiles(d)) {
    const txt = fs.readFileSync(f, 'utf8')
    if (forbiddenRegex.test(txt)) hits.push(path.relative(ROOT, f))
  }
}
assert.deepEqual(hits, [], `Unexpected forbidden gate references found: ${hits.join(', ')}`)
console.log('PASS: Zero typed-confirm delete gates or estimate-based Start blocks in app/components/lib/hooks')
