// scripts/make-login-link.ts — Generates a one-time HMAC-SHA256 login token, stores the nonce in one_time_tokens (10m expiry, used:false), and prints the /login?token=... URL
import { createHmac, randomBytes } from 'crypto'
import {
  DEFAULT_LOGIN_LINK_TTL_MINUTES,
  ensureAuthIndexes,
  getOneTimeTokensCollection,
  type OneTimeTokenDocument,
} from '../lib/auth/session'
import { getMongoClient } from '../lib/db/mongo'

export async function generateOneTimeLoginLink(options?: {
  ttlMinutes?: number
  baseUrl?: string
  targetPath?: string
  secret?: string
}): Promise<{
  nonce: string
  expiry: number
  signature: string
  token: string
  loginUrl: string
  directUrl?: string
}> {
  const secret = (options?.secret ?? process.env.LOGIN_LINK_SECRET ?? '').trim()
  if (!secret) {
    throw new Error('LOGIN_LINK_SECRET environment variable is required')
  }

  const ttlMinutes = options?.ttlMinutes ?? DEFAULT_LOGIN_LINK_TTL_MINUTES
  const baseUrl = (options?.baseUrl || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
  const targetPath = (options?.targetPath || '').trim()

  const nonce = randomBytes(16).toString('hex')
  const nowMs = Date.now()
  const expiry = nowMs + Math.max(1, ttlMinutes) * 60 * 1000

  // token = HMAC-SHA256(LOGIN_LINK_SECRET, nonce + expiry)
  const signature = createHmac('sha256', secret).update(`${nonce}${expiry}`).digest('hex')
  const token = `${nonce}.${expiry}.${signature}`

  const doc: OneTimeTokenDocument = {
    nonce,
    expiry,
    token: signature,
    used: false,
    createdAt: new Date(nowMs),
    expiresAt: new Date(expiry),
  }

  await ensureAuthIndexes()
  const col = await getOneTimeTokensCollection()
  await col.insertOne(doc)

  const loginUrlObj = new URL('/login', baseUrl)
  loginUrlObj.searchParams.set('token', token)
  if (targetPath) {
    loginUrlObj.searchParams.set('next', targetPath)
  }

  let directUrl: string | undefined
  if (targetPath) {
    const directUrlObj = new URL(targetPath, baseUrl)
    directUrlObj.searchParams.set('token', token)
    directUrl = directUrlObj.toString()
  }

  return {
    nonce,
    expiry,
    signature,
    token,
    loginUrl: loginUrlObj.toString(),
    directUrl,
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  let ttlMinutes = DEFAULT_LOGIN_LINK_TTL_MINUTES
  let targetPath = ''
  let baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')

  for (const arg of args) {
    if (arg.startsWith('--ttl=')) {
      const parsed = Number(arg.slice('--ttl='.length))
      if (Number.isFinite(parsed) && parsed > 0) ttlMinutes = parsed
    } else if (arg.startsWith('--base=')) {
      baseUrl = arg.slice('--base='.length).replace(/\/+$/, '')
    } else if (arg.startsWith('--path=')) {
      targetPath = arg.slice('--path='.length).trim()
    } else if (arg.startsWith('/')) {
      targetPath = arg.trim()
    }
  }

  const result = await generateOneTimeLoginLink({ ttlMinutes, baseUrl, targetPath })

  console.log('=== One-Time Login Link Generated ===')
  console.log(`Nonce      : ${result.nonce}`)
  console.log(`Expiry     : ${new Date(result.expiry).toISOString()} (${ttlMinutes} minutes)`)
  console.log(`Used       : false`)
  console.log(`Login URL  : ${result.loginUrl}`)
  if (result.directUrl) {
    console.log(`Target URL : ${result.directUrl}`)
  }

  try {
    const client = await getMongoClient()
    await client.close()
  } catch {}
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error('Failed to generate login link:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
