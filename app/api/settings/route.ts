// app/api/settings/route.ts — Global application settings GET and PUT endpoint backed by MongoDB app_settings
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import { clampAutostartDelay, DEFAULT_AUTOSTART_DELAY_SECONDS } from '@/lib/autostart-manager'
import { getAppSettingsCollection, type AppSettingsDocument } from '@/lib/db/mongo'
import { getDefaultRpcUrls } from '@/lib/rpc'
import { nowVietnamIsoString } from '@/lib/time-vn'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const parseStringRecord = (v: unknown): Record<string, string> => {
  if (!isRecord(v)) return {}
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(v)) {
    if (typeof val === 'string') out[k] = val
  }
  return out
}

const buildDefaultSettings = (): AppSettingsDocument => ({
  key: 'global',
  customChains: [],
  rpcUrls: getDefaultRpcUrls(),
  tokens: [],
  allowLinkAutostart: false,
  autostartDelaySeconds: DEFAULT_AUTOSTART_DELAY_SECONDS,
  rollingBufferCap: 10000,
  saveResultsToSheet: true,
  updatedAt: nowVietnamIsoString(),
})

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const col = await getAppSettingsCollection()
    const doc = await col.findOne({ key: 'global' }, { projection: { _id: 0 } })
    const defaults = buildDefaultSettings()
    const settings: AppSettingsDocument = doc
      ? {
          ...defaults,
          ...doc,
          autostartDelaySeconds: clampAutostartDelay(doc.autostartDelaySeconds ?? DEFAULT_AUTOSTART_DELAY_SECONDS),
          rpcUrls: { ...defaults.rpcUrls, ...(doc.rpcUrls ?? {}) },
        }
      : defaults
    return NextResponse.json({ settings })
  } catch {
    return NextResponse.json({ settings: buildDefaultSettings() })
  }
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ error: 'Invalid settings payload' }, { status: 400 })
    }

    const col = await getAppSettingsCollection()
    const existing = await col.findOne({ key: 'global' }, { projection: { _id: 0 } })
    const defaults = buildDefaultSettings()

    const nextDoc: AppSettingsDocument = {
      key: 'global',
      customChains: Array.isArray(rawBody.customChains) ? rawBody.customChains : existing?.customChains ?? [],
      rpcUrls: isRecord(rawBody.rpcUrls)
        ? { ...defaults.rpcUrls, ...(existing?.rpcUrls ?? {}), ...parseStringRecord(rawBody.rpcUrls) }
        : existing?.rpcUrls ?? defaults.rpcUrls,
      tokens: Array.isArray(rawBody.tokens) ? rawBody.tokens : existing?.tokens ?? [],
      allowLinkAutostart:
        typeof rawBody.allowLinkAutostart === 'boolean' ? rawBody.allowLinkAutostart : existing?.allowLinkAutostart ?? false,
      autostartDelaySeconds:
        typeof rawBody.autostartDelaySeconds === 'number' && Number.isFinite(rawBody.autostartDelaySeconds)
          ? clampAutostartDelay(rawBody.autostartDelaySeconds)
          : clampAutostartDelay(existing?.autostartDelaySeconds ?? DEFAULT_AUTOSTART_DELAY_SECONDS),
      rollingBufferCap:
        typeof rawBody.rollingBufferCap === 'number' ? rawBody.rollingBufferCap : existing?.rollingBufferCap ?? 10000,
      saveResultsToSheet:
        typeof rawBody.saveResultsToSheet === 'boolean' ? rawBody.saveResultsToSheet : existing?.saveResultsToSheet ?? true,
      updatedAt: nowVietnamIsoString(),
    }

    await col.updateOne({ key: 'global' }, { $set: nextDoc }, { upsert: true })
    return NextResponse.json({ settings: nextDoc })
  } catch {
    return NextResponse.json({ error: 'Failed to save settings' }, { status: 500 })
  }
}
