// lib/storage-management.ts — Storage soft limit config, cleanup suggestions analyzer, database size estimator, and implicit Watchlist detector
import { buildWalletAddressProfile } from '@/lib/wallet-analytics-traits'
import type { AnalyzableWalletInput } from '@/lib/wallet-analytics-types'
import { hasPositiveBalance, type RowBalanceState, type TrackedAddress, type UnifiedWalletRow, type Wallet } from '@/types/wallet'

export const STORAGE_MANAGEMENT_CONFIG_KEY = 'ledgerly.storage_config.v1'
export const STORAGE_BANNER_DISMISSED_KEY = 'ledgerly.storage_banner_dismissed.v1'

export interface StorageManagementConfig {
  softLimit: number
  cleanupSpecialnessThreshold: number
  cleanupMinAgeDays: number
  autoSaveLowSpecialnessLimit: number
}

export const DEFAULT_STORAGE_MANAGEMENT_CONFIG: StorageManagementConfig = {
  softLimit: 5000,
  cleanupSpecialnessThreshold: 20,
  cleanupMinAgeDays: 30,
  autoSaveLowSpecialnessLimit: 200,
}

export interface CleanupCandidateItem {
  row: UnifiedWalletRow
  specialnessScore: number
  traitProbabilityReadout: string
  ageDays: number
}

export interface StorageBreakdownSummary {
  totalCount: number
  vaultCount: number
  watchlistCount: number
  explicitWatchlistCount: number
  implicitWatchlistCount: number
  fundedCount: number
  trackedCount: number
  cleanupEligibleCount: number
  cleanupCandidates: CleanupCandidateItem[]
  implicitWatchlistItems: TrackedAddress[]
  estimatedBytes: number
  estimatedSizeFormatted: string
  softLimit: number
  approachingThreshold: number
  usageRatio: number
  isApproachingLimit: boolean
  isExceedingLimit: boolean
}

export const readStorageManagementConfig = (): StorageManagementConfig => {
  if (typeof window === 'undefined') return { ...DEFAULT_STORAGE_MANAGEMENT_CONFIG }
  try {
    const raw = window.localStorage.getItem(STORAGE_MANAGEMENT_CONFIG_KEY)
    if (!raw) return { ...DEFAULT_STORAGE_MANAGEMENT_CONFIG }
    const parsed = JSON.parse(raw) as Partial<StorageManagementConfig>
    return {
      softLimit: Math.max(100, Math.min(500_000, Math.round(Number(parsed.softLimit) || DEFAULT_STORAGE_MANAGEMENT_CONFIG.softLimit))),
      cleanupSpecialnessThreshold: Math.max(0, Math.min(100, Math.round(Number(parsed.cleanupSpecialnessThreshold) ?? DEFAULT_STORAGE_MANAGEMENT_CONFIG.cleanupSpecialnessThreshold))),
      cleanupMinAgeDays: Math.max(0, Math.min(3650, Math.round(Number(parsed.cleanupMinAgeDays) ?? DEFAULT_STORAGE_MANAGEMENT_CONFIG.cleanupMinAgeDays))),
      autoSaveLowSpecialnessLimit: Math.max(10, Math.min(50_000, Math.round(Number(parsed.autoSaveLowSpecialnessLimit) || DEFAULT_STORAGE_MANAGEMENT_CONFIG.autoSaveLowSpecialnessLimit))),
    }
  } catch {
    return { ...DEFAULT_STORAGE_MANAGEMENT_CONFIG }
  }
}

export const writeStorageManagementConfig = (patch: Partial<StorageManagementConfig>): StorageManagementConfig => {
  const current = readStorageManagementConfig()
  const next: StorageManagementConfig = {
    softLimit: Math.max(100, Math.min(500_000, Math.round(patch.softLimit ?? current.softLimit))),
    cleanupSpecialnessThreshold: Math.max(0, Math.min(100, Math.round(patch.cleanupSpecialnessThreshold ?? current.cleanupSpecialnessThreshold))),
    cleanupMinAgeDays: Math.max(0, Math.min(3650, Math.round(patch.cleanupMinAgeDays ?? current.cleanupMinAgeDays))),
    autoSaveLowSpecialnessLimit: Math.max(10, Math.min(50_000, Math.round(patch.autoSaveLowSpecialnessLimit ?? current.autoSaveLowSpecialnessLimit))),
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_MANAGEMENT_CONFIG_KEY, JSON.stringify(next))
    } catch {}
  }
  return next
}

export const formatEstimatedBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const computeAddressSpecialnessScore = (address: string, chainFamily: string = 'evm'): { score: number; readout: string } => {
  const input: AnalyzableWalletInput = {
    id: address,
    label: address,
    address,
    chain: chainFamily === 'evm' ? 'ethereum' : chainFamily,
    chainFamily,
    source: 'vault',
  }
  const profile = buildWalletAddressProfile(input)
  return { score: profile.specialnessScore, readout: profile.traitProbabilityReadout }
}

export const computeStorageBreakdown = (params: {
  rows: readonly UnifiedWalletRow[]
  wallets: readonly Wallet[]
  trackedAddresses: readonly TrackedAddress[]
  resolvedBalances?: Record<string, RowBalanceState>
  config?: StorageManagementConfig
}): StorageBreakdownSummary => {
  const cfg = params.config ?? readStorageManagementConfig()
  const resolvedBalances = params.resolvedBalances ?? {}
  const nowMs = Date.now()
  const msPerDay = 1000 * 60 * 60 * 24

  let fundedCount = 0
  let trackedCount = 0
  const cleanupCandidates: CleanupCandidateItem[] = []

  for (const row of params.rows) {
    const bal = resolvedBalances[row.rowKey]
    const isFunded = hasPositiveBalance(bal) || Boolean(
      row.persistedBalance &&
      ((parseFloat(row.persistedBalance.eth.formatted) || 0) > 0 ||
        (parseFloat(row.persistedBalance.usdt.formatted) || 0) > 0 ||
        (parseFloat(row.persistedBalance.usdc.formatted) || 0) > 0)
    )
    if (isFunded) fundedCount += 1
    if (row.isTracked) trackedCount += 1

    const createdMs = Date.parse(row.createdAt)
    const ageDays = Number.isFinite(createdMs) ? Math.max(0, Math.floor((nowMs - createdMs) / msPerDay)) : 0

    if (!isFunded && !row.isTracked && ageDays >= cfg.cleanupMinAgeDays) {
      const { score, readout } = computeAddressSpecialnessScore(row.address, row.chainFamily)
      if (score < cfg.cleanupSpecialnessThreshold) {
        cleanupCandidates.push({
          row,
          specialnessScore: score,
          traitProbabilityReadout: readout,
          ageDays,
        })
      }
    }
  }

  const implicitWatchlistItems = params.trackedAddresses.filter((t) => t.tracked && (Boolean(t.isInternalBatch) || !t.trackedAt || Boolean(t.isVaultRecovery)))
  const explicitWatchlistCount = params.trackedAddresses.filter((t) => t.tracked && !t.isInternalBatch && !t.isVaultRecovery && Boolean(t.trackedAt)).length

  // Estimate MongoDB + local storage footprint (~680 bytes per wallet metadata + ~420 bytes per secret)
  const secretRowsCount = params.wallets.filter((w) => w.hasSecret).length
  const estimatedBytes = params.rows.length * 680 + secretRowsCount * 420
  const totalCount = params.rows.length
  const approachingThreshold = Math.ceil(cfg.softLimit * 0.9)

  return {
    totalCount,
    vaultCount: params.wallets.length,
    watchlistCount: params.trackedAddresses.filter((t) => t.tracked).length,
    explicitWatchlistCount,
    implicitWatchlistCount: implicitWatchlistItems.length,
    fundedCount,
    trackedCount,
    cleanupEligibleCount: cleanupCandidates.length,
    cleanupCandidates,
    implicitWatchlistItems,
    estimatedBytes,
    estimatedSizeFormatted: formatEstimatedBytes(estimatedBytes),
    softLimit: cfg.softLimit,
    approachingThreshold,
    usageRatio: cfg.softLimit > 0 ? totalCount / cfg.softLimit : 0,
    isApproachingLimit: totalCount >= approachingThreshold,
    isExceedingLimit: totalCount >= cfg.softLimit,
  }
}
