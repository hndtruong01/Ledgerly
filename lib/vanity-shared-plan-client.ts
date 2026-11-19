// lib/vanity-shared-plan-client.ts — Client API helpers for saving and loading 30-day MongoDB Vanity plans via ?plan=id links
import {
  sanitizeVanitySharedPlanPayload,
  VANITY_SHARED_PLAN_ID_RE,
  type VanitySharedPlanDto,
  type VanitySharedPlanPayload,
} from '@/lib/vanity-shared-plan'

export interface SavePlanResponse {
  ok: true
  id: string
  expiresAt: string
}

export interface SavePlanFailure {
  ok: false
  error: string
}

export type LoadPlanResult =
  | { ok: true; plan: VanitySharedPlanDto }
  | { ok: false; status: number; error: string }

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

let lastSavedHash = ''
let lastSavedResult: SavePlanResponse | null = null

export const buildVanityPlanShareUrl = (
  origin: string,
  planId: string,
  autostartOpts?: { delaySeconds: number }
): string => {
  const base = new URL('/vanity', origin || 'https://ledgerly.local')
  base.searchParams.set('plan', planId)
  if (autostartOpts) {
    base.searchParams.set('autostart', '1')
    base.searchParams.set('delay', String(Math.max(1, Math.min(3600, Math.round(autostartOpts.delaySeconds)))))
  }
  return base.toString()
}

export const saveVanitySharedPlanRemote = async (
  payload: VanitySharedPlanPayload
): Promise<SavePlanResponse | SavePlanFailure> => {
  const checked = sanitizeVanitySharedPlanPayload(payload)
  if (!checked.ok) return { ok: false, error: checked.error }
  const payloadKey = JSON.stringify(checked.payload)
  if (payloadKey === lastSavedHash && lastSavedResult) return lastSavedResult

  try {
    const res = await fetch('/api/vanity/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: payloadKey,
    })
    const raw: unknown = await res.json().catch(() => null)
    if (!res.ok || !isRecord(raw) || raw.ok !== true || typeof raw.id !== 'string') {
      const errText = isRecord(raw) && typeof raw.error === 'string' ? raw.error : `Failed to save plan (HTTP ${res.status})`
      return { ok: false, error: errText }
    }
    const result: SavePlanResponse = {
      ok: true,
      id: raw.id,
      expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : '',
    }
    lastSavedHash = payloadKey
    lastSavedResult = result
    return result
  } catch {
    return { ok: false, error: 'Network error while saving shared plan to MongoDB.' }
  }
}

export const loadVanitySharedPlanRemote = async (planId: string): Promise<LoadPlanResult> => {
  const cleanId = planId.trim()
  if (!VANITY_SHARED_PLAN_ID_RE.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid shared plan link ID.' }
  }
  try {
    const res = await fetch(`/api/vanity/plans/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    const raw: unknown = await res.json().catch(() => null)
    if (!res.ok || !isRecord(raw) || raw.ok !== true || !isRecord(raw.plan)) {
      const errText = isRecord(raw) && typeof raw.error === 'string' ? raw.error : 'Shared plan not found or expired.'
      return { ok: false, status: res.status, error: errText }
    }
    const checked = sanitizeVanitySharedPlanPayload(raw.plan)
    if (!checked.ok) return { ok: false, status: 422, error: checked.error }
    return {
      ok: true,
      plan: {
        id: cleanId,
        patterns: checked.payload.patterns,
        targetGroups: checked.payload.targetGroups,
        options: checked.payload.options,
        createdAt: typeof raw.plan.createdAt === 'string' ? raw.plan.createdAt : '',
        expiresAt: typeof raw.plan.expiresAt === 'string' ? raw.plan.expiresAt : '',
      },
    }
  } catch {
    return { ok: false, status: 0, error: 'Network error while loading shared plan.' }
  }
}
