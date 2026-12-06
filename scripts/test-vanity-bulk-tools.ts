// scripts/test-vanity-bulk-tools.ts — Offline tests for bulk parser, lossless text export, 500-cap append, filtered multi-select actions, and disabled compilation
import {
  appendBulkParsedPatterns, bulkDeleteSelectedPatterns, bulkDuplicateSelectedPatterns,
  bulkMoveSelectedToGroup, bulkSetSelectedDisabled, toggleSelectFilteredRows,
} from '@/lib/vanity-bulk-actions'
import { exportVanityPatternsToText, parseBulkPatternLines } from '@/lib/vanity-bulk-parser'
import { compileVanityConfig } from '@/lib/vanity-compile'
import { DEFAULT_PATTERN_FILTER_STATE, filterPatternRows } from '@/lib/vanity-pattern-list-helpers'
import { MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '@/lib/vanity-rules'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`Assertion failed: ${msg}`)
}

const main = (): void => {
  // Case 1: Parse all supported modes with labels, :cs/[cs], and [disabled]/[off]
  const sampleText = [
    '0xdead #Treasury',
    'cafe',
    'suffix:beef:cs #Checksum End',
    'both:cafe..babe | Dual Ends [disabled]',
    'contains:1337 #Lucky',
    'repeat-start:0x5',
    'repeat-anywhere:anyx6 [off]',
    'mirror:abcd [cs]',
    'mirror:free(4)',
    'same-ends:cafe',
    'fixed-positions:0:a,39:f #Corners',
    'multi-substring-and:dead+beef #Multi',
    'char-count:exact:a:5,f:2',
    'palindrome-anywhere:min:7',
  ].join('\n')
  const parsed = parseBulkPatternLines(sampleText)
  assert(parsed.totalNonEmptyLines === 14, `expected 14 lines, got ${parsed.totalNonEmptyLines}`)
  assert(parsed.invalidLines.length === 0, `unexpected invalid lines: ${JSON.stringify(parsed.invalidLines)}`)
  assert(parsed.validEntries.length === 14, `expected 14 valid entries, got ${parsed.validEntries.length}`)
  assert(parsed.validEntries[0].pattern.mode === 'prefix' && parsed.validEntries[0].pattern.prefix === 'dead' && parsed.validEntries[0].pattern.label === 'Treasury', 'row 0 check')
  assert(parsed.validEntries[2].pattern.caseSensitive === true && parsed.validEntries[2].pattern.suffix === 'beef', 'row 2 check')
  assert(parsed.validEntries[3].pattern.disabled === true && parsed.validEntries[3].pattern.label === 'Dual Ends', 'row 3 check')
  assert(parsed.validEntries[6].pattern.disabled === true && parsed.validEntries[6].pattern.freeChars === true && parsed.validEntries[6].pattern.length === 6, 'row 6 check')
  assert(parsed.validEntries[7].pattern.caseSensitive === true && parsed.validEntries[8].pattern.freeChars === true && parsed.validEntries[8].pattern.length === 4, 'mirror fixed/free check')
  assert(parsed.validEntries[10].pattern.fixedPositions?.[0] === 'a' && parsed.validEntries[10].pattern.fixedPositions?.[39] === 'f', 'fixed-positions check')
  assert(parsed.validEntries[11].pattern.substrings?.length === 2, 'multi-and check')
  assert(parsed.validEntries[12].pattern.charCountComparator === 'exact' && parsed.validEntries[12].pattern.charCounts?.length === 2, 'char-count check')
  assert(parsed.validEntries[13].pattern.palindromeLengthMode === 'min' && parsed.validEntries[13].pattern.length === 7, 'palindrome check')
  console.log('PASS case 1: bulk parser supports all modes, bare hex, labels, case-sensitive flags, and disabled markers')

  // Case 2: Blank/comment skipping + 1-based line numbers + invalid line diagnostics
  const mixedText = [
    '// Header comment',
    '',
    'prefix:zzzz',
    '; Second comment',
    'unknownmode:dead',
    'both:cafe',
    'repeat-start:0x2',
    '0xbeef #ValidLine8',
    'palindrome-anywhere:6',
  ].join('\n')
  const mixedRes = parseBulkPatternLines(mixedText)
  assert(mixedRes.totalNonEmptyLines === 6, `expected 6 non-empty non-comment lines, got ${mixedRes.totalNonEmptyLines}`)
  assert(mixedRes.validEntries.length === 1 && mixedRes.validEntries[0].lineNumber === 8, `expected valid entry at line 8, got ${JSON.stringify(mixedRes.validEntries)}`)
  assert(mixedRes.invalidLines.length === 5, `expected 5 invalid lines, got ${mixedRes.invalidLines.length}`)
  assert(mixedRes.invalidLines.map((x) => x.lineNumber).join(',') === '3,5,6,7,9', `unexpected invalid line numbers: ${mixedRes.invalidLines.map((x) => x.lineNumber).join(',')}`)
  console.log('PASS case 2: parser skips blanks/comments, tracks exact 1-based line numbers, and rejects invalid syntax with reasons')

  // Case 3: Export to text round-trips cleanly back through parseBulkPatternLines
  const exportedText = exportVanityPatternsToText(parsed.validEntries.map((e) => e.pattern))
  const reparsed = parseBulkPatternLines(exportedText)
  assert(reparsed.invalidLines.length === 0 && reparsed.validEntries.length === parsed.validEntries.length, 'export round-trip valid count mismatch')
  assert(reparsed.validEntries.every((e, i) => (
    e.pattern.mode === parsed.validEntries[i].pattern.mode &&
    Boolean(e.pattern.disabled) === Boolean(parsed.validEntries[i].pattern.disabled) &&
    Boolean(e.pattern.caseSensitive) === Boolean(parsed.validEntries[i].pattern.caseSensitive) &&
    (e.pattern.label ?? '') === (parsed.validEntries[i].pattern.label ?? '')
  )), 'export round-trip metadata mismatch')
  console.log('PASS case 3: exportVanityPatternsToText losslessly round-trips all modes and flags through parseBulkPatternLines')

  // Case 4: appendBulkParsedPatterns enforces MAX_VANITY_PATTERNS = 500
  const seed497: VanityPatternInput[] = Array.from({ length: 497 }, (_, i) => ({
    id: `existing-${i}`,
    mode: 'prefix',
    prefix: 'dead',
    suffix: '',
  }))
  const appendRes = appendBulkParsedPatterns(seed497, parsed.validEntries.slice(0, 6).map((e) => e.pattern))
  assert(appendRes.nextPatterns.length === MAX_VANITY_PATTERNS, `expected 500, got ${appendRes.nextPatterns.length}`)
  assert(appendRes.addedCount === 3 && appendRes.skippedOverCap === 3, `expected added=3 skipped=3, got ${JSON.stringify(appendRes)}`)
  console.log('PASS case 4: appendBulkParsedPatterns adds valid patterns up to the 500 cap and counts skipped overflow')

  // Case 5: Filtered select-all applies only to filtered view + bulk delete
  const mixedRows: VanityPatternInput[] = [
    { id: 'r1', mode: 'prefix', prefix: 'dead', suffix: '', targetGroupId: 'g1', targetGroupLabel: 'Core' },
    { id: 'r2', mode: 'suffix', suffix: 'beef', prefix: '' },
    { id: 'r3', mode: 'prefix', prefix: 'cafe', suffix: '' },
    { id: 'r4', mode: 'suffix', suffix: 'f00d', prefix: '', targetGroupId: 'g1', targetGroupLabel: 'Core' },
  ]
  const baseGroups: VanityTargetGroup[] = [{ id: 'g1', label: 'Core', mode: 'and-all', minRules: 2, enforcement: 'worker' }]
  const prefixFiltered = filterPatternRows(mixedRows, baseGroups, { ...DEFAULT_PATTERN_FILTER_STATE, mode: 'prefix' })
  const selAfterPre = toggleSelectFilteredRows(new Set(['r2']), prefixFiltered.items)
  assert(selAfterPre.has('r1') && selAfterPre.has('r3') && selAfterPre.has('r2') && !selAfterPre.has('r4'), 'filtered select-all merged cleanly')
  const selAfterUntoggle = toggleSelectFilteredRows(selAfterPre, prefixFiltered.items)
  assert(!selAfterUntoggle.has('r1') && !selAfterUntoggle.has('r3') && selAfterUntoggle.has('r2'), 'filtered deselect preserved off-filter r2')
  const delRes = bulkDeleteSelectedPatterns(mixedRows, new Set(['r1', 'r3']))
  assert(delRes.deletedCount === 2 && delRes.nextPatterns.map((p) => p.id).join(',') === 'r2,r4', 'bulk delete mismatch')
  console.log('PASS case 5: select-all toggles only the active filtered rows and bulkDeleteSelectedPatterns deletes exact selection')

  // Case 6: bulkDuplicateSelectedPatterns respects 500 cap
  const base498: VanityPatternInput[] = Array.from({ length: 498 }, (_, i) => ({
    id: `p-${i}`,
    mode: 'prefix',
    prefix: '1234',
    suffix: '',
  }))
  const dupRes = bulkDuplicateSelectedPatterns(base498, new Set(['p-0', 'p-1', 'p-2', 'p-3']))
  assert(dupRes.nextPatterns.length === 500 && dupRes.duplicatedCount === 2 && dupRes.skippedOverCap === 2, `dup cap mismatch: ${dupRes.duplicatedCount}/${dupRes.skippedOverCap}`)
  console.log('PASS case 6: bulkDuplicateSelectedPatterns duplicates selected rows in place and stops at 500')

  // Case 7: bulkMoveSelectedToGroup handles existing, standalone, and __new__
  const movedExisting = bulkMoveSelectedToGroup(mixedRows, baseGroups, new Set(['r2']), 'g1')
  assert(movedExisting.movedCount === 1 && movedExisting.nextPatterns[1].targetGroupId === 'g1', 'move to g1 failed')
  const movedStandalone = bulkMoveSelectedToGroup(movedExisting.nextPatterns, movedExisting.nextGroups, new Set(['r1', 'r2']), '')
  assert(movedStandalone.movedCount === 2 && !movedStandalone.nextPatterns[0].targetGroupId && !movedStandalone.nextPatterns[1].targetGroupId, 'move to standalone failed')
  const movedNew = bulkMoveSelectedToGroup(movedStandalone.nextPatterns, movedStandalone.nextGroups, new Set(['r3']), '__new__')
  assert(movedNew.movedCount === 1 && movedNew.nextGroups.length === 2 && movedNew.nextPatterns[2].targetGroupId === movedNew.nextGroups[1].id, 'move to __new__ failed')
  console.log('PASS case 7: bulkMoveSelectedToGroup moves rows to existing group, standalone, and newly created group')

  // Case 8: bulkSetSelectedDisabled + compileVanityConfig skip & all-disabled error
  const disOne = bulkSetSelectedDisabled(mixedRows, new Set(['r1']), true)
  assert(disOne.updatedCount === 1 && disOne.nextPatterns[0].disabled === true, 'disable single failed')
  const compiledPartial = compileVanityConfig({ patterns: disOne.nextPatterns, targetGroups: baseGroups })
  assert(compiledPartial.valid && compiledPartial.compiledPatterns.length === 3 && !compiledPartial.compiledPatterns.some((c) => c.id === 'r1'), 'disabled row should be excluded from compiled patterns')
  const disAll = bulkSetSelectedDisabled(disOne.nextPatterns, new Set(['r1', 'r2', 'r3', 'r4']), true)
  const compiledNone = compileVanityConfig({ patterns: disAll.nextPatterns, targetGroups: baseGroups })
  assert(!compiledNone.valid && compiledNone.error === 'Enable at least 1 pattern row to start.', `expected all-disabled error, got: ${compiledNone.error}`)
  const reEnabled = bulkSetSelectedDisabled(disAll.nextPatterns, new Set(['r1']), false)
  assert(reEnabled.updatedCount === 1 && reEnabled.nextPatterns[0].disabled === undefined, 're-enable failed')
  console.log('PASS case 8: bulkSetSelectedDisabled toggles row state and compileVanityConfig skips disabled rows cleanly')
}

main()
