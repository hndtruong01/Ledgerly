// scripts/test-fail-closed-auth.ts — Verify fail-closed auth (503 unset SITE_PASSCODE, 401 missing/invalid/revoked, 200 valid session, owner legacy visibility)
import assert from 'assert'
import { randomBytes } from 'crypto'
import { NextRequest } from 'next/server'
import { GET as authGet, POST as authPost } from '../app/api/auth/route'
import { POST as logoutPost } from '../app/api/auth/logout/route'
import { GET as sessionGet } from '../app/api/auth/session/route'
import { POST as bulkDeletePost } from '../app/api/addresses/bulk-delete/route'
import { GET as listsGet } from '../app/api/lists/route'
import { GET as recoverHistoryGet } from '../app/api/recover/history/route'
import { POST as secretsBatchPost } from '../app/api/secrets/batch/route'
import { GET as secretsStatusGet } from '../app/api/secrets/status/route'
import { GET as settingsGet, PUT as settingsPut } from '../app/api/settings/route'
import { GET as vanityMatchesGet } from '../app/api/vanity/matches/route'
import { POST as vanityPlansPost } from '../app/api/vanity/plans/route'
import { GET as vanityPresetsGet } from '../app/api/vanity/presets/route'
import { GET as vanityRunsGet } from '../app/api/vanity/runs/route'
import { GET as wordlistProgressGet } from '../app/api/wordlist/progress/route'
import { authenticateSecretRoute } from '../lib/auth/secret-auth'
import { SESSION_COOKIE_NAME, SITE_OWNER_USER_ID } from '../lib/auth/session'
import { requirePlanRouteSession } from '../lib/db/vanity-plans-db'
import { buildVanityPresetUserScope, resolveVanityPresetUserScope } from '../lib/vanity-preset-db-helpers'
import { middleware } from '../middleware'

const ORIGIN = 'http://localhost:3000'
const makeReq = (path: string, method = 'GET', headers: Record<string, string> = {}, body?: string): NextRequest =>
  new NextRequest(`${ORIGIN}${path}`, { method, headers, ...(body ? { body } : {}) })

const checkStatuses = async (
  label: string,
  expected: number,
  cases: Array<[string, () => Promise<Response>]>,
): Promise<void> => {
  console.log(`\n=== ${label} (expect ${expected}) ===`)
  for (const [name, run] of cases) {
    const res = await run()
    console.log(`${name} -> ${res.status}`)
    assert.strictEqual(res.status, expected, `${name} expected ${expected}, got ${res.status}`)
  }
}

const main = async (): Promise<void> => {
  const prevPasscode = process.env.SITE_PASSCODE
  const testPasscode = `ephemeral-fc-${randomBytes(8).toString('hex')}`

  try {
    // 1. SITE_PASSCODE unset -> 503 everywhere
    delete process.env.SITE_PASSCODE
    const unauth = (): NextRequest => makeReq('/api/test')
    const unauthPost = (p: string): NextRequest =>
      makeReq(p, 'POST', { 'content-type': 'application/json' }, '{}')

    await checkStatuses('1. SITE_PASSCODE unset', 503, [
      ['authenticateSecretRoute', async () => { const r = await authenticateSecretRoute(unauth()); assert.strictEqual(r.success, false); return r.response }],
      ['GET /api/auth', () => authGet(makeReq('/api/auth'))],
      ['POST /api/auth', () => authPost(makeReq('/api/auth', 'POST', { 'content-type': 'application/json' }, JSON.stringify({ passcode: 'any' })))],
      ['GET /api/auth/session', () => sessionGet(makeReq('/api/auth/session'))],
      ['GET /api/secrets/status', () => secretsStatusGet(makeReq('/api/secrets/status'))],
      ['POST /api/secrets/batch', () => secretsBatchPost(unauthPost('/api/secrets/batch'))],
      ['POST /api/addresses/bulk-delete', () => bulkDeletePost(unauthPost('/api/addresses/bulk-delete'))],
      ['GET /api/settings', () => settingsGet(makeReq('/api/settings'))],
      ['PUT /api/settings', () => settingsPut(makeReq('/api/settings', 'PUT', { 'content-type': 'application/json' }, '{}'))],
      ['GET /api/lists', () => listsGet(makeReq('/api/lists'))],
      ['GET /api/vanity/presets', () => vanityPresetsGet(makeReq('/api/vanity/presets'))],
      ['POST /api/vanity/plans', () => vanityPlansPost(unauthPost('/api/vanity/plans'))],
      ['GET /api/recover/history', () => recoverHistoryGet(makeReq('/api/recover/history'))],
      ['GET /api/vanity/runs', () => vanityRunsGet(makeReq('/api/vanity/runs'))],
      ['GET /api/vanity/matches', () => vanityMatchesGet(makeReq('/api/vanity/matches'))],
      ['GET /api/wordlist/progress', () => wordlistProgressGet(makeReq('/api/wordlist/progress'))],
      ['requirePlanRouteSession', async () => { const r = await requirePlanRouteSession(unauth()); assert.strictEqual(r.ok, false); return r.response }],
      ['middleware /api/addresses', () => middleware(makeReq('/api/addresses'))],
    ])
    const mwPageUnset = await middleware(makeReq('/wallets'))
    console.log(`middleware /wallets (unset SITE_PASSCODE) -> ${mwPageUnset.status} (${mwPageUnset.headers.get('location')})`)
    assert.strictEqual(mwPageUnset.status, 302)
    assert.strictEqual(await resolveVanityPresetUserScope(makeReq('/api/vanity/presets', 'GET', { 'x-user-id': 'spoof', cookie: 'ledgerly_user=spoof' })), null)

    // 2. SITE_PASSCODE set, missing/invalid credentials -> 401
    process.env.SITE_PASSCODE = testPasscode
    const fakeToken = '0'.repeat(64)
    const badCookie = { cookie: `${SESSION_COOKIE_NAME}=${fakeToken}` }
    const badBearer = { authorization: `Bearer ${fakeToken}` }

    await checkStatuses('2. Missing/invalid session or Bearer', 401, [
      ['authenticateSecretRoute (no creds)', async () => { const r = await authenticateSecretRoute(unauth()); assert.strictEqual(r.success, false); return r.response }],
      ['authenticateSecretRoute (bad cookie)', async () => { const r = await authenticateSecretRoute(makeReq('/api/test', 'GET', badCookie)); assert.strictEqual(r.success, false); return r.response }],
      ['authenticateSecretRoute (bad bearer)', async () => { const r = await authenticateSecretRoute(makeReq('/api/test', 'GET', badBearer)); assert.strictEqual(r.success, false); return r.response }],
      ['GET /api/auth (no creds)', () => authGet(makeReq('/api/auth'))],
      ['GET /api/auth/session (no creds)', async () => { const r = await sessionGet(makeReq('/api/auth/session')); assert.strictEqual(r.headers.get('set-cookie'), null, 'Must never auto-create session cookie'); return r }],
      ['GET /api/secrets/status', () => secretsStatusGet(makeReq('/api/secrets/status', 'GET', badCookie))],
      ['POST /api/secrets/batch', () => secretsBatchPost(makeReq('/api/secrets/batch', 'POST', { ...badCookie, 'content-type': 'application/json' }, '{}'))],
      ['POST /api/addresses/bulk-delete', () => bulkDeletePost(makeReq('/api/addresses/bulk-delete', 'POST', { ...badCookie, 'content-type': 'application/json' }, '{}'))],
      ['GET /api/settings', () => settingsGet(makeReq('/api/settings', 'GET', badCookie))],
      ['PUT /api/settings', () => settingsPut(makeReq('/api/settings', 'PUT', { ...badCookie, 'content-type': 'application/json' }, '{}'))],
      ['GET /api/lists', () => listsGet(makeReq('/api/lists', 'GET', badCookie))],
      ['GET /api/vanity/presets', () => vanityPresetsGet(makeReq('/api/vanity/presets', 'GET', badCookie))],
      ['POST /api/vanity/plans', () => vanityPlansPost(makeReq('/api/vanity/plans', 'POST', { ...badCookie, 'content-type': 'application/json' }, '{}'))],
      ['GET /api/recover/history', () => recoverHistoryGet(makeReq('/api/recover/history', 'GET', badCookie))],
      ['GET /api/vanity/runs', () => vanityRunsGet(makeReq('/api/vanity/runs', 'GET', badCookie))],
      ['GET /api/vanity/matches', () => vanityMatchesGet(makeReq('/api/vanity/matches', 'GET', badCookie))],
      ['GET /api/wordlist/progress', () => wordlistProgressGet(makeReq('/api/wordlist/progress', 'GET', badCookie))],
      ['requirePlanRouteSession (bad cookie)', async () => { const r = await requirePlanRouteSession(makeReq('/api/vanity/plans', 'GET', badCookie)); assert.strictEqual(r.ok, false); return r.response }],
      ['middleware /api/addresses (no cookie)', () => middleware(makeReq('/api/addresses'))],
    ])
    const mwHealth = await middleware(makeReq('/api/health'))
    const mwVersion = await middleware(makeReq('/api/version'))
    console.log(`middleware /api/health -> ${mwHealth.status}, /api/version -> ${mwVersion.status}`)
    assert.strictEqual(mwHealth.status, 200)
    assert.strictEqual(mwVersion.status, 200)

    // 3. Valid login -> 200 & existing site-owner visibility preserved
    console.log('\n=== 3. Valid login (expect 200) ===')
    const loginRes = await authPost(makeReq('/api/auth', 'POST', { 'content-type': 'application/json' }, JSON.stringify({ passcode: testPasscode })))
    const token = loginRes.cookies.get(SESSION_COOKIE_NAME)?.value ?? ''
    console.log(`POST /api/auth (valid passcode) -> ${loginRes.status}, tokenLen=${token.length}`)
    assert.strictEqual(loginRes.status, 200)
    assert.strictEqual(token.length, 64)

    const okCookie = { cookie: `${SESSION_COOKIE_NAME}=${token}` }
    const okBearer = { authorization: `Bearer ${token}` }

    const authGetRes = await authGet(makeReq('/api/auth', 'GET', okCookie))
    const sessionGetRes = await sessionGet(makeReq('/api/auth/session', 'GET', okCookie))
    const authCtxCookie = await authenticateSecretRoute(makeReq('/api/test', 'GET', okCookie))
    const authCtxBearer = await authenticateSecretRoute(makeReq('/api/test', 'GET', okBearer))
    const planAuth = await requirePlanRouteSession(makeReq('/api/vanity/plans', 'GET', okCookie))
    const ownerScope = buildVanityPresetUserScope(makeReq('/api/vanity/presets', 'GET', okCookie), SITE_OWNER_USER_ID)
    const nonOwnerScope = buildVanityPresetUserScope(makeReq('/api/vanity/presets', 'GET', okCookie), 'other-user')

    console.log(`GET /api/auth -> ${authGetRes.status}, GET /api/auth/session -> ${sessionGetRes.status}`)
    console.log(`authenticateSecretRoute cookie=${authCtxCookie.success}, bearer=${authCtxBearer.success}, userId=${authCtxCookie.success ? authCtxCookie.ctx.userId : 'none'}`)
    console.log(`ownerScope.readUserIds includes site-owner=${ownerScope.readUserIds.includes(SITE_OWNER_USER_ID)}, global=${ownerScope.readUserIds.includes('global')}`)
    console.log(`nonOwnerScope.readUserIds includes site-owner=${nonOwnerScope.readUserIds.includes(SITE_OWNER_USER_ID)}`)

    assert.strictEqual(authGetRes.status, 200)
    assert.strictEqual(sessionGetRes.status, 200)
    assert.strictEqual(authCtxCookie.success, true)
    assert.strictEqual(authCtxCookie.ctx.userId, SITE_OWNER_USER_ID)
    assert.strictEqual(authCtxBearer.success, true)
    assert.strictEqual(planAuth.ok, true)
    assert.strictEqual(ownerScope.readUserIds.includes(SITE_OWNER_USER_ID), true)
    assert.strictEqual(ownerScope.readUserIds.includes('global'), true)
    assert.strictEqual(nonOwnerScope.readUserIds.includes(SITE_OWNER_USER_ID), false)

    // 4. Logout revokes session -> 401
    const logoutRes = await logoutPost(makeReq('/api/auth/logout', 'POST', okCookie))
    const afterLogout = await sessionGet(makeReq('/api/auth/session', 'GET', okCookie))
    console.log(`POST /api/auth/logout -> ${logoutRes.status}, GET /api/auth/session after logout -> ${afterLogout.status}`)
    assert.strictEqual(logoutRes.status, 200)
    assert.strictEqual(afterLogout.status, 401)

    console.log('\nALL FAIL-CLOSED AUTH CHECKS PASSED')
  } finally {
    if (prevPasscode === undefined) delete process.env.SITE_PASSCODE
    else process.env.SITE_PASSCODE = prevPasscode
  }
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
