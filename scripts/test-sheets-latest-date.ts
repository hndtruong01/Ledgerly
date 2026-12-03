// scripts/test-sheets-latest-date.ts — Offline tests for Sheets index date selection (wallets & runs)
import assert from 'node:assert/strict'
import type { SheetIndexItem } from '../lib/sheets/client'
import {
  resolveTargetDateEntry,
  resolveTargetRunDateEntry,
  toHoChiMinhDateKey,
} from '../lib/sheets/date-selection'

const makeEntry = (
  date: string,
  overrides: Partial<SheetIndexItem> = {},
): SheetIndexItem => ({
  date,
  fileId: `file-${date}`,
  url: `https://docs.google.com/spreadsheets/d/file-${date}/edit`,
  wallets: 0,
  runs: 0,
  checked: 0,
  funded: 0,
  ...overrides,
})

// 1. Today empty plus yesterday populated (both sorted and unsorted input)
const todayEmptyYesterdayPopulated: SheetIndexItem[] = [
  makeEntry('2026-12-01', { wallets: 14, runs: 3 }),
  makeEntry('2026-12-02', { wallets: 0, runs: 0 }),
  makeEntry('2026-11-29', { wallets: 7, runs: 2 }),
]

const walletPick1 = resolveTargetDateEntry(todayEmptyYesterdayPopulated)
assert.equal(walletPick1?.date, '2026-12-01', 'Wallets: undated load must skip empty today and pick newest populated date')
assert.equal(walletPick1?.wallets, 14)

const runPick1 = resolveTargetRunDateEntry(todayEmptyYesterdayPopulated)
assert.equal(runPick1?.date, '2026-12-01', 'Runs: undated load must skip empty today and pick newest date with runs > 0')
assert.equal(runPick1?.runs, 3)

// Mixed population: today has wallets only, yesterday has runs only
const mixedDates: SheetIndexItem[] = [
  makeEntry('2026-12-02', { wallets: 5, runs: 0 }),
  makeEntry('2026-12-01', { wallets: 0, runs: 4 }),
]
assert.equal(resolveTargetDateEntry(mixedDates)?.date, '2026-12-02', 'Wallets: picks newest date with wallets > 0')
assert.equal(resolveTargetRunDateEntry(mixedDates)?.date, '2026-12-01', 'Runs: picks newest date with runs > 0 even when today has wallets=5, runs=0')

// 2. Only an empty day (and multiple empty days fallback to newest date)
const onlyEmptyDay: SheetIndexItem[] = [makeEntry('2026-12-02', { wallets: 0, runs: 0 })]
assert.equal(resolveTargetDateEntry(onlyEmptyDay)?.date, '2026-12-02', 'Wallets: falls back to newest empty day when all counts are 0')
assert.equal(resolveTargetRunDateEntry(onlyEmptyDay)?.date, '2026-12-02', 'Runs: falls back to newest empty day when all run counts are 0')

const multipleEmptyDays: SheetIndexItem[] = [
  makeEntry('2026-11-30', { wallets: 0, runs: 0 }),
  makeEntry('2026-12-02', { wallets: 0, runs: 0 }),
  makeEntry('2026-12-01', { wallets: 0, runs: 0 }),
]
assert.equal(resolveTargetDateEntry(multipleEmptyDays)?.date, '2026-12-02', 'Wallets: multiple empty days pick newest date')
assert.equal(resolveTargetRunDateEntry(multipleEmptyDays)?.date, '2026-12-02', 'Runs: multiple empty days pick newest date')

// 3. Empty index
assert.equal(resolveTargetDateEntry([]), null, 'Wallets: empty index returns null')
assert.equal(resolveTargetRunDateEntry([]), null, 'Runs: empty index returns null')

// 4. Explicit date (matching entry, missing entry, ISO HCMC normalization, whitespace treated as undated)
const explicitExisting = resolveTargetDateEntry(todayEmptyYesterdayPopulated, '2026-12-02')
assert.equal(explicitExisting?.date, '2026-12-02', 'Wallets: explicit empty date returns the exact matching entry')
assert.equal(explicitExisting?.fileId, 'file-2026-12-02')

const explicitRunExisting = resolveTargetRunDateEntry(todayEmptyYesterdayPopulated, '2026-12-02')
assert.equal(explicitRunExisting?.date, '2026-12-02', 'Runs: explicit empty date returns the exact matching entry')

const explicitMissing = resolveTargetDateEntry(todayEmptyYesterdayPopulated, '2026-11-15')
assert.equal(explicitMissing?.date, '2026-11-15', 'Explicit date missing from index synthesizes zero-count entry')
assert.equal(explicitMissing?.wallets, 0)
assert.equal(explicitMissing?.fileId, '')

// 2026-11-30T18:00:00Z is 2026-12-01 01:00:00 in Asia/Ho_Chi_Minh (+07:00)
assert.equal(toHoChiMinhDateKey('2026-11-30T18:00:00Z'), '2026-12-01')
const explicitIso = resolveTargetDateEntry(todayEmptyYesterdayPopulated, '2026-11-30T18:00:00Z')
assert.equal(explicitIso?.date, '2026-12-01')
assert.equal(explicitIso?.wallets, 14)

assert.equal(
  resolveTargetDateEntry(todayEmptyYesterdayPopulated, '   ')?.date,
  '2026-12-01',
  'Whitespace requestedDate falls back to undated latest populated date',
)

console.log('PASS: test-sheets-latest-date (today empty + yesterday populated, only empty day, empty index, explicit date)')
