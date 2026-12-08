// lib/app-version.ts — Pure build-version formatting, short commit SHA derivation, build ID generation, and Vietnam-time display helpers
import { formatVietnamDisplayDateTime } from '@/lib/vietnam-time'

export const LOCAL_DEV_SHA = 'dev'

export interface BuildVersionInfo {
  version: string
  sha: string
  buildId: string
  buildTime: string
}

export interface BuildVersionInput {
  version?: string | null
  commitSha?: string | null
  buildTime?: string | null
}

export const normalizeAppVersion = (rawVersion?: string | null): string => {
  if (typeof rawVersion !== 'string') return ''
  return rawVersion.trim().replace(/^v/i, '')
}

export const deriveShortCommitSha = (rawSha?: string | null): string => {
  if (typeof rawSha !== 'string') return LOCAL_DEV_SHA
  const cleaned = rawSha.trim().replace(/[^0-9a-zA-Z]/g, '')
  if (!cleaned) return LOCAL_DEV_SHA
  return cleaned.slice(0, 7).toLowerCase()
}

export const normalizeBuildTimeIso = (rawBuildTime?: string | null, fallbackIso: string = new Date().toISOString()): string => {
  if (typeof rawBuildTime !== 'string' || !rawBuildTime.trim()) return fallbackIso
  const parsedMs = Date.parse(rawBuildTime.trim())
  if (!Number.isFinite(parsedMs)) return fallbackIso
  return new Date(parsedMs).toISOString()
}

export const deriveBuildId = (input: { version: string; sha: string; buildTime: string }): string => {
  const ver = normalizeAppVersion(input.version) || '0.0.0'
  const sha = deriveShortCommitSha(input.sha)
  const compactTime = input.buildTime.replace(/\.\d+Z$/, 'Z').replace(/[-:.]/g, '').slice(0, 16)
  return `${ver}-${sha}-${compactTime || 'local'}`
}

export const deriveBuildVersionInfo = (input: BuildVersionInput = {}): BuildVersionInfo => {
  const version = normalizeAppVersion(input.version) || '0.0.0'
  const sha = deriveShortCommitSha(input.commitSha)
  const buildTime = normalizeBuildTimeIso(input.buildTime)
  const buildId = deriveBuildId({ version, sha, buildTime })
  return { version, sha, buildId, buildTime }
}

export const formatVersionTagLabel = (info: Pick<BuildVersionInfo, 'version' | 'sha'>): string => {
  const ver = normalizeAppVersion(info.version)
  if (!ver || info.sha === LOCAL_DEV_SHA) return LOCAL_DEV_SHA
  return `v${ver}`
}

export const formatBuildTimeVietnam = (buildTime?: string | null): string => {
  if (typeof buildTime !== 'string' || !buildTime.trim()) return '—'
  const parsedMs = Date.parse(buildTime.trim())
  if (!Number.isFinite(parsedMs)) return '—'
  return `${formatVietnamDisplayDateTime(parsedMs)} (UTC+7)`
}

export const formatVersionCopyText = (info: BuildVersionInfo): string => {
  const ver = normalizeAppVersion(info.version) || '0.0.0'
  const vnTime = formatBuildTimeVietnam(info.buildTime)
  return `Ledgerly v${ver} (${info.sha}) · Built ${vnTime} · Build ID ${info.buildId}`
}

export const getClientBuildVersionInfo = (): BuildVersionInfo => {
  const version = normalizeAppVersion(process.env.NEXT_PUBLIC_APP_VERSION)
  const sha = deriveShortCommitSha(process.env.NEXT_PUBLIC_GIT_SHA)
  const buildTimeRaw = process.env.NEXT_PUBLIC_BUILD_TIME?.trim() ?? ''
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID?.trim() ?? ''
  if (version && buildId && buildTimeRaw) {
    return {
      version,
      sha,
      buildId,
      buildTime: normalizeBuildTimeIso(buildTimeRaw, buildTimeRaw),
    }
  }
  return {
    version: version || '0.0.0',
    sha: LOCAL_DEV_SHA,
    buildId: buildId || LOCAL_DEV_SHA,
    buildTime: buildTimeRaw,
  }
}
