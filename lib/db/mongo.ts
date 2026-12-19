// lib/db/mongo.ts — Cached MongoDB client, typed collections, and startup index creation (no TTL on wallet_addresses)
import { Collection, Db, MongoClient } from 'mongodb'
import { wrapWalletAddressesCollectionWithGuard, writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { ChainConfig, ChainFamily, ChainRpcMap, Erc20TokenConfig, PersistedBalanceSnapshot, SeenInEntry, StoredContractType } from '@/types/wallet'
export interface WalletAddressDocument {
  id: string; userId?: string; family?: ChainFamily; chainFamily?: ChainFamily; batchId?: string; runId?: string
  label: string; chain: string; chains?: string[]; address: string; addressLower: string
  type?: 'watch' | 'seed' | 'key'; wordCount?: 12 | 24; tracked: boolean; trackedAt?: string | null; createdAt: string; updatedAt?: string; tags?: string[]; listIds?: string[]; note?: string
  contractType?: StoredContractType; chainTypes?: Record<string, StoredContractType>
  seenIn?: SeenInEntry[]; balance?: PersistedBalanceSnapshot | null; balances?: Record<string, PersistedBalanceSnapshot>
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface RateLimitDocument {
  key: string; ip: string; windowMinute: number; count: number; createdAt: Date; expiresAt: Date
}

export interface AppSettingsDocument {
  key: 'global'; customChains: ChainConfig[]; rpcUrls: ChainRpcMap; tokens: Erc20TokenConfig[]; vanityPresets?: unknown[]
  allowLinkAutostart?: boolean; autostartDelaySeconds?: number; rollingBufferCap?: number; saveResultsToSheet?: boolean; updatedAt: string
}

export interface VanityPresetDocument {
  id: string; userId: string; name: string
  patterns: Array<{ id: string; mode: string; encoding?: 'evm' | 'base58'; prefix: string; suffix: string; length?: number; charCounts?: Array<{ char: string; count: number }>; charCountComparator?: 'at-least' | 'exact'; palindromeLengthMode?: 'exact' | 'min'; fixedPositions?: Record<number, string>; substrings?: string[]; targetMatches?: number; patternKind?: string; batchTag?: string; freeChars: boolean; caseSensitive: boolean; label?: string; targetGroupId?: string; targetGroupLabel?: string }>
  targetGroups?: Array<{ id: string; label: string; mode: 'and-all' | 'any' | 'min-k'; minRules: number; enforcement: 'worker' | 'save-gate'; targetMatches?: number }>
  workerCount: number; stopMode: 'matches' | 'duration' | 'manual'; generationMode?: 'raw-key' | 'seed-12'; seedScanMode?: 'main' | 'fast' | 'wide'; seedWordCount?: 12 | 24; targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number; updatedAt: string
}

export interface VanityRunDocument {
  id: string; userId: string; timestamp: string
  patterns: Array<{ id: string; mode: string; encoding?: 'evm' | 'base58'; prefix: string; suffix: string; length?: number; charCounts?: Array<{ char: string; count: number }>; charCountComparator?: 'at-least' | 'exact'; palindromeLengthMode?: 'exact' | 'min'; fixedPositions?: Record<number, string>; substrings?: string[]; targetMatches?: number; patternKind?: string; batchTag?: string; freeChars: boolean; caseSensitive: boolean; label?: string; targetGroupId?: string; targetGroupLabel?: string }>
  targetGroups?: Array<{ id: string; label: string; mode: 'and-all' | 'any' | 'min-k'; minRules: number; enforcement: 'worker' | 'save-gate'; targetMatches?: number }>
  patternSummary: string; mode: string; workerCount: number; stopMode: 'matches' | 'duration' | 'manual'; generationMode?: 'raw-key' | 'seed-12'; seedScanMode?: 'main' | 'fast' | 'wide'; seedWordCount?: 12 | 24
  targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number; attempts: number; durationMs: number; speed: number
  stopReason: 'Target matches reached' | 'Time limit reached' | 'Attempts limit reached' | 'User stop' | 'Interrupted by reload'; interrupted: boolean; matchCount: number; savedCount?: number; source?: 'vanity' | 'wordlist'
}

export interface VanityMatchDocument {
  id: string; userId: string; runId?: string; address: string; privateKey: string; matchedPattern: string; matchedLabel?: string; matchedPatternIds?: string[]; matchedLabels?: string[]; wordCount?: 12 | 24
  highlightRanges: Array<[number, number]>; attempts: number; elapsedMs: number; createdAt: string
  targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
}

export interface PortfolioDailySnapshotDocument {
  userId: string; dateKey: string; totalUsd: number; byChain: Record<string, number>; byCoin: Record<string, number>; stale: boolean; updatedAt: string
}

export interface AddressBookDocument {
  id: string; userId: string; address: string; addressLower: string; label: string; group: string; note: string; source: 'wallets' | 'activity' | 'manual'; updatedAt: string
}

export interface RecoveryHistoryDocument {
  id: string; userId: string; templateSignature: string; maskedPreview: string
  granularity: 'nibble' | 'byte'; engineMode: 'linear' | 'bsgs' | 'kangaroo'
  status: 'running' | 'paused' | 'stopped' | 'finished' | 'matched'
  workerCount: number; totalCombinations: string
  shardRanges: Array<{
    shardIndex: number; startIndex: string; endIndex: string; currentOffset: string
    nextStartIndex: string; remaining: string; isComplete: boolean
  }>
  overallNextStartIndex: string | null; evaluatedCount: string; testedCount: number
  elapsedMs: number; matchCount: number
  targetAddress?: string; targetPublicKey?: string; targetTxHash?: string
  kangarooMeta?: { expectedSteps: number; dpCount: number; lastRatePerSec: number }
  bsgsMeta?: { babySteps: number; giantStepsDone: number; maxGiantSteps: number; estMemoryKb: number }
  label?: string; createdAt: string; updatedAt: string
}

interface GlobalMongoCache {
  clientPromise: Promise<MongoClient> | null
  rateLimitIndexesEnsured: boolean
  walletAddressIndexesEnsured: boolean
  portfolioIndexesEnsured: boolean
  addressBookIndexesEnsured: boolean
  recoveryHistoryIndexesEnsured?: boolean
}

declare global {
  var __ledgerlyMongoCache: GlobalMongoCache | undefined
}

const cache: GlobalMongoCache = globalThis.__ledgerlyMongoCache ?? {
  clientPromise: null,
  rateLimitIndexesEnsured: false,
  walletAddressIndexesEnsured: false,
  portfolioIndexesEnsured: false,
  addressBookIndexesEnsured: false,
}

globalThis.__ledgerlyMongoCache = cache

export const getMongoClient = async (): Promise<MongoClient> => {
  const uri: string | undefined = process.env.MONGODB_URI?.trim()
  if (!uri) throw new Error('MONGODB_URI environment variable is not configured')
  if (!cache.clientPromise) {
    const client = new MongoClient(uri)
    cache.clientPromise = client.connect()
  }
  return cache.clientPromise
}

export const getMongoDb = async (): Promise<Db> => {
  const dbName: string | undefined = process.env.MONGODB_DB?.trim()
  if (!dbName) throw new Error('MONGODB_DB environment variable is not configured')
  const client: MongoClient = await getMongoClient()
  return client.db(dbName)
}

export const ensureWalletAddressStartupIndexes = async (col: Collection<WalletAddressDocument>): Promise<void> => {
  if (cache.walletAddressIndexesEnsured) return
  try {
    // Startup indexes: unique (userId, family, address), (userId, batchId), (userId, tracked), TTL none
    await Promise.all([
      col.createIndex(
        { userId: 1, family: 1, address: 1 },
        { unique: true, name: 'idx_wallet_addresses_user_family_address_unique' }
      ),
      col.createIndex(
        { userId: 1, batchId: 1 },
        { name: 'idx_wallet_addresses_user_batchId' }
      ),
      col.createIndex(
        { userId: 1, tracked: 1 },
        { name: 'idx_wallet_addresses_user_tracked' }
      ),
    ])
    const missingDocs = await col
      .find({ $or: [{ createdAt: { $exists: false } }, { createdAt: '' }, { updatedAt: { $exists: false } }, { updatedAt: '' }] })
      .toArray()
    for (const doc of missingDocs) {
      const fallbackCreated = doc.createdAt && doc.createdAt.trim().length > 0
        ? doc.createdAt
        : formatVietnamIsoTimestamp(doc._id.getTimestamp())
      const fallbackUpdated = doc.updatedAt && doc.updatedAt.trim().length > 0
        ? doc.updatedAt
        : fallbackCreated
      await writeWalletAddressRecord(col, {
        actionType: 'metadata-update',
        execute: (c) =>
          c.updateOne(
            { _id: doc._id },
            { $set: { createdAt: fallbackCreated, updatedAt: fallbackUpdated } }
          ),
      })
    }
    cache.walletAddressIndexesEnsured = true
  } catch {}
}

export const getWalletAddressesCollection = async (): Promise<Collection<WalletAddressDocument>> => {
  const db: Db = await getMongoDb()
  const rawCol = db.collection<WalletAddressDocument>('wallet_addresses')
  const guardedCol = wrapWalletAddressesCollectionWithGuard(rawCol)
  await ensureWalletAddressStartupIndexes(guardedCol)
  return guardedCol
}

export const getRateLimitsCollection = async (): Promise<Collection<RateLimitDocument>> => {
  const db: Db = await getMongoDb()
  const col = db.collection<RateLimitDocument>('rate_limits')
  if (!cache.rateLimitIndexesEnsured) {
    try {
      await Promise.all([
        col.createIndex({ key: 1 }, { unique: true, name: 'idx_rate_limits_key_unique' }),
        col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'idx_rate_limits_expiresAt_ttl' }),
      ])
      cache.rateLimitIndexesEnsured = true
    } catch {}
  }
  return col
}

export const getAppSettingsCollection = async (): Promise<Collection<AppSettingsDocument>> => {
  const db: Db = await getMongoDb()
  return db.collection<AppSettingsDocument>('app_settings')
}

export const getVanityPresetsCollection = async (): Promise<Collection<VanityPresetDocument>> => {
  const db: Db = await getMongoDb()
  return db.collection<VanityPresetDocument>('vanity_presets')
}

export const getVanityRunsCollection = async (): Promise<Collection<VanityRunDocument>> => {
  const db: Db = await getMongoDb()
  return db.collection<VanityRunDocument>('vanity_runs')
}

export const getVanityMatchesCollection = async (): Promise<Collection<VanityMatchDocument>> => {
  const db: Db = await getMongoDb()
  return db.collection<VanityMatchDocument>('vanity_matches')
}

export const getPortfolioSnapshotsCollection = async (): Promise<Collection<PortfolioDailySnapshotDocument>> => {
  const db: Db = await getMongoDb()
  const col = db.collection<PortfolioDailySnapshotDocument>('portfolio_daily_snapshots')
  if (!cache.portfolioIndexesEnsured) {
    try {
      await col.createIndex({ userId: 1, dateKey: 1 }, { unique: true, name: 'idx_portfolio_user_date_unique' })
      cache.portfolioIndexesEnsured = true
    } catch {}
  }
  return col
}

export const getAddressBookCollection = async (): Promise<Collection<AddressBookDocument>> => {
  const db: Db = await getMongoDb()
  const col = db.collection<AddressBookDocument>('address_book')
  if (!cache.addressBookIndexesEnsured) {
    try {
      await col.createIndex({ userId: 1, addressLower: 1 }, { unique: true, name: 'idx_address_book_user_addr_unique' })
      cache.addressBookIndexesEnsured = true
    } catch {}
  }
  return col
}

export const getRecoveryHistoryCollection = async (): Promise<Collection<RecoveryHistoryDocument>> => {
  const db: Db = await getMongoDb()
  const col = db.collection<RecoveryHistoryDocument>('recovery_history')
  if (!cache.recoveryHistoryIndexesEnsured) {
    try {
      await Promise.all([
        col.createIndex({ userId: 1, id: 1 }, { unique: true, name: 'idx_recovery_history_user_id_unique' }),
        col.createIndex({ userId: 1, updatedAt: -1 }, { name: 'idx_recovery_history_user_updatedAt' }),
      ])
      cache.recoveryHistoryIndexesEnsured = true
    } catch {}
  }
  return col
}
