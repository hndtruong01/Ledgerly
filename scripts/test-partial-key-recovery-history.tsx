// scripts/test-partial-key-recovery-history.tsx — Offline unit + DOM tests for Key Recovery history, exact shard resume, template opt-in purge, and sync sanitization
import assert from 'node:assert/strict'
import React, { act } from 'react'
import { setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const SAMPLE_TEMPLATE = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'

const run = async (): Promise<void> => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const [
    { createRoot },
    pkr,
    { PartialKeyRecoveryResumeStrip },
    { PartialKeyRecoveryHistoryPanel },
  ] = await Promise.all([
    import('react-dom/client'),
    import('../lib/partial-key-recovery'),
    import('../components/vault/partial-key-recovery-resume-strip'),
    import('../components/vault/partial-key-recovery-history-panel'),
  ])

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)

  try {
    // Case 1: Exact BigInt shard checkpointing and overall nextStartIndex across complete & partial shards
    const cp = pkr.computeShardCheckpoints(BigInt(1000), 4, [BigInt(250), BigInt(310), BigInt(500), BigInt(999)])
    assert.equal(cp.shardRanges.length, 4)
    assert.equal(cp.shardRanges[0].isComplete, true)
    assert.equal(cp.shardRanges[0].remaining, '0')
    assert.equal(cp.shardRanges[1].isComplete, false)
    assert.equal(cp.shardRanges[1].nextStartIndex, '310')
    assert.equal(cp.shardRanges[1].remaining, '190')
    assert.equal(cp.overallNextStartIndex, '310')
    assert.equal(cp.evaluatedCount, BigInt(250 + 60 + 0 + 249))
    console.log('PASS case 1: exact per-shard offsets, remaining counts, and lowest unfinished nextStartIndex verified')

    // Case 2: Masked template preview never exposes known hex chars + forbidden fields stripped
    const parsed = pkr.parseKeyTemplate(SAMPLE_TEMPLATE, 'nibble')
    const preview = pkr.computeMaskedTemplatePreview(parsed)
    assert.equal(preview.includes('0123456789abcdef'), false)
    assert.ok(preview.includes('4 contiguous hex blanks at offset 60'))

    const sig = pkr.computeTemplateSignature(parsed.normalizedTemplate, 'nibble')
    const rawDirty = {
      id: 'run-clean-1',
      templateSignature: sig,
      maskedPreview: preview,
      granularity: 'nibble',
      engineMode: 'linear',
      status: 'paused',
      workerCount: 4,
      totalCombinations: '65536',
      shardRanges: cp.shardRanges,
      testedCount: 559,
      elapsedMs: 1200,
      matchCount: 0,
      rawTemplate: SAMPLE_TEMPLATE,
      template: SAMPLE_TEMPLATE,
      privateKey: '0xdeadbeef',
      createdAt: '2026-12-18T10:00:00.000+07:00',
      updatedAt: '2026-12-18T10:01:00.000+07:00',
    }
    const sanitized = pkr.sanitizeRecoveryHistoryRecord(rawDirty, 'synced')
    assert.ok(sanitized)
    const remotePayload = pkr.toRemoteSyncPayload(sanitized)
    assert.equal('rawTemplate' in remotePayload, false)
    assert.equal('template' in remotePayload, false)
    assert.equal('privateKey' in remotePayload, false)
    const stripped = pkr.stripForbiddenTemplateFields(rawDirty)
    assert.equal('rawTemplate' in stripped, false)
    assert.equal('privateKey' in stripped, false)
    console.log('PASS case 2: masked preview hides known key chars and server sync payload strips all forbidden template/key fields')

    // Case 3: Local template opt-in toggle OFF by default, saves when ON, purges immediately when OFF
    assert.equal(pkr.loadSaveTemplatesLocallyFlag(), false)
    pkr.saveLocalTemplate(sig, SAMPLE_TEMPLATE)
    assert.equal(pkr.getLocalTemplate(sig), null, 'Template must not save when opt-in toggle is OFF')
    pkr.setSaveTemplatesLocallyFlag(true)
    pkr.saveLocalTemplate(sig, SAMPLE_TEMPLATE)
    assert.equal(pkr.getLocalTemplate(sig), SAMPLE_TEMPLATE)
    pkr.setSaveTemplatesLocallyFlag(false)
    assert.equal(pkr.getLocalTemplate(sig), null, 'Disabling toggle must immediately purge stored templates')
    console.log('PASS case 3: local template opt-in toggle defaults OFF, caches locally when ON, and purges immediately on OFF')

    // Case 4: Merge precedence — union by id, furthest BigInt offset per shard always wins
    const recOlder = pkr.buildRecoveryHistoryRecord({
      id: 'merge-1', createdAt: '2026-12-18T10:00:00.000+07:00', parsed, templateSignature: sig,
      engineMode: 'linear', status: 'paused', workerCount: 2,
      shardOffsets: [BigInt(100), BigInt(33000)], testedCount: 332, elapsedMs: 500, matchCount: 0,
    })
    const recServerStaleOffset = {
      ...recOlder,
      status: 'paused' as const,
      shardRanges: pkr.computeShardCheckpoints(parsed.totalCombinations, 2, [BigInt(40), BigInt(32800)]).shardRanges,
      testedCount: 72,
      source: 'synced' as const,
      updatedAt: '2026-12-18T12:00:00.000+07:00',
    }
    const merged = pkr.mergeRecoveryHistory([recOlder], [recServerStaleOffset])
    assert.equal(merged.length, 1)
    assert.equal(merged[0].shardRanges[0].currentOffset, '100', 'Furthest local offset must never be rolled back by stale server offset')
    assert.equal(merged[0].shardRanges[1].currentOffset, '33000')
    assert.equal(merged[0].overallNextStartIndex, '100')
    assert.equal(merged[0].source, 'synced')
    console.log('PASS case 4: mergeRecoveryHistory preserves furthest valid BigInt offset per shard across local and remote snapshots')

    // Case 5: UI Resume Strip shows Next Start Index, cross-device paste prompt, and expandable shard drawer
    let resumedCalled = false
    let clearedId = ''
    await act(async () => {
      root.render(
        <PartialKeyRecoveryResumeStrip
          record={recOlder}
          awaitsTemplatePaste={true}
          templateSignatureMatches={false}
          disabled={false}
          onResumeNext={() => { resumedCalled = true }}
          onRestartZero={() => {}}
          onClearCheckpoint={(id) => { clearedId = id }}
        />,
      )
    })
    assert.ok(host.textContent?.includes('Next Start Index'))
    assert.ok(host.textContent?.includes('100'))
    assert.ok(host.textContent?.includes('locked to 2 shards'))
    assert.ok(host.textContent?.includes('Template not saved on this device'))
    const resumeBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Resume Next'))
    assert.ok(resumeBtn instanceof HTMLButtonElement && resumeBtn.disabled, 'Resume Next stays disabled until template signature matches')
    assert.equal(resumedCalled, false)
    const expandBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Inspect 2 shard offsets'))
    assert.ok(expandBtn instanceof HTMLButtonElement)
    await act(async () => { expandBtn.click() })
    assert.ok(host.textContent?.includes('Shard #1'))
    assert.ok(host.textContent?.includes('Next 33000'))
    const clearBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Clear Checkpoint'))
    assert.ok(clearBtn instanceof HTMLButtonElement)
    await act(async () => { clearBtn.click() })
    assert.equal(clearedId, 'merge-1')
    console.log('PASS case 5: Resume Strip displays exact nextStartIndex, cross-device prompt, expandable shard drawer, and clear action')

    // Case 6: History Panel toggle, filter tabs, search, offline indicator, and row actions
    const kangarooRec = pkr.buildRecoveryHistoryRecord({
      id: 'k-1', createdAt: '2026-12-18T11:00:00.000+07:00', parsed, templateSignature: sig,
      engineMode: 'kangaroo', status: 'finished', workerCount: 2, shardOffsets: [],
      testedCount: 2560, elapsedMs: 900, matchCount: 1,
      kangarooMeta: { expectedSteps: 512, dpCount: 18, lastRatePerSec: 2800 },
    })
    let toggledVal: boolean | null = null
    let deletedId = ''
    await act(async () => {
      root.render(
        <PartialKeyRecoveryHistoryPanel
          history={[recOlder, kangarooRec]}
          saveTemplatesLocally={false}
          syncState="offline"
          syncError="Sync offline · saved locally"
          isLoadingRemote={false}
          notice={null}
          disabled={false}
          onToggleSaveTemplates={(v) => { toggledVal = v }}
          onSyncNow={() => {}}
          onResumeRecord={() => {}}
          onLoadRerunRecord={() => {}}
          onDeleteRecord={(id) => { deletedId = id }}
          hasLocalTemplate={() => false}
        />,
      )
    })
    assert.ok(host.textContent?.includes('Sync offline · saved locally'))
    assert.ok(host.textContent?.includes('2,560 jumps · 18 DPs'))
    const checkbox = host.querySelector('input[type="checkbox"]')
    assert.ok(checkbox instanceof HTMLInputElement && !checkbox.checked)
    await act(async () => { checkbox.click() })
    assert.equal(toggledVal, true)

    const kTab = Array.from(host.querySelectorAll('button[role="tab"]')).find((b) => b.textContent?.trim() === 'Kangaroo')
    assert.ok(kTab instanceof HTMLButtonElement)
    await act(async () => { kTab.click() })
    assert.equal(host.textContent?.includes('merge-1'), false)
    assert.ok(host.textContent?.includes('Kangaroo'))

    const searchInput = host.querySelector('input[type="search"]')
    assert.ok(searchInput instanceof HTMLInputElement && searchInput.className.includes('text-base'))
    await act(async () => { triggerReactInputChange(searchInput, 'no-such-entry') })
    assert.ok(host.textContent?.includes('No runs match the current filter or search.'))
    await act(async () => { triggerReactInputChange(searchInput, '') })
    const delBtn = host.querySelector('button[aria-label="Delete run k-1"]')
    assert.ok(delBtn instanceof HTMLButtonElement)
    await act(async () => { delBtn.click() })
    assert.equal(deletedId, 'k-1')
    console.log('PASS case 6: History Panel renders offline state, opt-in warning toggle, filter tabs, search, Kangaroo metadata, and delete')

    // Case 7: Two-way sync upload detection (missing local-only, missing synced auto vs manual, ahead shard offset, identical)
    const localOnly = { ...recOlder, id: 'local-only-1', source: 'local' as const }
    const missingSynced = { ...recOlder, id: 'missing-synced-1', source: 'synced' as const }
    const aheadLocal = {
      ...recOlder,
      id: 'ahead-1',
      source: 'synced' as const,
      shardRanges: pkr.computeShardCheckpoints(parsed.totalCombinations, 2, [BigInt(250), BigInt(33000)]).shardRanges,
      testedCount: 482,
    }
    const remoteBehind = { ...recOlder, id: 'ahead-1', source: 'synced' as const }
    const autoPending = pkr.getRecordsNeedingRemoteSync([localOnly, missingSynced, aheadLocal], [remoteBehind], false)
    assert.deepEqual(
      autoPending.map((r) => r.id).sort(),
      ['ahead-1', 'local-only-1'],
      'Auto sync must upload local-only and ahead runs without resurrecting already-synced deletions',
    )
    const manualPending = pkr.getRecordsNeedingRemoteSync([localOnly, missingSynced, aheadLocal], [remoteBehind], true)
    assert.deepEqual(
      manualPending.map((r) => r.id).sort(),
      ['ahead-1', 'local-only-1', 'missing-synced-1'],
      'Manual Sync Now must push missing records even if previously flagged synced',
    )
    const upToDate = pkr.getRecordsNeedingRemoteSync([remoteBehind], [remoteBehind], true)
    assert.equal(upToDate.length, 0, 'Identical records must not trigger redundant uploads')
    console.log('PASS case 7: getRecordsNeedingRemoteSync detects local-only, ahead, and manual backfill records accurately')
  } finally {
    await act(async () => { root.unmount() })
    host.remove()
    dom.cleanup()
  }
}

void run()
