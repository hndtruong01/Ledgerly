// lib/db/mongo.ts — Cached MongoDB client and typed collections (wallet_addresses, rate_limits, app_settings)

import { Collection, Db, MongoClient } from 'mongodb'
import type {
  ChainConfig,
  ChainFamily,
  ChainRpcMap,
  Erc20TokenConfig,
  PersistedBalanceSnapshot,
  SeenInEntry,
} from '@/types/wallet'

export interface WalletAddressDocument {
  id: string
  label: string
  chain: string
  chains?: string[]
  chainFamily?: ChainFamily
  address: string
  addressLower: string
  type?: 'watch' | 'seed' | 'key'
  tracked: boolean
  createdAt: string
  tags?: string[]
  note?: string
  contractType?: 'EOA' | 'Contract'
  chainTypes?: Record<string, 'EOA' | 'Contract'>
  seenIn?: SeenInEntry[]
  balance?: PersistedBalanceSnapshot | null
  balances?: Record<string, PersistedBalanceSnapshot>
}

export interface RateLimitDocument {
  key: string
  ip: string
  windowMinute: number
  count: number
  createdAt: Date
  expiresAt: Date
}

export interface AppSettingsDocument {
  key: 'global'
  customChains: ChainConfig[]
  rpcUrls: ChainRpcMap
  tokens: Erc20TokenConfig[]
  vanityPresets?: unknown[]
  updatedAt: string
}

export interface VanityPresetDocument {
  id: string
  userId: string
  name: string
  patterns: Array<{
    id: string
    mode: string
    prefix: string
    suffix: string
    length?: number
    freeChars: boolean
    caseSensitive: boolean
  }>
  workerCount: number
  stopMode: 'matches' | 'duration' | 'manual'
  targetMatches: number
  targetSeconds: number
  maxRunMinutes: number
  maxAttemptsCap: number
  updatedAt: string
}

export interface VanityRunDocument {
  id: string
  userId: string
  timestamp: string
  patterns: Array<{
    id: string
    mode: string
    prefix: string
    suffix: string
    length?: number
    freeChars: boolean
    caseSensitive: boolean
  }>
  patternSummary: string
  mode: string
  workerCount: number
  stopMode: 'matches' | 'duration' | 'manual'
  targetMatches: number
  targetSeconds: number
  maxRunMinutes: number
  maxAttemptsCap: number
  attempts: number
  durationMs: number
  speed: number
  stopReason:
    | 'Target matches reached'
    | 'Time limit reached'
    | 'Attempts limit reached'
    | 'User stop'
    | 'Interrupted by reload'
  interrupted: boolean
  matchCount: number
}

interface GlobalMongoCache {
  clientPromise: Promise<MongoClient> | null
  rateLimitIndexesEnsured: boolean
  vanityIndexesEnsured?: boolean
}

const globalForMongo = globalThis as unknown as {
  __ledgerlyMongoCache?: GlobalMongoCache
}

const cache: GlobalMongoCache = globalForMongo.__ledgerlyMongoCache ?? {
  clientPromise: null,
  rateLimitIndexesEnsured: false,
  vanityIndexesEnsured: false,
}

globalForMongo.__ledgerlyMongoCache = cache

export const getMongoClient = async (): Promise<MongoClient> => {
  const uri: string | undefined = process.env.MONGODB_URI?.trim()
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not configured')
  }

  if (!cache.clientPromise) {
    const client = new MongoClient(uri)
    cache.clientPromise = client.connect()
  }

  return cache.clientPromise
}

export const getMongoDb = async (): Promise<Db> => {
  const dbName: string | undefined = process.env.MONGODB_DB?.trim()
  if (!dbName) {
    throw new Error('MONGODB_DB environment variable is not configured')
  }

  const client: MongoClient = await getMongoClient()
  return client.db(dbName)
}

export const getWalletAddressesCollection = async (): Promise<
  Collection<WalletAddressDocument>
> => {
  const db: Db = await getMongoDb()
  return db.collection<WalletAddressDocument>('wallet_addresses')
}

export const getRateLimitsCollection = async (): Promise<
  Collection<RateLimitDocument>
> => {
  const db: Db = await getMongoDb()
  const col = db.collection<RateLimitDocument>('rate_limits')

  if (!cache.rateLimitIndexesEnsured) {
    await Promise.all([
      col.createIndex({ key: 1 }, { unique: true, name: 'idx_rate_limits_key_unique' }),
      col.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: 'idx_rate_limits_expiresAt_ttl' }
      ),
    ])
    cache.rateLimitIndexesEnsured = true
  }

  return col
}

export const getAppSettingsCollection = async (): Promise<
  Collection<AppSettingsDocument>
> => {
  const db: Db = await getMongoDb()
  return db.collection<AppSettingsDocument>('app_settings')
}

export const getVanityPresetsCollection = async (): Promise<
  Collection<VanityPresetDocument>
> => {
  const db: Db = await getMongoDb()
  return db.collection<VanityPresetDocument>('vanity_presets')
}

export const getVanityRunsCollection = async (): Promise<
  Collection<VanityRunDocument>
> => {
  const db: Db = await getMongoDb()
  return db.collection<VanityRunDocument>('vanity_runs')
}

