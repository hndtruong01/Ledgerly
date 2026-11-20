// scripts/test-time-vn.ts — Unit tests verifying Vietnam (+07:00) ISO-8601 formatting, date rollover, and round-trip epoch accuracy
import assert from 'node:assert/strict'
import { nowVietnamIsoString, toVietnamDateKey, toVietnamIsoString } from '../lib/time-vn'

const check = (name: string, fn: () => void): void => {
  fn()
  process.stdout.write(`PASS ${name}\n`)
}

check('converts UTC midnight to 07:00:00.000+07:00 same day', () => {
  const out = toVietnamIsoString('2026-11-20T00:00:00.000Z')
  assert.equal(out, '2026-11-20T07:00:00.000+07:00')
  assert.equal(Date.parse(out), Date.parse('2026-11-20T00:00:00.000Z'))
})

check('rolls over UTC evening (20:30Z) to next Vietnam day (03:30+07:00)', () => {
  const out = toVietnamIsoString('2026-11-20T20:30:15.456Z')
  assert.equal(out, '2026-11-21T03:30:15.456+07:00')
  assert.equal(toVietnamDateKey('2026-11-20T20:30:15.456Z'), '2026-11-21')
  assert.equal(Date.parse(out), Date.parse('2026-11-20T20:30:15.456Z'))
})

check('is idempotent on already +07:00 timestamps and preserves exact epoch', () => {
  const vn = '2026-11-21T03:30:15.456+07:00'
  assert.equal(toVietnamIsoString(vn), vn)
})

check('nowVietnamIsoString emits valid +07:00 ISO string close to Date.now()', () => {
  const nowStr = nowVietnamIsoString()
  assert.match(nowStr, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+07:00$/)
  assert.ok(Math.abs(Date.parse(nowStr) - Date.now()) < 2000)
})

process.stdout.write('ALL VIETNAM TIME TESTS PASSED\n')
