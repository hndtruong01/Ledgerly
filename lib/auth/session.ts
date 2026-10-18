// lib/auth/session.ts — Session management with SHA-256 token hashing, 7-day TTL, and user collections

import { createHash, randomBytes, randomUUID } from 'crypto'
import type { Collection, Db } from 'mongodb'
import { getMongoDb } from '@/lib/db/mongo'

export const SESSION_COOKIE_NAME = 'ledgerly_session'
export const SESSION_TTL_DAYS = 7
export const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000

export interface UserDocument {
  id: string
  username: string
  passwordHash: string
  createdAt: Date
}

export interface SessionDocument {
  id: string
  tokenHash: string
  userId: string
  createdAt: Date
  expiresAt: Date
  ip: string
  userAgent: string
}

export interface SanitizedSession {
  id: string
  userId: string
  createdAt: Date
  expiresAt: Date
  ip: string
  userAgent: string
}

let indexesEnsured = false

export const hashSessionToken = (token: string): string => {
  return createHash('sha256').update(token.trim()).digest('hex')
}

export const getUsersCollection = async (): Promise<Collection<UserDocument>> => {
  const db: Db = await getMongoDb()
  return db.collection<UserDocument>('users')
}

export const getSessionsCollection = async (): Promise<Collection<SessionDocument>> => {
  const db: Db = await getMongoDb()
  return db.collection<SessionDocument>('sessions')
}

export const ensureAuthIndexes = async (): Promise<void> => {
  if (indexesEnsured) return
  try {
    const [usersCol, sessionsCol] = await Promise.all([
      getUsersCollection(),
      getSessionsCollection(),
    ])
    await Promise.all([
      usersCol.createIndex({ username: 1 }, { unique: true, name: 'idx_users_username_unique' }),
      usersCol.createIndex({ id: 1 }, { unique: true, name: 'idx_users_id_unique' }),
      sessionsCol.createIndex({ tokenHash: 1 }, { unique: true, name: 'idx_sessions_token_hash_unique' }),
      sessionsCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'idx_sessions_expires_at_ttl' }),
      sessionsCol.createIndex({ userId: 1 }, { name: 'idx_sessions_user_id' }),
    ])
    indexesEnsured = true
  } catch {
    // Indexes will retry on subsequent calls if MongoDB is temporarily unavailable
  }
}

export const createSession = async (
  userId: string,
  ip: string = '127.0.0.1',
  userAgent: string = 'unknown'
): Promise<{ token: string; session: SessionDocument }> => {
  await ensureAuthIndexes()
  const rawToken: string = randomBytes(32).toString('hex')
  const tokenHash: string = hashSessionToken(rawToken)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)

  const session: SessionDocument = {
    id: randomUUID(),
    tokenHash,
    userId,
    createdAt: now,
    expiresAt,
    ip: ip.slice(0, 100),
    userAgent: userAgent.slice(0, 300),
  }

  const sessionsCol = await getSessionsCollection()
  await sessionsCol.insertOne(session)
  return { token: rawToken, session }
}

export const validateSessionToken = async (
  token: string | undefined
): Promise<{ user: UserDocument; session: SessionDocument } | null> => {
  if (!token || typeof token !== 'string') return null
  const cleanToken = token.trim()
  if (cleanToken.length !== 64 || !/^[0-9a-fA-F]+$/.test(cleanToken)) return null

  await ensureAuthIndexes()
  const tokenHash: string = hashSessionToken(cleanToken)
  const sessionsCol = await getSessionsCollection()
  const session = await sessionsCol.findOne({
    tokenHash,
    expiresAt: { $gt: new Date() },
  })

  if (!session) return null

  const usersCol = await getUsersCollection()
  const user = await usersCol.findOne({ id: session.userId })
  if (!user) return null

  return { user, session }
}

export const revokeSession = async (token: string): Promise<boolean> => {
  if (!token) return false
  const tokenHash: string = hashSessionToken(token)
  const sessionsCol = await getSessionsCollection()
  const result = await sessionsCol.deleteOne({ tokenHash })
  return (result.deletedCount ?? 0) > 0
}

export const revokeSessionById = async (
  sessionId: string,
  userId: string
): Promise<boolean> => {
  const sessionsCol = await getSessionsCollection()
  const result = await sessionsCol.deleteOne({ id: sessionId, userId })
  return (result.deletedCount ?? 0) > 0
}

export const revokeAllOtherSessions = async (
  userId: string,
  currentSessionId: string
): Promise<number> => {
  const sessionsCol = await getSessionsCollection()
  const result = await sessionsCol.deleteMany({
    userId,
    id: { $ne: currentSessionId },
  })
  return result.deletedCount ?? 0
}

export const getUserSessions = async (
  userId: string
): Promise<SanitizedSession[]> => {
  const sessionsCol = await getSessionsCollection()
  const sessions = await sessionsCol
    .find({ userId, expiresAt: { $gt: new Date() } }, { projection: { tokenHash: 0 } })
    .sort({ createdAt: -1 })
    .toArray()

  return sessions.map((s) => ({
    id: s.id,
    userId: s.userId,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    ip: s.ip,
    userAgent: s.userAgent,
  }))
}

export const countUsers = async (): Promise<number> => {
  await ensureAuthIndexes()
  const usersCol = await getUsersCollection()
  return usersCol.countDocuments()
}

export const createUser = async (
  username: string,
  passwordHash: string
): Promise<UserDocument> => {
  await ensureAuthIndexes()
  const usersCol = await getUsersCollection()
  const user: UserDocument = {
    id: randomUUID(),
    username: username.trim().toLowerCase(),
    passwordHash,
    createdAt: new Date(),
  }
  await usersCol.insertOne(user)
  return user
}

export const getUserByUsername = async (
  username: string
): Promise<UserDocument | null> => {
  await ensureAuthIndexes()
  const usersCol = await getUsersCollection()
  return usersCol.findOne({ username: username.trim().toLowerCase() })
}
