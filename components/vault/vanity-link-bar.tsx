// components/vault/vanity-link-bar.tsx — Vanity URL state sync hook, Loaded-from-link banner, Copy Vanity Link, and Auto-Start link card
'use client'

import { useEffect, useMemo, useState } from 'react'
import { CopyLinkButton, LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import { readAutostartDelay } from '@/lib/autostart-manager'
import { useUrlState, type VanityUrlState } from '@/lib/url-state'
import type { VanityPatternInput, VanityStopMode } from '@/lib/vanity'
import { loadVanityPresets, type SavedVanityPreset } from '@/lib/vanity-presets'

export interface VanityLinkShareState {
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

interface VanityLinkBarProps {
  shareState: VanityLinkShareState
  savedPresets: SavedVanityPreset[]
  onApplyParsedUrl: (state: Partial<VanityUrlState>) => void
  mode?: 'banner' | 'controls' | 'both'
  pauseUrlSync?: boolean
}

const DELAY_OPTIONS = [1, 3, 5, 10, 30] as const

const serializePatternsForUrl = (patterns: VanityPatternInput[]) =>
  patterns.slice(0, 30).map((p, idx) => ({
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
  }))

const hasAppliedKey = (appliedParts: string[], prefix: string): boolean =>
  appliedParts.some((part) => part.startsWith(prefix))

export const useVanityUrlSync = (
  shareState: VanityLinkShareState,
  savedPresets: SavedVanityPreset[],
  onApplyParsedUrl: (state: Partial<VanityUrlState>) => void,
  pauseUrlSync?: boolean
) => {
  const urlStateInput = useMemo<Partial<VanityUrlState>>(
    () => ({
      patterns: serializePatternsForUrl(shareState.patterns),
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

  return useUrlState(
    'vanity',
    urlStateInput,
    (parsed) => {
      const s = parsed.state
      const applied = parsed.appliedParts
      if (s.preset) {
        const candidatePresets = savedPresets.length > 0 ? savedPresets : loadVanityPresets()
        const matched = candidatePresets.find((p) => p.name.toLowerCase() === s.preset.toLowerCase())
        if (matched) {
          onApplyParsedUrl({
            patterns: serializePatternsForUrl(matched.patterns),
            workers: matched.workerCount,
            stop: matched.stopMode,
            n: matched.targetMatches,
            secs: matched.targetSeconds,
            t: matched.maxRunMinutes,
            max: matched.maxAttemptsCap,
            ...(hasAppliedKey(applied, 'save=') ? { save: s.save } : {}),
          })
          return
        }
      }

      const patch: Partial<VanityUrlState> = {}
      if (hasAppliedKey(applied, 'patterns=')) patch.patterns = s.patterns
      if (hasAppliedKey(applied, 'workers=')) patch.workers = s.workers
      if (hasAppliedKey(applied, 'stop=')) patch.stop = s.stop
      if (hasAppliedKey(applied, 'n=')) patch.n = s.n
      if (hasAppliedKey(applied, 'secs=')) patch.secs = s.secs
      if (hasAppliedKey(applied, 't=')) patch.t = s.t
      if (hasAppliedKey(applied, 'max=')) patch.max = s.max
      if (hasAppliedKey(applied, 'sort=')) patch.sort = s.sort
      if (hasAppliedKey(applied, 'histSort=')) patch.histSort = s.histSort
      if (hasAppliedKey(applied, 'save=')) patch.save = s.save
      if (Object.keys(patch).length > 0) {
        onApplyParsedUrl(patch)
      }
    },
    pauseUrlSync !== undefined ? { pauseUrlSync } : undefined
  )
}

export const VanityLinkShareCard = ({
  shareUrl,
  autoSaveMatches = false,
}: {
  shareUrl: string
  autoSaveMatches?: boolean
}): React.ReactElement => {
  const [autoDelay, setAutoDelay] = useState<number>(30)

  useEffect(() => {
    setAutoDelay(readAutostartDelay())
  }, [])

  const delayChoices = useMemo(() => {
    const set = new Set<number>([...DELAY_OPTIONS, autoDelay])
    return Array.from(set).sort((a, b) => a - b)
  }, [autoDelay])

  const autoStartShareUrl = useMemo(() => {
    try {
      const parsed = new URL(shareUrl)
      parsed.searchParams.set('v', '1')
      parsed.searchParams.set('autostart', '1')
      parsed.searchParams.set('delay', String(autoDelay))
      if (autoSaveMatches) parsed.searchParams.set('save', '1')
      return parsed.toString()
    } catch {
      const sep = shareUrl.includes('?') ? '&' : '?v=1&'
      const base = shareUrl.replace(/[?&](autostart|delay)=[^&]*/g, '')
      return `${base}${sep}autostart=1&delay=${autoDelay}`
    }
  }, [shareUrl, autoDelay, autoSaveMatches])

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <CopyLinkButton shareUrl={shareUrl} label="Copy Vanity Link" />
        <div className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-950/30 px-2 py-1">
          <label htmlFor="vanity-autostart-delay" className="text-[11px] text-indigo-200 font-medium">Auto-start delay:</label>
          <select id="vanity-autostart-delay" value={autoDelay} onChange={(e) => setAutoDelay(Number(e.target.value))} className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-sky-300 focus:outline-none cursor-pointer">
            {delayChoices.map((s) => <option key={s} value={s}>{s}s</option>)}
          </select>
          <CopyLinkButton shareUrl={autoStartShareUrl} label={`Copy Auto-Start (${autoDelay}s)`} />
        </div>
      </div>
      <span className="font-mono text-[11px] text-slate-400 tabular-nums">Link length: {shareUrl.length} chars</span>
    </div>
  )
}

export const VanityLinkBar = ({ shareState, savedPresets, onApplyParsedUrl, mode = 'both', pauseUrlSync }: VanityLinkBarProps): React.ReactElement => {
  const { loadedFromLink, appliedParts, ignoredParts, dismissBanner, shareUrl } = useVanityUrlSync(shareState, savedPresets, onApplyParsedUrl, pauseUrlSync)

  return (
    <>
      {mode !== 'controls' && loadedFromLink && (
        <LoadedFromLinkBanner visible={loadedFromLink} appliedParts={appliedParts} ignoredParts={ignoredParts} onDismiss={dismissBanner} />
      )}
      {mode !== 'banner' && <VanityLinkShareCard shareUrl={shareUrl} autoSaveMatches={shareState.autoSaveMatches} />}
    </>
  )
}
