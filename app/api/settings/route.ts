// app/api/settings/route.ts — Cookie-protected GET/PUT routes for app_settings (key: "global", no secrets)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  ACCESS_COOKIE_NAME,
  checkRateLimit,
  extractClientIp,
  verifySessionCookieValue,
} from '@/lib/auth'
import {
  getAppSettingsCollection,
  type AppSettingsDocument,
} from '@/lib/db/mongo'
import { getDefaultRpcUrls } from '@/lib/rpc'

const FORBIDDEN_SECRET_KEYS = [
  'secret',
  'mnemonic',
  'seedPhrase',
  'privateKey',
  'seed',
  'encryptedSecret',
  'encryptedSecrets',
  'encryptedVault',
  'vaultVerifier',
]

const customChainSchema = z
  .object({
    id: z.string().min(1).max(60),
    name: z.string().min(1).max(120),
    chainId: z.number().int().positive(),
    symbol: z.string().min(1).max(20),
    defaultRpcUrl: z.string().url(),
    isCustom: z.boolean().optional(),
  })
  .strict()

const tokenSchema = z
  .object({
    id: z.string().min(1).max(80),
    chain: z.string().min(1).max(60),
    contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    symbol: z.string().min(1).max(32),
    decimals: z.number().int().min(0).max(36),
    name: z.string().optional(),
  })
  .strict()

const putSettingsSchema = z
  .object({
    key: z.literal('global').default('global'),
    customChains: z.array(customChainSchema),
    rpcUrls: z.record(z.string(), z.string()),
    tokens: z.array(tokenSchema),
  })
  .strict()

const guardSettingsRequest = async (
  req: NextRequest
): Promise<NextResponse | null> => {
  const ip: string = extractClientIp(req.headers)
  const rate = await checkRateLimit(ip)
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded', retryAfterSeconds: rate.retryAfterSeconds },
      { status: 429 }
    )
  }

  const cookieVal: string | undefined =
    req.cookies.get(ACCESS_COOKIE_NAME)?.value
  if (!verifySessionCookieValue(cookieVal)) {
    return NextResponse.json(
      { error: 'Unauthorized: Valid session cookie required' },
      { status: 401 }
    )
  }

  return null
}

const hasForbiddenKey = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object') {
    return false
  }
  return FORBIDDEN_SECRET_KEYS.some((k) => k in obj)
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const denied: NextResponse | null = await guardSettingsRequest(req)
  if (denied) {
    return denied
  }

  try {
    const col = await getAppSettingsCollection()
    const doc: AppSettingsDocument | null = await col.findOne(
      { key: 'global' },
      { projection: { _id: 0 } }
    )

    if (!doc) {
      return NextResponse.json({
        settings: {
          key: 'global',
          customChains: [],
          rpcUrls: getDefaultRpcUrls(),
          tokens: [],
          updatedAt: new Date().toISOString(),
        },
      })
    }

    return NextResponse.json({ settings: doc })
  } catch (err: unknown) {
    const message: string =
      err instanceof Error ? err.message : 'Failed to load app_settings'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  const denied: NextResponse | null = await guardSettingsRequest(req)
  if (denied) {
    return denied
  }

  try {
    const rawBody: unknown = await req.json()
    if (hasForbiddenKey(rawBody)) {
      return NextResponse.json(
        { error: 'Secrets and vault material are forbidden in app_settings' },
        { status: 400 }
      )
    }

    const parsed = putSettingsSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid settings payload' },
        { status: 400 }
      )
    }

    const col = await getAppSettingsCollection()
    const nextDoc: AppSettingsDocument = {
      key: 'global',
      customChains: parsed.data.customChains,
      rpcUrls: parsed.data.rpcUrls,
      tokens: parsed.data.tokens,
      updatedAt: new Date().toISOString(),
    }

    await col.updateOne(
      { key: 'global' },
      { $set: nextDoc },
      { upsert: true }
    )

    return NextResponse.json({ settings: nextDoc })
  } catch (err: unknown) {
    const message: string =
      err instanceof Error ? err.message : 'Failed to save app_settings'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
