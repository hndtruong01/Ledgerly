// lib/db/vanity-plans-db.ts — MongoDB CRUD, 30-day TTL index, cryptographic ID generation, and session auth for shared Vanity plans
import { randomBytes } from 'crypto'
import type { Collection } from 'mongodb'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { SESSION_COOKIE_NAME, validateSessionToken } from '@/lib/auth/session'
import { getMongoDb } from '@/lib/db/mongo'
import {
  hasSecretFieldsInPlanPayload,
  sanitizeVanitySharedPlanPayload,
  VANITY_SHARED_PLAN_ID_RE,
  VANITY_SHARED_PLAN_TTL_MS,
  type VanitySharedPlanDto,
  type VanitySharedPlanOptions,
  type VanitySharedPlanPayload,
} from '@/lib/vanity-shared-plan'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export interface VanitySharedPlanDocument {
  id: string
  userId: string
  patterns: VanityPatternInput[]
  targetGroups: VanityTargetGroup[]
  options: VanitySharedPlanOptions
  createdAt: Date
  expiresAt: Date
}

declare global {
  var __ledgerlyVanityPlansIndexesEnsured: boolean | undefined
}

export const generateSharedPlanId = (): string => randomBytes(16).toString('base64url')

export const getVanitySharedPlansCollection = async (): Promise<Collection<VanitySharedPlanDocument>> => {
  const db = await getMongoDb()
  const col = db.collection<VanitySharedPlanDocument>('vanity_shared_plans')
  if (!globalThis.__ledgerlyVanityPlansIndexesEnsured) {
    try {
      await Promise.all([
        col.createIndex({ id: 1 }, { unique: true, name: 'idx_vanity_shared_plans_id_unique' }),
        col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'idx_vanity_shared_plans_expires_ttl' }),
      ])
      globalThis.__ledgerlyVanityPlansIndexesEnsured = true
    } catch {}
  }
  return col
}

export const requirePlanRouteSession = async (
  req: NextRequest
): Promise<{ ok: true; userId: string } | { ok: false; response: NextResponse }> => {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  const sessionData = await validateSessionToken(rawToken)
  if (sessionData) {
    return { ok: true, userId: sessionData.user.id }
  }
  const passcodeConfigured = Boolean((process.env.SITE_PASSCODE ?? '').trim())
  if (!passcodeConfigured) {
    return { ok: true, userId: 'site-owner' }
  }
  return {
    ok: false,
    response: NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
  }
}

export const createVanitySharedPlan = async (
  userId: string,
  payload: VanitySharedPlanPayload
): Promise<{ id: string; createdAt: string; expiresAt: string }> => {
  const col = await getVanitySharedPlansCollection()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + VANITY_SHARED_PLAN_TTL_MS)
  const id = generateSharedPlanId()
  const doc: VanitySharedPlanDocument = {
    id,
    userId,
    patterns: payload.patterns,
    targetGroups: payload.targetGroups,
    options: payload.options,
    createdAt: now,
    expiresAt,
  }
  await col.insertOne(doc)
  return { id, createdAt: now.toISOString(), expiresAt: expiresAt.toISOString() }
}

export const findVanitySharedPlanById = async (
  id: string,
  userId: string
): Promise<VanitySharedPlanDto | null> => {
  const cleanId = id.trim()
  if (!VANITY_SHARED_PLAN_ID_RE.test(cleanId)) return null
  const col = await getVanitySharedPlansCollection()
  const now = new Date()
  const doc = await col.findOne({ id: cleanId, userId, expiresAt: { $gt: now } })
  if (!doc) return null
  if (hasSecretFieldsInPlanPayload({ patterns: doc.patterns, targetGroups: doc.targetGroups, options: doc.options })) {
    return null
  }
  const sanitized = sanitizeVanitySharedPlanPayload({
    patterns: doc.patterns,
    targetGroups: doc.targetGroups,
    options: doc.options,
  })
  if (!sanitized.ok) return null
  return {
    id: doc.id,
    patterns: sanitized.payload.patterns,
    targetGroups: sanitized.payload.targetGroups,
    options: sanitized.payload.options,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    expiresAt: doc.expiresAt instanceof Date ? doc.expiresAt.toISOString() : String(doc.expiresAt),
  }
}
