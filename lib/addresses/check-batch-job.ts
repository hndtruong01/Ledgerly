// lib/addresses/check-batch-job.ts — Server-side batch balance check job store, UI-compatible filter matcher, and sequential 20-wallet chunked execution
import { randomUUID } from 'crypto'
import { z } from 'zod'
import { MANAGED_CHECK_BATCH_SIZE } from '@/lib/addresses/paged-check-runner'
import { fetchAddressBalanceQueued } from '@/lib/balance-fetcher'
import { normalizeChainSlug } from '@/lib/chains/registry'
import { getAppSettingsCollection, getWalletAddressesCollection, type WalletAddressDocument } from '@/lib/db/mongo'
import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
import { getDefaultRpcUrls } from '@/lib/rpc'
import {
  classifyRpcError,
  getCachedWalletBalance,
  getHourlyChecksRemaining,
  HOURLY_CHECK_CAP,
  type HourlyQuotaConfig,
  resolveEffectiveHourlyCap,
} from '@/lib/rpc-queue'
import { mergeBalancesMaps } from '@/lib/wallet-family-migration'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { hasPositiveBalance, type ChainConfig, type ChainRpcMap, type Erc20TokenConfig, type ShortBalanceStatus } from '@/types/wallet'
export const checkBatchFilterSchema = z.object({
  q: z.string().optional(), searchQuery: z.string().optional(),
  chain: z.string().optional(), chainFilter: z.string().optional(),
  type: z.enum(['all', 'seed', 'key', 'watch', 'eoa', 'contract', 'btc-address', 'unknown', 'not-checked']).optional(),
  typeFilter: z.enum(['all', 'seed', 'key', 'watch', 'eoa', 'contract', 'btc-address', 'unknown', 'not-checked']).optional(),
  batch: z.string().optional(), batchFilter: z.string().optional(),
  runId: z.string().optional(), runIdFilter: z.string().optional(),
  status: z.enum(['all', 'funded', 'zero', 'empty', 'fresh', 'active', 'not-checked', 'unchecked', 'errors', 'tracked']).optional(),
  statusFilter: z.enum(['all', 'funded', 'zero', 'empty', 'fresh', 'active', 'not-checked', 'unchecked', 'errors', 'tracked']).optional(),
  trackedOnly: z.boolean().optional(),
}).strict()

export const startCheckBatchSchema = z.object({
  walletIds: z.array(z.string().trim().min(1).max(160)).max(10_000).optional(),
  filter: checkBatchFilterSchema.optional(),
  chainOverride: z.string().trim().max(60).optional(),
  customRpcUrl: z.string().trim().max(500).optional(),
  hourlyQuotaCap: z.number().int().min(1).max(100_000).optional(),
  hourlyQuotaUnlimited: z.boolean().optional(),
  includeTokens: z.boolean().optional(),
  awaitCompletion: z.boolean().optional(),
}).strict()

export type CheckBatchFilterInput = z.infer<typeof checkBatchFilterSchema>
export type StartCheckBatchInput = z.infer<typeof startCheckBatchSchema>

export interface CheckBatchItemResult {
  id: string; address: string; label: string; chain: string; status: ShortBalanceStatus
  eth: string | null; usdt: string | null; usdc: string | null
  activityState?: 'Fresh' | 'Active'; endpointUsed: string | null; updatedAt: string | null; error: string | null
  errorCause?: 'rate_limited' | 'timeout' | 'bad_rpc'
  errorStatusCode?: number | null
}

export interface CheckBatchJobSnapshot {
  jobId: string; status: 'running' | 'completed' | 'cancelled' | 'quota_exhausted' | 'failed'
  createdAt: string; updatedAt: string; completedAt: string | null
  total: number; completed: number; chunkSize: number; currentChunk: number; totalChunks: number
  progressText: string; funded: number; zero: number; errors: number; cachedHits: number
  hourlyQuotaRemaining: number; hourlyQuotaCap: number; results: CheckBatchItemResult[]; errorMessage?: string | null
}

interface InternalJobEntry { snapshot: CheckBatchJobSnapshot; cancelled: boolean; promise: Promise<CheckBatchJobSnapshot> | null }

declare global {
  var __ledgerlyCheckBatchJobs: Map<string, InternalJobEntry> | undefined
}

const jobStore: Map<string, InternalJobEntry> = globalThis.__ledgerlyCheckBatchJobs ?? new Map<string, InternalJobEntry>()
globalThis.__ledgerlyCheckBatchJobs = jobStore

const extractDocBatchTag = (doc: WalletAddressDocument): string => {
  const m = doc.label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
  if (m?.[1]) return m[1].trim()
  const b = doc.label.trim().match(/^\[([^\]]+)\]\s*/)
  if (b?.[1]) return b[1].trim()
  const n = doc.label.trim().match(/^([A-Za-z0-9-]+?)[-_#\s]\d+$/)
  return n?.[1] ?? (doc.type === 'watch' ? 'Watch' : 'Manual')
}

export const filterWalletDocuments = (docs: readonly WalletAddressDocument[], filter?: CheckBatchFilterInput): WalletAddressDocument[] => {
  if (!filter) return [...docs]
  const q = (filter.q ?? filter.searchQuery ?? '').trim().toLowerCase()
  const rawChain = (filter.chain ?? filter.chainFilter ?? 'all').trim().toLowerCase()
  const chainFilter = rawChain === 'all' || !rawChain ? 'all' : normalizeChainSlug(rawChain)
  const typeFilter = filter.type ?? filter.typeFilter ?? 'all'
  const batchFilter = (filter.batch ?? filter.batchFilter ?? 'all').trim()
  const runIdFilter = (filter.runId ?? filter.runIdFilter ?? '').trim()
  const rawStatus = filter.status ?? filter.statusFilter ?? (filter.trackedOnly ? 'tracked' : 'all')
  const statusFilter = rawStatus === 'empty' ? 'zero' : rawStatus === 'unchecked' ? 'not-checked' : rawStatus

  return docs.filter((doc) => {
    if (filter.trackedOnly && !doc.tracked) return false
    if (runIdFilter && doc.runId !== runIdFilter) return false
    if (chainFilter !== 'all' && doc.chain.toLowerCase() !== chainFilter && !(doc.chains ?? []).some((c) => normalizeChainSlug(c) === chainFilter)) return false
    if (typeFilter === 'seed' || typeFilter === 'key' || typeFilter === 'watch') {
      if ((doc.type ?? (doc.tracked ? 'watch' : 'seed')) !== typeFilter) return false
    } else if (typeFilter === 'eoa' || typeFilter === 'contract') {
      const storedType = doc.chainTypes?.[chainFilter !== 'all' ? chainFilter : doc.chain] ?? doc.contractType
      if ((typeFilter === 'eoa' && storedType !== 'EOA') || (typeFilter === 'contract' && storedType !== 'Contract')) return false
    } else if (typeFilter === 'not-checked' || typeFilter === 'unknown') {
      const storedType = doc.chainTypes?.[chainFilter !== 'all' ? chainFilter : doc.chain] ?? doc.contractType
      if (storedType && storedType !== 'Unchecked' && storedType !== 'pending') return false
    } else if (typeFilter === 'btc-address' && (doc.chainFamily ?? inferChainFamily({ chain: doc.chain, address: doc.address })) !== 'bitcoin') return false

    const batchTag = extractDocBatchTag(doc)
    if (batchFilter !== 'all' && batchFilter !== '') {
      if (batchFilter === 'ungrouped' ? batchTag !== 'Manual' : (batchTag.toLowerCase() !== batchFilter.toLowerCase() && !(doc.tags ?? []).some((t) => t.toLowerCase() === batchFilter.toLowerCase()))) return false
    }
    if (q && !doc.label.toLowerCase().includes(q) && !doc.address.toLowerCase().includes(q) && !batchTag.toLowerCase().includes(q) && !doc.runId?.toLowerCase().includes(q)) return false
    if (statusFilter === 'tracked') return Boolean(doc.tracked)
    if (statusFilter !== 'all') {
      const snap = doc.balance ?? (doc.balances ? doc.balances[doc.chain] : undefined)
      if (!snap) return statusFilter === 'not-checked'
      const isErr = snap.status === 'error' || snap.status === 'rate_limited'
      if (statusFilter === 'errors') return isErr
      if (isErr) return false
      const ethVal = parseFloat(typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted) || 0
      const usdtVal = parseFloat(typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted) || 0
      const usdcVal = parseFloat(typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted) || 0
      const isFunded = ethVal > 0 || usdtVal > 0 || usdcVal > 0
      if (statusFilter === 'funded') return isFunded
      if (statusFilter === 'zero') return !isFunded
      const act = snap.activityState ?? (isFunded || (snap.nonce ?? 0) > 0 || (snap.txCount ?? 0) > 0 || Boolean(snap.hasCode) ? 'Active' : 'Fresh')
      return statusFilter === 'fresh' ? act === 'Fresh' : act === 'Active'
    }
    return true
  })
}

export const getCheckBatchJob = (jobId: string): CheckBatchJobSnapshot | null => {
  const entry = jobStore.get(jobId.trim())
  if (!entry) return null
  return { ...entry.snapshot, results: [...entry.snapshot.results] }
}

export const cancelCheckBatchJob = (jobId: string): CheckBatchJobSnapshot | null => {
  const entry = jobStore.get(jobId.trim())
  if (!entry) return null
  entry.cancelled = true
  if (entry.snapshot.status === 'running') {
    const nowIso = formatVietnamIsoTimestamp()
    entry.snapshot = { ...entry.snapshot, status: 'cancelled', updatedAt: nowIso, completedAt: nowIso, progressText: `Checked ${entry.snapshot.completed}/${entry.snapshot.total} (Cancelled)` }
  }
  return getCheckBatchJob(jobId)
}

export const startCheckBatchJob = async (input: StartCheckBatchInput): Promise<CheckBatchJobSnapshot> => {
  const col = await getWalletAddressesCollection()
  const allDocs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
  const idSet = input.walletIds?.length ? new Set(input.walletIds.map((id) => id.trim().toLowerCase())) : null
  const targetDocs = idSet
    ? allDocs.filter((d) => idSet.has(d.id.toLowerCase()) || idSet.has(d.address.toLowerCase()) || idSet.has(`${d.chain.toLowerCase()}:${d.address.toLowerCase()}`))
    : filterWalletDocuments(allDocs, input.filter)

  const defaultRpcUrls = getDefaultRpcUrls()
  let customChains: ChainConfig[] = [], tokens: Erc20TokenConfig[] = [], rpcUrls: ChainRpcMap = { ...defaultRpcUrls }
  try {
    const settingsDoc = await (await getAppSettingsCollection()).findOne({ key: 'global' })
    if (settingsDoc) {
      if (Array.isArray(settingsDoc.customChains)) customChains = [...settingsDoc.customChains]
      if (Array.isArray(settingsDoc.tokens)) tokens = [...settingsDoc.tokens]
      if (settingsDoc.rpcUrls && typeof settingsDoc.rpcUrls === 'object') rpcUrls = { ...rpcUrls, ...settingsDoc.rpcUrls }
    }
  } catch {}

  const explicitCustomRpc = input.customRpcUrl?.trim() || undefined
  const customCap: HourlyQuotaConfig = input.hourlyQuotaUnlimited ? 'unlimited' : (input.hourlyQuotaCap ?? null)
  const baseQuotaOpts = { customRpcUrl: explicitCustomRpc, customCap }
  const initialCap = resolveEffectiveHourlyCap(baseQuotaOpts)

  const jobId = `chk_${randomUUID().replace(/-/g, '').slice(0, 16)}`, nowIso = formatVietnamIsoTimestamp()
  const total = targetDocs.length, totalChunks = Math.max(1, Math.ceil(total / MANAGED_CHECK_BATCH_SIZE))
  const jobEntry: InternalJobEntry = {
    cancelled: false, promise: null,
    snapshot: {
      jobId, status: total === 0 ? 'completed' : 'running', createdAt: nowIso, updatedAt: nowIso, completedAt: total === 0 ? nowIso : null,
      total, completed: 0, chunkSize: MANAGED_CHECK_BATCH_SIZE, currentChunk: total === 0 ? 0 : 1, totalChunks: total === 0 ? 0 : totalChunks,
      progressText: `Checked 0/${total}`, funded: 0, zero: 0, errors: 0, cachedHits: 0,
      hourlyQuotaRemaining: getHourlyChecksRemaining(baseQuotaOpts), hourlyQuotaCap: typeof initialCap === 'number' ? initialCap : HOURLY_CHECK_CAP, results: [],
    },
  }
  jobStore.set(jobId, jobEntry)
  if (total === 0) return getCheckBatchJob(jobId)!

  const runJob = async (): Promise<CheckBatchJobSnapshot> => {
    try {
      for (let offset = 0; offset < total; offset += MANAGED_CHECK_BATCH_SIZE) {
        if (jobEntry.cancelled) break
        jobEntry.snapshot.currentChunk = Math.floor(offset / MANAGED_CHECK_BATCH_SIZE) + 1
        for (const doc of targetDocs.slice(offset, offset + MANAGED_CHECK_BATCH_SIZE)) {
          if (jobEntry.cancelled) break
          const targetChain = normalizeChainSlug(input.chainOverride && input.chainOverride !== 'all' ? input.chainOverride : doc.chain, doc.chainFamily, doc.address)
          const chainCustomRpc = explicitCustomRpc ?? (rpcUrls[targetChain] && rpcUrls[targetChain] !== defaultRpcUrls[targetChain] ? rpcUrls[targetChain] : undefined)
          const quotaOpts = { customRpcUrl: chainCustomRpc, customCap }
          const effectiveCap = resolveEffectiveHourlyCap(quotaOpts)
          const wasCachedFresh = Boolean(getCachedWalletBalance(targetChain, doc.address)?.isFresh)
          if (!wasCachedFresh && typeof effectiveCap === 'number' && getHourlyChecksRemaining(quotaOpts) <= 0) {
            jobEntry.snapshot.status = 'quota_exhausted'; jobEntry.snapshot.errorMessage = `Hourly limit of ${effectiveCap} address checks reached`; break
          }
          const res = await fetchAddressBalanceQueued({ address: doc.address, chain: targetChain, customChains, tokens, rpcUrls: explicitCustomRpc ? { ...rpcUrls, [targetChain]: explicitCustomRpc } : rpcUrls, customRpcUrl: chainCustomRpc, bypassCache: false, includeTokens: Boolean(input.includeTokens), consumeQuota: true })
          if (wasCachedFresh) jobEntry.snapshot.cachedHits += 1
          jobEntry.snapshot.completed += 1
          const isErr = res.status === 'Rate limited' || res.status === 'Offline', isFun = !isErr && hasPositiveBalance(res)
          if (isErr) jobEntry.snapshot.errors += 1; else if (isFun) jobEntry.snapshot.funded += 1; else jobEntry.snapshot.zero += 1
          const classified = isErr ? classifyRpcError(res.errorTooltip || res.status) : null
          jobEntry.snapshot.results.push({ id: doc.id, address: doc.address, label: doc.label, chain: targetChain, status: res.status, eth: res.eth, usdt: res.usdt, usdc: res.usdc, ...(res.activityState ? { activityState: res.activityState } : {}), endpointUsed: res.endpointUsed, updatedAt: res.updatedAt, error: res.errorTooltip, ...(classified ? { errorCause: classified.cause, errorStatusCode: classified.statusCode } : {}) })
          if (res.snapshot) {
            try {
              const mergedBalances = mergeBalancesMaps(doc.balances, undefined, doc.balance, doc.chain, res.snapshot, targetChain)
              await writeWalletAddressRecord(col, { actionType: 'metadata-update', execute: (c) => c.updateOne({ id: doc.id }, { $set: { balance: res.snapshot, balances: mergedBalances, updatedAt: formatVietnamIsoTimestamp() } }) })
            } catch {}
          }
          jobEntry.snapshot.hourlyQuotaRemaining = getHourlyChecksRemaining(quotaOpts)
          jobEntry.snapshot.updatedAt = formatVietnamIsoTimestamp()
          jobEntry.snapshot.progressText = `Checked ${jobEntry.snapshot.completed}/${total}`
        }
        if (jobEntry.snapshot.status === 'quota_exhausted' || jobEntry.cancelled) break
      }
      const endIso = formatVietnamIsoTimestamp()
      jobEntry.snapshot.updatedAt = endIso; jobEntry.snapshot.completedAt = endIso; jobEntry.snapshot.hourlyQuotaRemaining = getHourlyChecksRemaining(baseQuotaOpts)
      if (jobEntry.cancelled) { jobEntry.snapshot.status = 'cancelled'; jobEntry.snapshot.progressText = `Checked ${jobEntry.snapshot.completed}/${total} (Cancelled)` }
      else if (jobEntry.snapshot.status === 'running') { jobEntry.snapshot.status = 'completed'; jobEntry.snapshot.progressText = `Checked ${jobEntry.snapshot.completed}/${total}` }
    } catch (err: unknown) {
      jobEntry.snapshot.status = 'failed'; jobEntry.snapshot.errorMessage = err instanceof Error ? err.message : 'Batch balance check failed'
      jobEntry.snapshot.updatedAt = formatVietnamIsoTimestamp(); jobEntry.snapshot.completedAt = jobEntry.snapshot.updatedAt
    }
    return getCheckBatchJob(jobId)!
  }

  jobEntry.promise = runJob()
  return input.awaitCompletion ? await jobEntry.promise : getCheckBatchJob(jobId)!
}
