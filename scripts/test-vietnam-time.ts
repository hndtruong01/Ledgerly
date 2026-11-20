// scripts/test-vietnam-time.ts — Pure unit tests verifying Vietnam time (UTC+7 / +07:00) formatting across helpers, Sheets mappers, and Vanity sanitizers

import assert from 'node:assert/strict'
import { toSheetWalletPayload } from '@/lib/sheets/payload-mappers'
import { toSheetRunPayload } from '@/lib/sheets/runs-mappers'
import { sanitizeAndClampPreset, sanitizeAndClampRun, sanitizeVanityMatch } from '@/lib/vanity-db'
import { formatVietnamDisplayDateTime, formatVietnamIsoTimestamp, toVietnamDateKey } from '@/lib/vietnam-time'

const VN_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+07:00$/

const run = (): void => {
  // 1. Core UTC -> UTC+7 conversion preserves exact epoch instant
  const middayUtc = '2026-11-20T05:00:00.000Z'
  const middayVn = formatVietnamIsoTimestamp(middayUtc)
  assert.equal(middayVn, '2026-11-20T12:00:00.000+07:00')
  assert.equal(Date.parse(middayVn), Date.parse(middayUtc))

  // 2. Midnight rollover into next calendar day in Vietnam time
  const lateUtc = '2026-11-20T18:30:05.500Z'
  const earlyNextDayVn = formatVietnamIsoTimestamp(lateUtc)
  assert.equal(earlyNextDayVn, '2026-11-21T01:30:05.500+07:00')
  assert.equal(Date.parse(earlyNextDayVn), Date.parse(lateUtc))
  assert.equal(toVietnamDateKey(lateUtc), '2026-11-21')
  assert.equal(formatVietnamDisplayDateTime(lateUtc), '21/11/2026 01:30:05')

  // 3. Default current timestamp uses +07:00 format
  const nowVn = formatVietnamIsoTimestamp()
  assert.match(nowVn, VN_ISO_RE)

  // 4. Lexical chronological sort order is preserved for fixed +07:00 offset
  assert.ok(middayVn < earlyNextDayVn)

  // 5. Google Sheets wallet & run payloads always emit +07:00 Vietnam timestamps
  const sheetWallet = toSheetWalletPayload({
    id: 'w-vn-1',
    walletId: 'w-vn-1',
    label: 'VN Test Wallet',
    chain: 'ethereum',
    family: 'evm',
    address: '0x1111111111111111111111111111111111111111',
    type: 'watch',
    createdAt: lateUtc,
  })
  assert.equal(sheetWallet.createdAt, '2026-11-21T01:30:05.500+07:00')

  const sheetWalletNow = toSheetWalletPayload({
    id: 'w-vn-2',
    walletId: 'w-vn-2',
    label: 'VN Now Wallet',
    chain: 'ethereum',
    family: 'evm',
    address: '0x2222222222222222222222222222222222222222',
    type: 'watch',
  })
  assert.equal(typeof sheetWalletNow.createdAt, 'string')
  assert.match(String(sheetWalletNow.createdAt), VN_ISO_RE)

  const sheetRun = toSheetRunPayload({
    id: 'run-vn-1',
    runId: 'run-vn-1',
    timestamp: lateUtc,
    source: 'vanity',
    mode: 'prefix',
    attempts: 1000,
    durationMs: 2500,
    matchCount: 1,
    savedCount: 1,
  })
  assert.equal(sheetRun.time, '2026-11-21T01:30:05.500+07:00')

  // 6. Vanity MongoDB sanitizers emit +07:00 Vietnam timestamps
  const preset = sanitizeAndClampPreset(
    {
      id: 'pr-vn-1',
      name: 'VN Preset',
      patterns: [{ id: 'p1', mode: 'prefix', prefix: 'dead', suffix: '' }],
      updatedAt: lateUtc,
    },
    'test-user'
  )
  assert.ok(preset)
  assert.equal(preset.updatedAt, '2026-11-21T01:30:05.500+07:00')

  const vanityRun = sanitizeAndClampRun(
    {
      id: 'run-vn-2',
      patterns: [{ id: 'p1', mode: 'prefix', prefix: 'dead', suffix: '' }],
      timestamp: lateUtc,
    },
    'test-user'
  )
  assert.ok(vanityRun)
  assert.equal(vanityRun.timestamp, '2026-11-21T01:30:05.500+07:00')

  const matchDoc = sanitizeVanityMatch(
    {
      id: 'match-vn-1',
      address: '0xdead000000000000000000000000000000000001',
      privateKey: '0x' + '11'.repeat(32),
      matchedPattern: 'prefix:dead',
      createdAt: lateUtc,
    },
    'test-user'
  )
  assert.ok(matchDoc)
  assert.equal(matchDoc.createdAt, '2026-11-21T01:30:05.500+07:00')

  console.log('ALL VIETNAM TIME TESTS PASSED (UTC+7 / +07:00)')
}

run()
