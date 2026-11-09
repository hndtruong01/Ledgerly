// app/api/settings/route.ts — Public GET/PUT routes for app_settings (key: "global", no secrets)
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAppSettingsCollection } from '@/lib/db/mongo'
import { getDefaultRpcUrls } from '@/lib/rpc'

const FORBIDDEN_SECRET_KEYS = [
  'secret', 'mnemonic', 'seedPhrase', 'privateKey', 'seed', 'address',
  'encryptedSecret', 'encryptedSecrets', 'encryptedVault', 'vaultVerifier', 'plaintextSecret',
]

const customChainSchema = z.object({
  id: z.string().min(1).max(60), name: z.string().min(1).max(120),
  chainId: z.number().int().positive(), symbol: z.string().min(1).max(20),
  defaultRpcUrl: z.string().url(), isCustom: z.boolean().optional(),
}).strict()

const tokenSchema = z.object({
  id: z.string().min(1).max(80), chain: z.string().min(1).max(60),
  contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  symbol: z.string().min(1).max(32), decimals: z.number().int().min(0).max(36), name: z.string().optional(),
}).strict()

const vanityPresetSchema = z.object({
  id: z.string().min(1).max(80), name: z.string().min(1).max(80),
  patterns: z.array(z.object({
    id: z.string(), mode: z.string().optional(), prefix: z.string(), suffix: z.string(),
    length: z.number().optional(), freeChars: z.boolean().optional(), caseSensitive: z.boolean().optional(),
  }).strict()).max(10),
  workerCount: z.number().int().min(1).max(8),
  stopMode: z.enum(['matches', 'duration', 'manual']),
  targetMatches: z.number().int().min(1).max(50),
  targetSeconds: z.number().int().min(1).max(600),
  maxRunMinutes: z.number().int().min(1).max(1440),
  maxAttemptsCap: z.number().int().min(10000),
  updatedAt: z.string(),
}).strict()

const putSettingsSchema = z.object({
  key: z.literal('global').default('global'),
  customChains: z.array(customChainSchema).optional(),
  rpcUrls: z.record(z.string(), z.string()).optional(),
  tokens: z.array(tokenSchema).optional(),
  vanityPresets: z.array(vanityPresetSchema).max(30).optional(),
  allowLinkAutostart: z.boolean().optional(),
  rollingBufferCap: z.number().int().min(100).max(20000).optional(),
  saveResultsToSheet: z.boolean().optional(),
}).strict()

const DEFAULT_PRELOADED_TOKENS = [
  { id: 'tok_usdt_ethereum', chain: 'ethereum', contractAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', decimals: 6, name: 'Tether USD' },
  { id: 'tok_usdc_ethereum', chain: 'ethereum', contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6, name: 'USD Coin' },
]

export async function GET(): Promise<NextResponse> {
  try {
    const col = await getAppSettingsCollection()
    const doc = await col.findOne({ key: 'global' }, { projection: { _id: 0 } })
    if (!doc) {
      return NextResponse.json({
        settings: { key: 'global', customChains: [], rpcUrls: getDefaultRpcUrls(), tokens: DEFAULT_PRELOADED_TOKENS, vanityPresets: [], allowLinkAutostart: false, rollingBufferCap: 10000, saveResultsToSheet: true, updatedAt: new Date().toISOString() },
      })
    }
    return NextResponse.json({ settings: doc })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load app_settings' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json()
    if (rawBody && typeof rawBody === 'object' && FORBIDDEN_SECRET_KEYS.some((k) => k in rawBody)) {
      return NextResponse.json({ error: 'Secrets and addresses are forbidden in app_settings' }, { status: 400 })
    }
    const parsed = putSettingsSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings payload' }, { status: 400 })
    }
    const col = await getAppSettingsCollection()
    const updateFields: Record<string, unknown> = { key: 'global', updatedAt: new Date().toISOString() }
    if (parsed.data.customChains !== undefined) updateFields.customChains = parsed.data.customChains
    if (parsed.data.rpcUrls !== undefined) updateFields.rpcUrls = parsed.data.rpcUrls
    if (parsed.data.tokens !== undefined) updateFields.tokens = parsed.data.tokens
    if (parsed.data.vanityPresets !== undefined) updateFields.vanityPresets = parsed.data.vanityPresets
    if (parsed.data.allowLinkAutostart !== undefined) updateFields.allowLinkAutostart = parsed.data.allowLinkAutostart
    if (parsed.data.rollingBufferCap !== undefined) updateFields.rollingBufferCap = parsed.data.rollingBufferCap
    if (parsed.data.saveResultsToSheet !== undefined) updateFields.saveResultsToSheet = parsed.data.saveResultsToSheet
    await col.updateOne({ key: 'global' }, { $set: updateFields }, { upsert: true })
    const doc = await col.findOne({ key: 'global' }, { projection: { _id: 0 } })
    return NextResponse.json({ settings: doc ?? updateFields })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save app_settings' }, { status: 500 })
  }
}
