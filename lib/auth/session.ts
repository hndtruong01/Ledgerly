// lib/auth/session.ts — Session management (30-day TTL, MongoDB sessions collection), timingSafeEqual passcode check, and one-time HMAC login tokens
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto'
import type { Collection, Db } from 'mongodb'
import { getMongoDb } from '@/lib/db/mongo'

export const SESSION_COOKIE_NAME = 'ledgerly_session'
export const SESSION_TTL_DAYS = 30
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000
export const DEFAULT_LOGIN_LINK_TTL_MINUTES = 10

export interface UserDocument { id: string; username: string; passwordHash: string; createdAt: Date }
export interface SessionDocument { id: string; tokenHash: string; userId: string; createdAt: Date; expiresAt: Date; ip: string; userAgent: string }
export interface SanitizedSession { id: string; userId: string; createdAt: Date; expiresAt: Date; ip: string; userAgent: string }
export interface OneTimeTokenDocument { nonce: string; expiry: number; token: string; used: boolean; createdAt: Date; expiresAt: Date; usedAt?: Date }

interface GlobalAuthMemoryStore {
  sessions: Map<string, SessionDocument>
  oneTimeTokens: Map<string, OneTimeTokenDocument>
  indexesEnsured: boolean
}

const globalForAuth = globalThis as unknown as { __ledgerlyAuthStore?: GlobalAuthMemoryStore }
const authStore: GlobalAuthMemoryStore = globalForAuth.__ledgerlyAuthStore ?? {
  sessions: new Map<string, SessionDocument>(),
  oneTimeTokens: new Map<string, OneTimeTokenDocument>(),
  indexesEnsured: false,
}
globalForAuth.__ledgerlyAuthStore = authStore

export const hashSessionToken = (token: string): string => createHash('sha256').update(token.trim()).digest('hex')

export const comparePasscodeTimingSafe = (submitted: string, expected: string): boolean => {
  const subBuf = Buffer.from(submitted, 'utf8')
  const expBuf = Buffer.from(expected, 'utf8')
  const maxLen = Math.max(subBuf.length, expBuf.length, 1)
  const paddedSub = Buffer.alloc(maxLen, 0)
  const paddedExp = Buffer.alloc(maxLen, 0)
  subBuf.copy(paddedSub)
  expBuf.copy(paddedExp)
  const bytesMatch = timingSafeEqual(paddedSub, paddedExp)
  return bytesMatch && subBuf.length === expBuf.length && expBuf.length > 0
}

export const computeOneTimeLoginHmac = (secret: string, nonce: string, expiry: number | string): string =>
  createHmac('sha256', secret).update(`${nonce}${expiry}`).digest('hex')

export const getUsersCollection = async (): Promise<Collection<UserDocument>> => (await getMongoDb()).collection<UserDocument>('users')
export const getSessionsCollection = async (): Promise<Collection<SessionDocument>> => (await getMongoDb()).collection<SessionDocument>('sessions')
export const getOneTimeTokensCollection = async (): Promise<Collection<OneTimeTokenDocument>> => (await getMongoDb()).collection<OneTimeTokenDocument>('one_time_tokens')

export const ensureAuthIndexes = async (): Promise<void> => {
  if (authStore.indexesEnsured) return
  try {
    const [usersCol, sessionsCol, ottCol] = await Promise.all([getUsersCollection(), getSessionsCollection(), getOneTimeTokensCollection()])
    await Promise.all([
      usersCol.createIndex({ username: 1 }, { unique: true, name: 'idx_users_username_unique' }),
      usersCol.createIndex({ id: 1 }, { unique: true, name: 'idx_users_id_unique' }),
      sessionsCol.createIndex({ tokenHash: 1 }, { unique: true, name: 'idx_sessions_token_hash_unique' }),
      sessionsCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'idx_sessions_expires_at_ttl' }),
      sessionsCol.createIndex({ userId: 1 }, { name: 'idx_sessions_user_id' }),
      ottCol.createIndex({ nonce: 1 }, { unique: true, name: 'idx_one_time_tokens_nonce_unique' }),
      ottCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'idx_one_time_tokens_expires_ttl' }),
    ])
    authStore.indexesEnsured = true
  } catch {}
}

export const SITE_OWNER_USER_ID = 'site-owner'

export const isSitePasscodeConfigured = (): boolean =>
  Boolean((process.env.SITE_PASSCODE ?? '').trim())

export const createSession = async (userId: string, ip: string = '127.0.0.1', userAgent: string = 'unknown'): Promise<{ token: string; session: SessionDocument }> => {
  if (!userId.trim()) throw new Error('userId is required to create a session')
  await ensureAuthIndexes()
  const rawToken = randomBytes(32).toString('hex')
  const tokenHash = hashSessionToken(rawToken)
  const now = new Date()
  const session: SessionDocument = {
    id: randomUUID(), tokenHash, userId, createdAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    ip: ip.slice(0, 100), userAgent: userAgent.slice(0, 300),
  }
  authStore.sessions.set(tokenHash, session)
  try { await (await getSessionsCollection()).insertOne(session) } catch {}
  return { token: rawToken, session }
}

export const validateSessionToken = async (token: string | undefined): Promise<{ user: UserDocument; session: SessionDocument } | null> => {
  if (!token || typeof token !== 'string') return null
  const cleanToken = token.trim()
  if (cleanToken.length !== 64 || !/^[0-9a-fA-F]+$/.test(cleanToken)) return null
  const tokenHash = hashSessionToken(cleanToken)
  const now = new Date()
  let session: SessionDocument | null = null
  try {
    await ensureAuthIndexes()
    session = await (await getSessionsCollection()).findOne({ tokenHash, expiresAt: { $gt: now } })
  } catch {
    const mem = authStore.sessions.get(tokenHash)
    if (mem && mem.expiresAt > now) session = mem
  }
  if (!session) return null
  return { user: { id: session.userId, username: 'owner', passwordHash: '', createdAt: session.createdAt }, session }
}

export const revokeSession = async (token: string): Promise<boolean> => {
  if (!token) return false
  const tokenHash = hashSessionToken(token)
  const hadMem = authStore.sessions.delete(tokenHash)
  try {
    const result = await (await getSessionsCollection()).deleteOne({ tokenHash })
    return (result.deletedCount ?? 0) > 0 || hadMem
  } catch { return hadMem }
}

export const createOneTimeLoginToken = async (options?: {
  ttlMinutes?: number; secret?: string
}): Promise<{ nonce: string; expiry: number; signature: string; token: string; doc: OneTimeTokenDocument }> => {
  const secret = (options?.secret ?? process.env.LOGIN_LINK_SECRET ?? '').trim()
  if (!secret) throw new Error('LOGIN_LINK_SECRET environment variable is required')
  const ttlMinutes = options?.ttlMinutes ?? DEFAULT_LOGIN_LINK_TTL_MINUTES
  const nonce = randomBytes(16).toString('hex')
  const nowMs = Date.now()
  const expiry = nowMs + Math.max(1, ttlMinutes) * 60 * 1000
  const signature = computeOneTimeLoginHmac(secret, nonce, expiry)
  const token = `${nonce}.${expiry}.${signature}`
  const doc: OneTimeTokenDocument = { nonce, expiry, token: signature, used: false, createdAt: new Date(nowMs), expiresAt: new Date(expiry) }
  authStore.oneTimeTokens.set(nonce, { ...doc })
  try { await ensureAuthIndexes(); await (await getOneTimeTokensCollection()).insertOne(doc) } catch {}
  return { nonce, expiry, signature, token, doc }
}

export const redeemOneTimeLoginToken = async (
  rawToken: string, secretOverride?: string
): Promise<{ ok: true; nonce: string } | { ok: false; error: string }> => {
  const secret = (secretOverride ?? process.env.LOGIN_LINK_SECRET ?? '').trim()
  if (!secret) return { ok: false, error: 'LOGIN_LINK_SECRET is not configured on the server' }
  const clean = rawToken.trim()
  if (!clean) return { ok: false, error: 'Missing login token' }

  let nonce = ''; let expiry = 0; let submittedSig = ''
  const parts = clean.split('.')
  if (parts.length === 3) {
    nonce = parts[0].trim(); expiry = Number(parts[1].trim()); submittedSig = parts[2].trim()
  } else {
    submittedSig = clean
    try {
      const found = await (await getOneTimeTokensCollection()).findOne({ token: submittedSig })
      if (found) { nonce = found.nonce; expiry = found.expiry }
    } catch {}
    if (!nonce) {
      for (const item of authStore.oneTimeTokens.values()) {
        if (item.token === submittedSig) { nonce = item.nonce; expiry = item.expiry; break }
      }
    }
  }
  if (!nonce || !Number.isFinite(expiry) || !submittedSig) return { ok: false, error: 'Invalid one-time login token format' }
  const expectedSig = computeOneTimeLoginHmac(secret, nonce, expiry)
  if (!comparePasscodeTimingSafe(submittedSig, expectedSig)) return { ok: false, error: 'Invalid one-time login token signature' }
  const now = new Date()
  if (now.getTime() > expiry) return { ok: false, error: 'One-time login link has expired' }

  let dbChecked = false
  try {
    const col = await getOneTimeTokensCollection()
    const existing = await col.findOne({ nonce })
    dbChecked = true
    if (!existing) return { ok: false, error: 'One-time login token not found' }
    if (existing.used) return { ok: false, error: 'One-time login link has already been used' }
    if (existing.expiresAt.getTime() <= now.getTime()) return { ok: false, error: 'One-time login link has expired' }
    const updated = await col.findOneAndUpdate(
      { nonce, used: false, expiresAt: { $gt: now } },
      { $set: { used: true, usedAt: now } },
      { returnDocument: 'before' }
    )
    if (!updated) return { ok: false, error: 'One-time login link has already been used' }
  } catch {
    if (dbChecked) return { ok: false, error: 'Failed to verify one-time login token' }
    const mem = authStore.oneTimeTokens.get(nonce)
    if (!mem) return { ok: false, error: 'One-time login token not found' }
    if (mem.used) return { ok: false, error: 'One-time login link has already been used' }
    if (mem.expiresAt.getTime() <= now.getTime()) return { ok: false, error: 'One-time login link has expired' }
    mem.used = true; mem.usedAt = now
  }
  const memItem = authStore.oneTimeTokens.get(nonce)
  if (memItem) { memItem.used = true; memItem.usedAt = now }
  return { ok: true, nonce }
}

export const createUser = async (username: string, passwordHash: string): Promise<UserDocument> => {
  await ensureAuthIndexes()
  const user: UserDocument = { id: randomUUID(), username: username.trim().toLowerCase(), passwordHash, createdAt: new Date() }
  await (await getUsersCollection()).insertOne(user)
  return user
}
