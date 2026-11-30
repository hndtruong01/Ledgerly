// scripts/test-preview-auth-cookie.ts — Integration test confirming session login & CSRF protection in AI Studio preview iframe vs production
import assert from 'assert'
import { randomBytes } from 'crypto'
import { NextRequest } from 'next/server'
import { GET as getAuth, POST as postAuth } from '@/app/api/auth/route'
import { GET as getSession } from '@/app/api/auth/session/route'
import { diagnoseCookieEnvironment } from '@/lib/auth/cookie-policy'

const PREVIEW_HOST = 'ais-dev-example000000000000-000000000000.asia-east1.run.app'
const PREVIEW_ORIGIN = `https://${PREVIEW_HOST}`
const PROD_ORIGIN = 'https://ledgerly.production.app'
const PROD_HOST = 'ledgerly.production.app'
const TEST_PASSCODE = `ephemeral-pass-${randomBytes(8).toString('hex')}`

const extractCookieToken = (setCookieHeader: string): string => {
  const match = setCookieHeader.match(/ledgerly_session=([0-9a-fA-F]{64})/)
  return match ? match[1] : ''
}

const runTests = async (): Promise<void> => {
  process.env.SITE_PASSCODE = TEST_PASSCODE

  console.log('=== 1. AI Studio Preview Iframe Login (HTTPS cross-site iframe) ===')
  const previewLoginReq = new NextRequest(`${PREVIEW_ORIGIN}/api/auth`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: PREVIEW_HOST,
      'x-forwarded-host': PREVIEW_HOST,
      'x-forwarded-proto': 'https',
      origin: PREVIEW_ORIGIN,
      referer: 'https://aistudio.google.com/',
    },
    body: JSON.stringify({ passcode: TEST_PASSCODE }),
  })

  const previewDiag = diagnoseCookieEnvironment(previewLoginReq)
  console.log('Preview Environment Diagnosis:', JSON.stringify(previewDiag))
  assert.strictEqual(previewDiag.isAiStudioPreview, true, 'Must detect AI Studio preview environment')
  assert.strictEqual(previewDiag.isHttps, true, 'Must detect HTTPS transport via x-forwarded-proto/origin')
  assert.strictEqual(previewDiag.cookieSameSite, 'none', 'Preview iframe cookie must use SameSite=none')
  assert.strictEqual(previewDiag.cookieSecure, true, 'Preview iframe cookie must enforce Secure=true')

  const previewLoginRes = await postAuth(previewLoginReq)
  const previewSetCookie = previewLoginRes.headers.get('set-cookie') ?? ''
  console.log('Preview POST /api/auth status:', previewLoginRes.status)
  console.log('Preview Set-Cookie header:', previewSetCookie)

  assert.strictEqual(previewLoginRes.status, 200, 'Preview login must return 200 OK')
  assert.ok(/SameSite=none/i.test(previewSetCookie), 'Preview Set-Cookie must contain SameSite=none')
  assert.ok(/;\s*Secure/i.test(previewSetCookie), 'Preview Set-Cookie must contain Secure')
  assert.ok(/;\s*HttpOnly/i.test(previewSetCookie), 'Preview Set-Cookie must contain HttpOnly')

  const previewToken = extractCookieToken(previewSetCookie)
  assert.strictEqual(previewToken.length, 64, 'Must issue 64-hex session token for preview login')

  const previewSessionReq = new NextRequest(`${PREVIEW_ORIGIN}/api/auth/session`, {
    method: 'GET',
    headers: {
      host: PREVIEW_HOST,
      cookie: `ledgerly_session=${previewToken}`,
    },
  })
  const previewSessionRes = await getSession(previewSessionReq)
  const previewSessionJson: unknown = await previewSessionRes.json()
  console.log('Preview GET /api/auth/session:', previewSessionRes.status, JSON.stringify(previewSessionJson))
  assert.strictEqual(previewSessionRes.status, 200, 'Preview session cookie must authenticate /api/auth/session')

  console.log('\n=== 2. Production Login (Standard top-level origin) ===')
  const prodLoginReq = new NextRequest(`${PROD_ORIGIN}/api/auth`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: PROD_HOST,
      'x-forwarded-host': PROD_HOST,
      'x-forwarded-proto': 'https',
      origin: PROD_ORIGIN,
      referer: `${PROD_ORIGIN}/login`,
    },
    body: JSON.stringify({ passcode: TEST_PASSCODE }),
  })

  const prodDiag = diagnoseCookieEnvironment(prodLoginReq)
  console.log('Production Environment Diagnosis:', JSON.stringify(prodDiag))
  assert.strictEqual(prodDiag.isAiStudioPreview, false, 'Production must not be flagged as AI Studio preview')
  assert.strictEqual(prodDiag.cookieSameSite, 'strict', 'Production must keep SameSite=strict')

  const prodLoginRes = await postAuth(prodLoginReq)
  const prodSetCookie = prodLoginRes.headers.get('set-cookie') ?? ''
  console.log('Production POST /api/auth status:', prodLoginRes.status)
  console.log('Production Set-Cookie header:', prodSetCookie)

  assert.strictEqual(prodLoginRes.status, 200, 'Production login must return 200 OK')
  assert.ok(/SameSite=strict/i.test(prodSetCookie), 'Production Set-Cookie must keep SameSite=strict')
  assert.ok(!/SameSite=none/i.test(prodSetCookie), 'Production Set-Cookie must never use SameSite=none')

  const prodToken = extractCookieToken(prodSetCookie)
  assert.strictEqual(prodToken.length, 64, 'Must issue 64-hex session token for production login')

  const prodVerifyReq = new NextRequest(`${PROD_ORIGIN}/api/auth`, {
    method: 'GET',
    headers: {
      host: PROD_HOST,
      cookie: `ledgerly_session=${prodToken}`,
    },
  })
  const prodVerifyRes = await getAuth(prodVerifyReq)
  const prodVerifyJson: unknown = await prodVerifyRes.json()
  console.log('Production GET /api/auth:', prodVerifyRes.status, JSON.stringify(prodVerifyJson))
  assert.strictEqual(prodVerifyRes.status, 200, 'Production session cookie must authenticate GET /api/auth')

  console.log('\n=== 3. CSRF Origin-Header Enforcement (Preview & Production) ===')
  const csrfAgainstPreviewReq = new NextRequest(`${PREVIEW_ORIGIN}/api/auth`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: PREVIEW_HOST,
      'x-forwarded-host': PREVIEW_HOST,
      'x-forwarded-proto': 'https',
      origin: 'https://evil-attacker.example.com',
    },
    body: JSON.stringify({ passcode: TEST_PASSCODE }),
  })
  const csrfPreviewRes = await postAuth(csrfAgainstPreviewReq)
  console.log('CSRF attack against AI Studio Preview status:', csrfPreviewRes.status)
  assert.strictEqual(csrfPreviewRes.status, 403, 'Cross-origin POST to preview must be blocked with 403')

  const csrfAgainstProdReq = new NextRequest(`${PROD_ORIGIN}/api/auth`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: PROD_HOST,
      'x-forwarded-host': PROD_HOST,
      'x-forwarded-proto': 'https',
      origin: 'https://evil-attacker.example.com',
    },
    body: JSON.stringify({ passcode: TEST_PASSCODE }),
  })
  const csrfProdRes = await postAuth(csrfAgainstProdReq)
  console.log('CSRF attack against Production status:', csrfProdRes.status)
  assert.strictEqual(csrfProdRes.status, 403, 'Cross-origin POST to production must be blocked with 403')

  console.log('\n=== 4. Plain HTTP Preview Iframe Blocker Safeguard ===')
  const plainHttpPreviewReq = new NextRequest(`http://${PREVIEW_HOST}/api/auth`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: PREVIEW_HOST,
      'x-forwarded-proto': 'http',
      origin: `http://${PREVIEW_HOST}`,
    },
    body: JSON.stringify({ passcode: TEST_PASSCODE }),
  })
  const plainHttpDiag = diagnoseCookieEnvironment(plainHttpPreviewReq)
  console.log('Plain HTTP Preview Diagnosis:', JSON.stringify(plainHttpDiag))
  assert.strictEqual(plainHttpDiag.plainHttpIframeBlocker, true, 'Must flag plain HTTP iframe blocker')
  assert.strictEqual(plainHttpDiag.cookieSameSite, 'strict', 'Never set SameSite=none without Secure over HTTP')

  console.log('\nALL PREVIEW & PRODUCTION AUTH COOKIE TESTS PASSED.')
  process.exit(0)
}

void runTests()
