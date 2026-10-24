// components/vault/vanity-link-bar.tsx — Suspense-wrapped URL query reader, "Loaded from link" banner, Copy link button, Keep URL in sync toggle, and 1500-char warning
'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { AlertTriangle, Check, Copy, Link2, X } from 'lucide-react'
import type { SavedVanityPreset } from '@/lib/vanity-presets'
import {
  buildVanityShareQuery,
  buildVanityShareUrl,
  parseVanitySearchParams,
  type VanityShareableState,
  type VanityUrlParseResult,
  WARN_URL_LENGTH,
} from '@/lib/vanity-url'

const URL_SYNC_STORAGE_KEY = 'ledgerly.vanity.urlSync.v1'

const loadKeepUrlInSyncPref = (): boolean => {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(URL_SYNC_STORAGE_KEY)
    return raw === null ? true : raw === '1' || raw === 'true'
  } catch {
    return true
  }
}

interface VanityQueryReaderProps {
  savedPresets: SavedVanityPreset[]
  onLoaded: (res: VanityUrlParseResult) => void
  onReadComplete: () => void
}

const VanityQueryReader = ({ savedPresets, onLoaded, onReadComplete }: VanityQueryReaderProps): null => {
  const searchParams = useSearchParams()
  const hasReadRef = useRef<boolean>(false)

  useEffect(() => {
    if (hasReadRef.current) return
    hasReadRef.current = true
    const parsed = parseVanitySearchParams(searchParams, savedPresets)
    if (parsed.hasAnyParam) {
      onLoaded(parsed)
    }
    onReadComplete()
  }, [searchParams, savedPresets, onLoaded, onReadComplete])

  return null
}

export interface VanityLinkBarProps {
  shareState: VanityShareableState
  savedPresets: SavedVanityPreset[]
  onApplyParsedUrl: (res: VanityUrlParseResult) => void
}

export const VanityLinkBar = ({
  shareState,
  savedPresets,
  onApplyParsedUrl,
}: VanityLinkBarProps): React.ReactElement => {
  const [bannerData, setBannerData] = useState<VanityUrlParseResult | null>(null)
  const [keepUrlInSync, setKeepUrlInSync] = useState<boolean>(() => loadKeepUrlInSyncPref())
  const [initialReadDone, setInitialReadDone] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)

  const originPath =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.hash || ''}`
      : 'https://ledgerly.local/vanity'

  const queryString = useMemo(() => buildVanityShareQuery(shareState), [shareState])
  const fullUrl = useMemo(() => buildVanityShareUrl(originPath, shareState), [originPath, shareState])
  const urlLength = fullUrl.length
  const exceedsLengthWarn = urlLength > WARN_URL_LENGTH

  useEffect(() => {
    if (!keepUrlInSync || !initialReadDone || typeof window === 'undefined') return
    const timer = window.setTimeout(() => {
      const hash = window.location.hash || ''
      const nextRelative = `${window.location.pathname}${queryString ? `?${queryString}` : ''}${hash}`
      window.history.replaceState(null, '', nextRelative)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [keepUrlInSync, initialReadDone, queryString])

  const handleToggleUrlSync = (checked: boolean): void => {
    setKeepUrlInSync(checked)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(URL_SYNC_STORAGE_KEY, checked ? '1' : '0')
      } catch {
        // Ignore storage write errors
      }
    }
  }

  const handleLoadedFromUrl = (res: VanityUrlParseResult): void => {
    setBannerData(res)
    onApplyParsedUrl(res)
  }

  const handleCopyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(fullUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-3">
      <Suspense fallback={null}>
        <VanityQueryReader
          savedPresets={savedPresets}
          onLoaded={handleLoadedFromUrl}
          onReadComplete={() => setInitialReadDone(true)}
        />
      </Suspense>

      {bannerData && (bannerData.applied.length > 0 || bannerData.ignored.length > 0) && (
        <div
          role="status"
          className="p-3.5 rounded-lg border border-sky-500/50 bg-sky-950/30 text-xs flex items-start justify-between gap-3"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-sky-300">
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>Loaded from link (Read once on load · Press Start when ready)</span>
            </div>
            {bannerData.applied.length > 0 && (
              <p className="text-slate-200 font-mono text-[11px]">
                <span className="text-emerald-300 font-semibold">Applied:</span>{' '}
                {bannerData.applied.join(' · ')}
              </p>
            )}
            {bannerData.ignored.length > 0 && (
              <p className="text-slate-300 font-mono text-[11px]">
                <span className="text-amber-300 font-semibold">Ignored:</span>{' '}
                {bannerData.ignored.join(' · ')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBannerData(null)}
            aria-label="Dismiss Loaded from link banner"
            className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
            title="Copy shareable URL with current patterns and settings (never keys, addresses, or results)"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied link' : 'Copy link'}</span>
          </button>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepUrlInSync}
              onChange={(e) => handleToggleUrlSync(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer"
            />
            <span>Keep URL in sync</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className={exceedsLengthWarn ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
            Link length: {urlLength} chars
          </span>
          {exceedsLengthWarn && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/70 border border-amber-600/60 text-amber-300">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>Warning: Link exceeds {WARN_URL_LENGTH} characters</span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
