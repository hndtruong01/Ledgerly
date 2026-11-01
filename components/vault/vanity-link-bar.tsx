// components/vault/vanity-link-bar.tsx — Vanity URL state sync bar with Loaded-from-link banner, Copy Link, and Copy Auto-Start Link with delay selector
'use client'

import { useMemo, useState } from 'react'
import { CopyLinkButton, LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import { useUrlState, type VanityUrlState } from '@/lib/url-state'
import type { VanityPatternInput, VanityStopMode } from '@/lib/vanity'
import type { SavedVanityPreset } from '@/lib/vanity-presets'

interface VanityLinkBarProps {
  shareState: {
    patterns: VanityPatternInput[]
    workerCount: number
    stopMode: VanityStopMode
    targetMatches: number
    targetSeconds?: number
    maxRunMinutes: number
    maxAttemptsCap: number
    autoSaveMatches?: boolean
    sort?: string
    histSort?: string
  }
  savedPresets: SavedVanityPreset[]
  onApplyParsedUrl: (state: Partial<VanityUrlState>) => void
}

const DELAY_OPTIONS = [1, 3, 5, 10, 30] as const

export const VanityLinkBar = ({
  shareState,
  savedPresets,
  onApplyParsedUrl,
}: VanityLinkBarProps): React.ReactElement => {
  const [autoDelay, setAutoDelay] = useState<number>(3)

  const urlStateInput = useMemo<Partial<VanityUrlState>>(
    () => ({
      patterns: shareState.patterns.slice(0, 30).map((p, idx) => ({
        id: p.id || `pat-${idx}`,
        mode: p.mode ?? 'prefix',
        prefix: p.prefix,
        suffix: p.suffix,
        ...(p.length !== undefined ? { length: p.length } : {}),
        ...(p.charCounts ? { charCounts: p.charCounts } : {}),
        ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}),
        ...(p.freeChars ? { freeChars: true } : {}),
        ...(p.caseSensitive ? { caseSensitive: true } : {}),
        ...(p.label?.trim() ? { label: p.label.trim().slice(0, 30) } : {}),
      })),
      workers: shareState.workerCount,
      stop: shareState.stopMode,
      n: shareState.targetMatches,
      secs: shareState.targetSeconds ?? 30,
      t: shareState.maxRunMinutes,
      max: shareState.maxAttemptsCap,
      save: Boolean(shareState.autoSaveMatches),
      ...(shareState.sort ? { sort: shareState.sort } : {}),
      ...(shareState.histSort ? { histSort: shareState.histSort } : {}),
    }),
    [shareState]
  )

  const { loadedFromLink, appliedParts, ignoredParts, dismissBanner, shareUrl } = useUrlState(
    'vanity',
    urlStateInput,
    (parsed) => {
      const s = parsed.state
      if (s.preset) {
        const matched = savedPresets.find((p) => p.name.toLowerCase() === s.preset.toLowerCase())
        if (matched) {
          onApplyParsedUrl({
            patterns: matched.patterns.slice(0, 30).map((p, idx) => ({
              id: p.id || `pat-${idx}`,
              mode: p.mode ?? 'prefix',
              prefix: p.prefix,
              suffix: p.suffix,
              ...(p.length !== undefined ? { length: p.length } : {}),
              ...(p.charCounts ? { charCounts: p.charCounts } : {}),
              ...(p.charCountComparator ? { charCountComparator: p.charCountComparator } : {}),
              ...(p.freeChars ? { freeChars: true } : {}),
              ...(p.caseSensitive ? { caseSensitive: true } : {}),
              ...(p.label?.trim() ? { label: p.label.trim().slice(0, 30) } : {}),
            })),
            workers: matched.workerCount,
            stop: matched.stopMode,
            n: matched.targetMatches,
            secs: matched.targetSeconds,
            t: matched.maxRunMinutes,
            max: matched.maxAttemptsCap,
            save: s.save,
          })
          return
        }
      }
      onApplyParsedUrl(s)
    }
  )

  const autoStartShareUrl = useMemo(() => {
    const sep = shareUrl.includes('?') ? '&' : '?v=1&'
    const base = shareUrl.replace(/[?&](autostart|delay)=[^&]*/g, '')
    return `${base}${sep}autostart=1&delay=${autoDelay}${shareState.autoSaveMatches ? '&save=1' : ''}`
  }, [shareUrl, autoDelay, shareState.autoSaveMatches])

  return (
    <div className="space-y-3">
      <LoadedFromLinkBanner
        visible={loadedFromLink}
        appliedParts={appliedParts}
        ignoredParts={ignoredParts}
        onDismiss={dismissBanner}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <CopyLinkButton shareUrl={shareUrl} label="Copy Vanity Link" />

          <div className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-950/30 px-2 py-1">
            <label htmlFor="vanity-autostart-delay" className="text-[11px] text-indigo-200 font-medium">
              Auto-start delay:
            </label>
            <select
              id="vanity-autostart-delay"
              value={autoDelay}
              onChange={(e) => setAutoDelay(Number(e.target.value))}
              className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-sky-300 focus:outline-none cursor-pointer"
            >
              {DELAY_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}s
                </option>
              ))}
            </select>
            <CopyLinkButton shareUrl={autoStartShareUrl} label={`Copy Auto-Start (${autoDelay}s)`} />
          </div>
        </div>

        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          Link length: {shareUrl.length} chars
        </span>
      </div>
    </div>
  )
}
