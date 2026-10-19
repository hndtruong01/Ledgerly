// app/api/settings/route.ts — Public GET/PUT routes for app_settings (key: "global", no secrets)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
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
  'plaintextSecret',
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

const hasForbiddenKey = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object') return false
  return FORBIDDEN_SECRET_KEYS.some((k) => k in obj)
}

const DEFAULT_PRELOADED_TOKENS = [
  {
    id: 'tok_usdt_ethereum',
    chain: 'ethereum',
    contractAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    symbol: 'USDT',
    decimals: 6,
    name: 'Tether USD',
  },
  {
    id: 'tok_usdc_ethereum',
    chain: 'ethereum',
    contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    symbol: 'USDC',
    decimals: 6,
    name: 'USD Coin',
  },
]

export async function GET(): Promise<NextResponse> {
  try {
    const col = await getAppSettingsCollection()
    const doc = await col.findOne({ key: 'global' }, { projection: { _id: 0 } })

    if (!doc) {
      return NextResponse.json({
        settings: {
          key: 'global',
          customChains: [],
          rpcUrls: getDefaultRpcUrls(),
          tokens: DEFAULT_PRELOADED_TOKENS,
          updatedAt: new Date().toISOString(),
        },
      })
    }

    return NextResponse.json({ settings: doc })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load app_settings'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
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

    await col.updateOne({ key: 'global' }, { $set: nextDoc }, { upsert: true })
    return NextResponse.json({ settings: nextDoc })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save app_settings'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
