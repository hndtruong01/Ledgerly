// app/api/version/route.ts — Public no-store version endpoint returning only version, short sha, buildId, and buildTime
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { deriveBuildVersionInfo, deriveShortCommitSha, normalizeAppVersion, type BuildVersionInfo } from '@/lib/app-version'

export const dynamic = 'force-dynamic'

const SERVER_BOOT_ISO = new Date().toISOString()

const readServerPackageVersion = (): string => {
  try {
    const raw = readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const rec = Object.fromEntries(Object.entries(parsed))
      if (typeof rec.version === 'string') return normalizeAppVersion(rec.version) || '0.0.0'
    }
  } catch {
    // Fallback below
  }
  return '0.0.0'
}

const resolveServerBuildInfo = (): BuildVersionInfo => {
  const injectedVersion = normalizeAppVersion(process.env.NEXT_PUBLIC_APP_VERSION)
  const injectedSha = process.env.NEXT_PUBLIC_GIT_SHA?.trim()
  const injectedBuildId = process.env.NEXT_PUBLIC_BUILD_ID?.trim()
  const injectedBuildTime = process.env.NEXT_PUBLIC_BUILD_TIME?.trim()
  if (injectedVersion && injectedSha && injectedBuildId && injectedBuildTime) {
    return {
      version: injectedVersion,
      sha: deriveShortCommitSha(injectedSha),
      buildId: injectedBuildId,
      buildTime: injectedBuildTime,
    }
  }
  return deriveBuildVersionInfo({
    version: readServerPackageVersion(),
    commitSha: process.env.VERCEL_GIT_COMMIT_SHA,
    buildTime: SERVER_BOOT_ISO,
  })
}

export async function GET(): Promise<NextResponse> {
  const info = resolveServerBuildInfo()
  return NextResponse.json(
    {
      version: info.version,
      sha: info.sha,
      buildId: info.buildId,
      buildTime: info.buildTime,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    },
  )
}
