// scripts/test-site-auth.ts — Verification suite for Prompt 248 (SITE_PASSCODE, /api/auth, /api/auth/logout, middleware 401) and Prompt 249 (one-time login links and reuse rejection)
import { randomBytes } from 'crypto'
import { NextRequest } from 'next/server'
import { GET as authGet, POST as authPost } from '../app/api/auth/route'
import { POST as logoutPost } from '../app/api/auth/logout/route'
import {
  getOneTimeTokensCollection,
  getSessionsCollection,
  hashSessionToken,
  SESSION_COOKIE_NAME,
} from '../lib/auth/session'
import { getMongoClient } from '../lib/db/mongo'
import { middleware } from '../middleware'
import { generateOneTimeLoginLink } from './make-login-link'

const assert = (condition: unknown, message: string): void => {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`)
  }
}

async function main(): Promise<void> {
  // Ephemeral test-only credentials (never printed)
  const testPasscode = `ephemeral-pass-${randomBytes(8).toString('hex')}`
  const testLinkSecret = `ephemeral-secret-${randomBytes(16).toString('hex')}`
  process.env.SITE_PASSCODE = testPasscode
  process.env.LOGIN_LINK_SECRET = testLinkSecret

  console.log('=== 1. 401 Test Without Session Cookie (Middleware & Live Server) ===')
  // 1a. Live HTTP GET /api/addresses without cookie
  const liveUnauthRes = await fetch('http://localhost:3000/api/addresses', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })
  const liveUnauthBody = (await liveUnauthRes.json()) as { error?: string }
  console.log(`Live GET /api/addresses (no cookie) -> status: ${liveUnauthRes.status}, body: ${JSON.stringify(liveUnauthBody)}`)
  assert(liveUnauthRes.status === 401, `Expected 401 on GET /api/addresses without cookie, got ${liveUnauthRes.status}`)

  // 1b. Live HTTP GET /wallets without cookie (should redirect 302 to /login)
  const livePageRes = await fetch('http://localhost:3000/wallets?chain=ethereum', {
    method: 'GET',
    redirect: 'manual',
  })
  const livePageLocation = livePageRes.headers.get('location') || ''
  console.log(`Live GET /wallets?chain=ethereum (no cookie) -> status: ${livePageRes.status}, location: ${livePageLocation}`)
  assert(livePageRes.status === 302 && livePageLocation.includes('/login'), 'Expected 302 redirect to /login for unauthenticated page')

  // 1c. Direct GET /api/auth without cookie
  const unauthVerifyReq = new NextRequest('http://localhost:3000/api/auth', { method: 'GET' })
  const unauthVerifyRes = await authGet(unauthVerifyReq)
  const unauthVerifyJson = (await unauthVerifyRes.json()) as { authenticated: boolean; error: string }
  console.log(`GET /api/auth (no cookie) -> status: ${unauthVerifyRes.status}, body: ${JSON.stringify(unauthVerifyJson)}`)
  assert(unauthVerifyRes.status === 401 && unauthVerifyJson.authenticated === false, 'Expected 401 from GET /api/auth without cookie')

  console.log('\n=== 2. POST /api/auth Passcode Login (timingSafeEqual + 30-day Cookie + sessions Collection) ===')
  // 2a. Wrong passcode of different length -> 401
  const wrongReq = new NextRequest('http://localhost:3000/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode: 'wrong-short' }),
  })
  const wrongRes = await authPost(wrongReq)
  console.log(`POST /api/auth (wrong passcode) -> status: ${wrongRes.status}`)
  assert(wrongRes.status === 401, 'Expected 401 for mismatched passcode')

  // 2b. Correct passcode -> 200 + Set-Cookie + MongoDB sessions entry
  const loginReq = new NextRequest('http://localhost:3000/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-agent': 'site-auth-test/1.0' },
    body: JSON.stringify({ passcode: testPasscode }),
  })
  const loginRes = await authPost(loginReq)
  const setCookieHeader = loginRes.headers.get('set-cookie') || ''
  const sessionCookie = loginRes.cookies.get(SESSION_COOKIE_NAME)?.value || ''
  const redactedCookieHeader = setCookieHeader.replace(/ledgerly_session=[0-9a-fA-F]+/, 'ledgerly_session=<REDACTED_64_HEX>')
  console.log(`POST /api/auth (valid passcode) -> status: ${loginRes.status}`)
  console.log(`Set-Cookie header -> ${redactedCookieHeader}`)
  assert(loginRes.status === 200, 'Expected 200 on valid passcode')
  assert(sessionCookie.length === 64, 'Expected 64-hex random session token in cookie')
  assert(/HttpOnly/i.test(setCookieHeader), 'Expected HttpOnly cookie attribute')
  assert(/SameSite=Strict/i.test(setCookieHeader), 'Expected SameSite=Strict cookie attribute')
  assert(/Max-Age=2592000/i.test(setCookieHeader), 'Expected 30-day Max-Age=2592000')

  const sessionsCol = await getSessionsCollection()
  const storedSession = await sessionsCol.findOne({ tokenHash: hashSessionToken(sessionCookie) })
  console.log(`MongoDB sessions entry found -> ${Boolean(storedSession)} (id: ${storedSession?.id})`)
  assert(Boolean(storedSession), 'Expected session record in MongoDB sessions collection')

  // 2c. Live authenticated request with session cookie succeeds
  const liveAuthedRes = await fetch('http://localhost:3000/api/auth', {
    method: 'GET',
    headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}` },
  })
  console.log(`Live GET /api/auth (with valid session cookie) -> status: ${liveAuthedRes.status}`)
  assert(liveAuthedRes.status === 200, 'Expected 200 on GET /api/auth with valid cookie')

  console.log('\n=== 3. POST /api/auth/logout (Clears Cookie & Revokes Session in DB) ===')
  const logoutReq = new NextRequest('http://localhost:3000/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}` },
  })
  const logoutRes = await logoutPost(logoutReq)
  const logoutCookieHeader = logoutRes.headers.get('set-cookie') || ''
  const afterLogoutDb = await sessionsCol.findOne({ tokenHash: hashSessionToken(sessionCookie) })
  console.log(`POST /api/auth/logout -> status: ${logoutRes.status}, Set-Cookie: ${logoutCookieHeader}`)
  console.log(`MongoDB sessions entry after logout -> ${afterLogoutDb === null ? 'deleted (null)' : 'still present'}`)
  assert(logoutRes.status === 200 && afterLogoutDb === null, 'Expected session record to be deleted on logout')

  const postLogoutCheck = await fetch('http://localhost:3000/api/addresses', {
    method: 'GET',
    headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}` },
  })
  console.log(`Live GET /api/addresses (with revoked session cookie) -> status: ${postLogoutCheck.status}`)
  assert(postLogoutCheck.status === 401, 'Expected 401 when using revoked session cookie')

  console.log('\n=== 4. One-Time Login Link Generation & Reuse Rejection Test ===')
  const generated = await generateOneTimeLoginLink({
    ttlMinutes: 10,
    baseUrl: 'http://localhost:3000',
    targetPath: '/vanity?autostart=1&delay=30',
    secret: testLinkSecret,
  })
  const ottCol = await getOneTimeTokensCollection()
  const initialTokenDoc = await ottCol.findOne({ nonce: generated.nonce })
  console.log(`Generated one_time_tokens doc -> nonce: ${generated.nonce}, used: ${initialTokenDoc?.used}, ttl: 10m`)
  assert(initialTokenDoc !== null && initialTokenDoc.used === false, 'Expected unused token in one_time_tokens')

  // 4a. Request /vanity?token=...&autostart=1&delay=30 -> middleware redirects to /login?token=...&next=%2Fvanity%3Fautostart%3D1%26delay%3D30
  const vanityWithTokenUrl = `http://localhost:3000/vanity?token=${encodeURIComponent(generated.token)}&autostart=1&delay=30`
  const step1Req = new NextRequest(vanityWithTokenUrl, { method: 'GET' })
  const step1Res = await middleware(step1Req)
  const step1Location = step1Res.headers.get('location') || ''
  console.log(`Step 1 GET /vanity?token=<REDACTED>&autostart=1&delay=30 -> status: ${step1Res.status}, location: ${step1Location.replace(generated.token, '<REDACTED_TOKEN>')}`)
  assert(step1Res.status === 302 && step1Location.includes('/login?'), 'Expected redirect to /login with token and next')

  // 4b. First redemption via POST /api/auth (as invoked by GET /login?token=...)
  const firstRedeemReq = new NextRequest('http://localhost:3000/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: generated.token }),
  })
  const firstRedeemRes = await authPost(firstRedeemReq)
  const firstRedeemData = (await firstRedeemRes.json()) as { ok: boolean; sessionToken?: string }
  const firstSessionCookie = firstRedeemRes.cookies.get(SESSION_COOKIE_NAME)?.value || ''
  const afterFirstUseDoc = await ottCol.findOne({ nonce: generated.nonce })
  console.log(`First token use -> status: ${firstRedeemRes.status}, ok: ${firstRedeemData.ok}, cookieSet: ${firstSessionCookie.length === 64}, one_time_tokens.used: ${afterFirstUseDoc?.used}`)
  assert(firstRedeemRes.status === 200 && firstRedeemData.ok === true, 'Expected first use of one-time token to succeed')
  assert(afterFirstUseDoc?.used === true, 'Expected one_time_tokens.used to be true after first use')

  // 4c. Second attempt (REUSE) of the exact same token -> MUST BE REJECTED
  const secondRedeemReq = new NextRequest('http://localhost:3000/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: generated.token }),
  })
  const secondRedeemRes = await authPost(secondRedeemReq)
  const secondRedeemData = (await secondRedeemRes.json()) as { ok: boolean; error?: string }
  const secondSessionCookie = secondRedeemRes.cookies.get(SESSION_COOKIE_NAME)?.value
  console.log(`Second token use (REUSE) -> status: ${secondRedeemRes.status}, body: ${JSON.stringify(secondRedeemData)}, cookieSet: ${Boolean(secondSessionCookie)}`)
  assert(secondRedeemRes.status === 401 && secondRedeemData.ok === false, 'Expected second use of same token to be rejected with 401')
  assert(secondRedeemData.error === 'One-time login link has already been used', 'Expected already-used error message')
  assert(!secondSessionCookie, 'Expected no session cookie on rejected token reuse')

  // Cleanup test records
  await sessionsCol.deleteOne({ tokenHash: hashSessionToken(firstSessionCookie) })
  await ottCol.deleteOne({ nonce: generated.nonce })
  const client = await getMongoClient()
  await client.close()
  console.log('\nALL SITE AUTH & ONE-TIME LOGIN LINK TESTS PASSED')
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
