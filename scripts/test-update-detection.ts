// scripts/test-update-detection.ts — Offline verification of build ID comparison, 10m visibility throttle, reload safety guard, and no-timer / no-DB constraints
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  getRuntimeGuardSnapshot,
  resetRuntimeGuardForTest,
  setQueuedSavesCount,
  setVanityRunActive,
  subscribeRuntimeGuard,
} from '../lib/app-runtime-guard'
import {
  UPDATE_CHECK_THROTTLE_MS,
  compareBuildVersions,
  evaluateReloadSafety,
  formatNewVersionBannerText,
  parseVersionApiPayload,
  shouldCheckOnVisibilityChange,
} from '../lib/update-detection'

const pass = (label: string): void => {
  console.log(`PASS ${label}`)
}

const run = (): void => {
  assert.equal(UPDATE_CHECK_THROTTLE_MS, 600_000)

  // 1. Parse /api/version payload safely
  const validRemote = parseVersionApiPayload({
    version: 'v0.2.0',
    sha: 'A1B2C3D4E5',
    buildId: '0.2.0-a1b2c3d-20261208T120000Z',
    buildTime: '2026-12-08T12:00:00.000Z',
  })
  assert.ok(validRemote !== null)
  assert.equal(validRemote.version, '0.2.0')
  assert.equal(validRemote.sha, 'a1b2c3d')
  assert.equal(parseVersionApiPayload({ version: '0.2.0' }), null)
  assert.equal(parseVersionApiPayload(null), null)
  pass('parse_version_api_payload_valid_and_invalid')

  // 2. Compare build IDs and format banner "New version available (vX · sha)"
  const sameCmp = compareBuildVersions('0.2.0-a1b2c3d-20261208T120000Z', validRemote)
  assert.equal(sameCmp.hasUpdate, false)
  assert.equal(sameCmp.bannerText, null)

  const diffCmp = compareBuildVersions('0.1.0-9999999-20261208T110000Z', validRemote)
  assert.equal(diffCmp.hasUpdate, true)
  assert.equal(diffCmp.bannerText, 'New version available (v0.2.0 · a1b2c3d)')
  assert.equal(formatNewVersionBannerText({ version: '0.2.0', sha: 'dev' }), 'New version available (v0.2.0 · dev)')

  assert.equal(compareBuildVersions('', validRemote).hasUpdate, false)
  assert.equal(compareBuildVersions('local-1', null).hasUpdate, false)
  pass('compare_build_versions_and_banner_formatting')

  // 3. Visibility change throttle: visible only, at most once every 10 minutes
  assert.equal(shouldCheckOnVisibilityChange({ visibilityState: 'hidden', lastCheckedAtMs: null, nowMs: 1_000_000 }), false)
  assert.equal(shouldCheckOnVisibilityChange({ visibilityState: 'visible', lastCheckedAtMs: null, nowMs: 1_000_000 }), true)
  assert.equal(
    shouldCheckOnVisibilityChange({ visibilityState: 'visible', lastCheckedAtMs: 1_000_000, nowMs: 1_599_999 }),
    false,
  )
  assert.equal(
    shouldCheckOnVisibilityChange({ visibilityState: 'visible', lastCheckedAtMs: 1_000_000, nowMs: 1_600_000 }),
    true,
  )
  pass('visibility_change_ten_minute_throttle')

  // 4. Reload safety decision covering idle, vanity running, queued saves, and both
  const safeRes = evaluateReloadSafety({ vanityRunActive: false, queuedSavesCount: 0 })
  assert.equal(safeRes.needsConfirmation, false)
  assert.equal(safeRes.reason, 'safe')
  assert.equal(safeRes.warningMessage, null)

  const runRes = evaluateReloadSafety({ vanityRunActive: true, queuedSavesCount: 0 })
  assert.equal(runRes.needsConfirmation, true)
  assert.equal(runRes.reason, 'vanity_running')
  assert.ok(runRes.warningMessage?.includes('unsaved in-memory results will be lost'))

  const queueRes = evaluateReloadSafety({ vanityRunActive: false, queuedSavesCount: 4 })
  assert.equal(queueRes.needsConfirmation, true)
  assert.equal(queueRes.reason, 'saves_queued')
  assert.ok(queueRes.warningMessage?.includes('unsaved in-memory results will be lost'))

  const bothRes = evaluateReloadSafety({ vanityRunActive: true, queuedSavesCount: 2 })
  assert.equal(bothRes.needsConfirmation, true)
  assert.equal(bothRes.reason, 'both')
  assert.ok(bothRes.warningMessage?.includes('unsaved in-memory results will be lost'))
  pass('reload_safety_warning_for_vanity_run_and_queued_saves')

  // 5. Runtime guard subscription & snapshot stability
  resetRuntimeGuardForTest()
  let notifications = 0
  const unsub = subscribeRuntimeGuard(() => {
    notifications += 1
  })
  const initialSnap = getRuntimeGuardSnapshot()
  assert.equal(initialSnap.vanityRunActive, false)
  assert.equal(initialSnap.queuedSavesCount, 0)
  assert.equal(getRuntimeGuardSnapshot(), initialSnap)

  setVanityRunActive('panel', true)
  setQueuedSavesCount('vanity-autosave', 3)
  const activeSnap = getRuntimeGuardSnapshot()
  assert.equal(activeSnap.vanityRunActive, true)
  assert.equal(activeSnap.queuedSavesCount, 3)
  assert.equal(notifications, 2)

  setVanityRunActive('panel', false)
  setQueuedSavesCount('vanity-autosave', 0)
  const clearedSnap = getRuntimeGuardSnapshot()
  assert.equal(clearedSnap.vanityRunActive, false)
  assert.equal(clearedSnap.queuedSavesCount, 0)
  unsub()
  resetRuntimeGuardForTest()
  pass('runtime_guard_store_updates_and_stable_snapshot')

  // 6. Static checks: no timers in hook, no Sheets/MongoDB calls, no-store fetch, amber Update + confirmation UI
  const root = process.cwd()
  const hookSrc = fs.readFileSync(path.join(root, 'hooks/use-update-detection.ts'), 'utf8')
  const popoverSrc = fs.readFileSync(path.join(root, 'components/layout/header-version-popover.tsx'), 'utf8')

  assert.ok(hookSrc.includes("fetch('/api/version'") && hookSrc.includes("cache: 'no-store'"))
  assert.ok(!hookSrc.includes('setInterval') && !hookSrc.includes('setTimeout'))
  assert.ok(!hookSrc.includes('mongodb') && !hookSrc.includes('sheets'))
  assert.ok(popoverSrc.includes('bg-amber-400') && popoverSrc.includes("'Update'") && popoverSrc.includes('Reload anyway'))
  pass('static_no_timers_no_db_no_store_and_confirmation_ui')
}

run()
