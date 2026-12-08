// lib/update-detection.ts — Pure build-ID comparison, 10-minute visibility check throttle, and unsafe-reload confirmation helpers
import { deriveShortCommitSha, normalizeAppVersion, type BuildVersionInfo } from '@/lib/app-version'

export const UPDATE_CHECK_THROTTLE_MS = 10 * 60 * 1000

export interface UpdateComparisonResult {
  hasUpdate: boolean
  localBuildId: string
  remote: BuildVersionInfo | null
  bannerText: string | null
}

export interface VisibilityCheckInput {
  visibilityState: string
  lastCheckedAtMs: number | null
  nowMs: number
  throttleMs?: number
}

export interface ReloadSafetyInput {
  vanityRunActive: boolean
  queuedSavesCount: number
}

export type ReloadSafetyReason = 'safe' | 'vanity_running' | 'saves_queued' | 'both'

export interface ReloadSafetyDecision {
  needsConfirmation: boolean
  reason: ReloadSafetyReason
  warningMessage: string | null
}

export const parseVersionApiPayload = (raw: unknown): BuildVersionInfo | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const rec = Object.fromEntries(Object.entries(raw))
  const version = typeof rec.version === 'string' ? normalizeAppVersion(rec.version) : ''
  const sha = typeof rec.sha === 'string' ? deriveShortCommitSha(rec.sha) : ''
  const buildId = typeof rec.buildId === 'string' ? rec.buildId.trim() : ''
  const buildTime = typeof rec.buildTime === 'string' ? rec.buildTime.trim() : ''
  if (!version || !sha || !buildId || !buildTime) return null
  return { version, sha, buildId, buildTime }
}

export const formatNewVersionBannerText = (remote: Pick<BuildVersionInfo, 'version' | 'sha'>): string => {
  const cleanVer = normalizeAppVersion(remote.version) || '0.0.0'
  const cleanSha = deriveShortCommitSha(remote.sha)
  return `New version available (v${cleanVer} · ${cleanSha})`
}

export const compareBuildVersions = (
  localBuildId: string,
  remote: BuildVersionInfo | null,
): UpdateComparisonResult => {
  const localId = localBuildId.trim()
  if (!remote || !localId || !remote.buildId.trim()) {
    return {
      hasUpdate: false,
      localBuildId: localId,
      remote,
      bannerText: null,
    }
  }
  const hasUpdate = remote.buildId.trim() !== localId
  return {
    hasUpdate,
    localBuildId: localId,
    remote,
    bannerText: hasUpdate ? formatNewVersionBannerText(remote) : null,
  }
}

export const shouldCheckOnVisibilityChange = (input: VisibilityCheckInput): boolean => {
  if (input.visibilityState !== 'visible') return false
  if (input.lastCheckedAtMs === null) return true
  const interval = Math.max(0, input.throttleMs ?? UPDATE_CHECK_THROTTLE_MS)
  return input.nowMs - input.lastCheckedAtMs >= interval
}

export const evaluateReloadSafety = (input: ReloadSafetyInput): ReloadSafetyDecision => {
  const runActive = input.vanityRunActive
  const queued = Math.max(0, Math.floor(input.queuedSavesCount))
  if (runActive && queued > 0) {
    return {
      needsConfirmation: true,
      reason: 'both',
      warningMessage:
        'A Vanity run is active and saves are still queued. Reloading now will lose active state and unsaved in-memory results will be lost.',
    }
  }
  if (runActive) {
    return {
      needsConfirmation: true,
      reason: 'vanity_running',
      warningMessage:
        'A Vanity run is currently active. Reloading now will stop the search and unsaved in-memory results will be lost.',
    }
  }
  if (queued > 0) {
    return {
      needsConfirmation: true,
      reason: 'saves_queued',
      warningMessage:
        'Saves are currently queued. Reloading now will interrupt saving and unsaved in-memory results will be lost.',
    }
  }
  return {
    needsConfirmation: false,
    reason: 'safe',
    warningMessage: null,
  }
}
