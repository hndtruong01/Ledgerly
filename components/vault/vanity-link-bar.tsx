// components/vault/vanity-link-bar.tsx — Vanity URL state synchronization using shared lib/url-state, LoadedFromLinkBanner, and CopyLinkButton
'use client'

import { useMemo } from 'react'
import { CopyLinkButton, LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import { useUrlState, type VanityUrlState } from '@/lib/url-state'
import type { VanityPatternInput, VanityStopMode } from '@/lib/vanity'
import type { SavedVanityPreset } from '@/lib/vanity-presets'

export interface VanityLinkBarProps {
  shareState: {
    patterns: VanityPatternInput[]
    workerCount: number
    stopMode: VanityStopMode
    targetMatches: number
    targetSeconds?: number
    maxRunMinutes: number
    maxAttemptsCap: number
    autoSaveMatches?: boolean
  }
  savedPresets: SavedVanityPreset[]
  onApplyParsedUrl: (state: Partial<VanityUrlState>) => void
}

export const VanityLinkBar = ({
  shareState,
  savedPresets,
  onApplyParsedUrl,
}: VanityLinkBarProps): React.ReactElement => {
  const urlStateInput = useMemo<Partial<VanityUrlState>>(
    () => ({
      patterns: shareState.patterns.map((p) => ({
        id: p.id,
        mode: p.mode === 'both' ? 'both' : p.mode === 'suffix' ? 'suffix' : 'prefix',
        prefix: p.prefix,
        suffix: p.suffix,
        ...(p.caseSensitive ? { caseSensitive: true } : {}),
      })),
      workers: shareState.workerCount,
      stop: shareState.stopMode,
      n: shareState.targetMatches,
      secs: shareState.targetSeconds ?? 30,
      t: shareState.maxRunMinutes,
      max: shareState.maxAttemptsCap,
      save: Boolean(shareState.autoSaveMatches),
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
            patterns: matched.patterns.map((p) => ({
              id: p.id,
              mode: p.mode === 'both' ? 'both' : p.mode === 'suffix' ? 'suffix' : 'prefix',
              prefix: p.prefix,
              suffix: p.suffix,
              ...(p.caseSensitive ? { caseSensitive: true } : {}),
            })),
            workers: matched.workerCount,
            stop: matched.stopMode,
            n: matched.targetMatches,
            secs: matched.targetSeconds,
            t: matched.maxRunMinutes,
            max: matched.maxAttemptsCap,
          })
          return
        }
      }
      onApplyParsedUrl(s)
    }
  )

  return (
    <div className="space-y-3">
      <LoadedFromLinkBanner
        visible={loadedFromLink}
        appliedParts={appliedParts}
        ignoredParts={ignoredParts}
        onDismiss={dismissBanner}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 text-xs">
        <CopyLinkButton shareUrl={shareUrl} label="Copy Vanity Link" />
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          Link length: {shareUrl.length} chars (v=1 · 400ms debounced replaceState)
        </span>
      </div>
    </div>
  )
}
