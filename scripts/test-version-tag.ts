// scripts/test-version-tag.ts — Tests for version-tag helpers, /api/version payload, no-store header, and compact header placement
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  deriveBuildId,
  deriveBuildVersionInfo,
  deriveShortCommitSha,
  formatBuildTimeVietnam,
  formatVersionCopyText,
  formatVersionTagLabel,
  getClientBuildVersionInfo,
} from '../lib/app-version'
import { GET } from '../app/api/version/route'

const pass = (label: string): void => {
  console.log(`PASS ${label}`)
}

const run = async (): Promise<void> => {
  // 1. Short commit SHA derivation & local dev fallback
  assert.equal(deriveShortCommitSha(undefined), 'dev')
  assert.equal(deriveShortCommitSha('  '), 'dev')
  assert.equal(deriveShortCommitSha('ABCDEF1234567890'), 'abcdef1')
  pass('short_commit_sha_derivation_and_dev_fallback')

  // 2. Tag label formatting (always "v<version>" when version is set, including local dev builds; "dev" only if missing)
  assert.equal(formatVersionTagLabel({ version: '0.1.0', sha: 'abcdef1' }), 'v0.1.0')
  assert.equal(formatVersionTagLabel({ version: 'v0.1.0', sha: 'abcdef1' }), 'v0.1.0')
  assert.equal(formatVersionTagLabel({ version: '0.1.0', sha: 'dev' }), 'v0.1.0')
  assert.equal(formatVersionTagLabel({ version: '', sha: 'abcdef1' }), 'dev')
  pass('version_tag_label_always_shows_v_version')

  // 3. Build ID + Vietnam time formatting + Copy text
  const info = deriveBuildVersionInfo({
    version: '0.1.0',
    commitSha: '9f8e7d6c5b4a3210',
    buildTime: '2026-12-08T17:05:09.000Z',
  })
  assert.equal(info.version, '0.1.0')
  assert.equal(info.sha, '9f8e7d6')
  assert.equal(info.buildTime, '2026-12-08T17:05:09.000Z')
  assert.equal(info.buildId, deriveBuildId({ version: '0.1.0', sha: '9f8e7d6', buildTime: '2026-12-08T17:05:09.000Z' }))
  assert.equal(formatBuildTimeVietnam(info.buildTime), '09/12/2026 00:05:09 (UTC+7)')
  assert.equal(formatBuildTimeVietnam(''), '—')
  const copyText = formatVersionCopyText(info)
  assert.ok(copyText.includes('v0.1.0') && copyText.includes('9f8e7d6') && copyText.includes('09/12/2026 00:05:09 (UTC+7)'))
  pass('build_id_vietnam_time_and_copy_text_formatting')

  // 4. GET /api/version returns ONLY version, sha, buildId, buildTime with no-store and no secrets/env dumps
  const prev = {
    NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION,
    NEXT_PUBLIC_GIT_SHA: process.env.NEXT_PUBLIC_GIT_SHA,
    NEXT_PUBLIC_BUILD_ID: process.env.NEXT_PUBLIC_BUILD_ID,
    NEXT_PUBLIC_BUILD_TIME: process.env.NEXT_PUBLIC_BUILD_TIME,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
  }
  try {
    delete process.env.NEXT_PUBLIC_APP_VERSION
    delete process.env.NEXT_PUBLIC_GIT_SHA
    delete process.env.NEXT_PUBLIC_BUILD_ID
    delete process.env.NEXT_PUBLIC_BUILD_TIME
    delete process.env.VERCEL_GIT_COMMIT_SHA

    const rawPkg: unknown = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'))
    const pkgRec = rawPkg && typeof rawPkg === 'object' && !Array.isArray(rawPkg) ? Object.fromEntries(Object.entries(rawPkg)) : {}
    const pkgVersion = typeof pkgRec.version === 'string' ? pkgRec.version.trim() : '0.0.0'

    const localRes = await GET()
    assert.equal(localRes.status, 200)
    assert.ok((localRes.headers.get('cache-control') ?? '').includes('no-store'))
    const localJson: unknown = await localRes.json()
    assert.ok(localJson && typeof localJson === 'object' && !Array.isArray(localJson))
    const localRec = Object.fromEntries(Object.entries(localJson))
    assert.deepEqual(Object.keys(localRec).sort(), ['buildId', 'buildTime', 'sha', 'version'])
    assert.equal(localRec.version, pkgVersion)
    assert.equal(localRec.sha, 'dev')
    assert.equal(formatVersionTagLabel({ version: String(localRec.version), sha: String(localRec.sha) }), `v${pkgVersion}`)
    console.log(`API_VERSION_LOCAL=${JSON.stringify(localRec)}`)

    process.env.NEXT_PUBLIC_APP_VERSION = '0.1.0'
    process.env.NEXT_PUBLIC_GIT_SHA = '9f8e7d6'
    process.env.NEXT_PUBLIC_BUILD_TIME = '2026-12-08T11:30:00.000Z'
    process.env.NEXT_PUBLIC_BUILD_ID = '0.1.0-9f8e7d6-20261208T113000Z'
    const clientInfo = getClientBuildVersionInfo()
    assert.equal(clientInfo.buildId, '0.1.0-9f8e7d6-20261208T113000Z')
    assert.equal(formatVersionTagLabel(clientInfo), 'v0.1.0')
    const prodRes = await GET()
    const prodJson: unknown = await prodRes.json()
    console.log(`API_VERSION_PROD=${JSON.stringify(prodJson)}`)
    pass('api_version_only_4_fields_no_store_no_secrets')
  } finally {
    process.env.NEXT_PUBLIC_APP_VERSION = prev.NEXT_PUBLIC_APP_VERSION
    process.env.NEXT_PUBLIC_GIT_SHA = prev.NEXT_PUBLIC_GIT_SHA
    process.env.NEXT_PUBLIC_BUILD_ID = prev.NEXT_PUBLIC_BUILD_ID
    process.env.NEXT_PUBLIC_BUILD_TIME = prev.NEXT_PUBLIC_BUILD_TIME
    process.env.VERCEL_GIT_COMMIT_SHA = prev.VERCEL_GIT_COMMIT_SHA
  }

  // 5. Header placement & compact phone layout verification
  const root = process.cwd()
  const headerSrc = fs.readFileSync(path.join(root, 'components/layout/header.tsx'), 'utf8')
  const popoverSrc = fs.readFileSync(path.join(root, 'components/layout/header-version-popover.tsx'), 'utf8')
  const ledgerlyIdx = headerSrc.indexOf('Ledgerly\n')
  const tagIdx = headerSrc.indexOf('<HeaderVersionPopover />')
  const commandIdx = headerSrc.indexOf('<CommandPalette />')
  assert.ok(ledgerlyIdx > 0 && tagIdx > ledgerlyIdx && tagIdx < commandIdx)
  assert.ok(headerSrc.includes('min-w-0 shrink'))
  assert.ok(popoverSrc.includes('Check for updates') && popoverSrc.includes('Copy'))
  assert.ok(!popoverSrc.includes('dangerouslySetInnerHTML'))
  pass('header_wordmark_adjacent_compact_mobile_and_popover_controls')
}

void run()
