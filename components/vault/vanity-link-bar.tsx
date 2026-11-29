// components/vault/vanity-link-bar.tsx — Vanity URL state sync hook, Loaded-from-link / Shared-plan banners, and link share controls
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import { LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import type { VanitySharedPlanState } from '@/components/vault/use-vanity-shared-plan'
import { VanityLinkShareCard, type VanityLinkShareState } from '@/components/vault/vanity-link-share-card'
import { useUrlState, type VanityUrlState } from '@/lib/url-state'
import type { VanityPatternInput } from '@/lib/vanity'
import { loadVanityPresets, type SavedVanityPreset } from '@/lib/vanity-presets'
import { canUseInlineVanityQuery, INLINE_QUERY_MAX_PATTERNS } from '@/lib/vanity-shared-plan'

export { VanityLinkShareCard, type VanityLinkShareState }

interface VanityLinkBarProps {
  shareState: VanityLinkShareState
  savedPresets: SavedVanityPreset[]
  onApplyParsedUrl: (state: Partial<VanityUrlState>) => void
  mode?: 'banner' | 'controls' | 'both'
  pauseUrlSync?: boolean
  sharedPlan?: VanitySharedPlanState
}

const serializePatternsForUrl = (patterns: VanityPatternInput[]) =>
  patterns.slice(0, INLINE_QUERY_MAX_PATTERNS).map((p, idx) => ({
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
  const [hasPlanQuery, setHasPlanQuery] = useState<boolean>(false)
  const [planStateKey, setPlanStateKey] = useState<string | null>(null)
  const currentStateKey = useMemo(() => JSON.stringify({
    p: shareState.patterns, g: shareState.targetGroups ?? [], w: shareState.workerCount,
    s: shareState.stopMode, n: shareState.targetMatches, sc: shareState.targetSeconds ?? 30,
    t: shareState.maxRunMinutes, m: shareState.maxAttemptsCap, sv: Boolean(shareState.autoSaveMatches),
    gm: shareState.generationMode ?? 'raw-key', ss: shareState.seedScanMode ?? 'main', sw: shareState.seedWordCount ?? 12,
  }), [shareState])

  useEffect(() => {
    setHasPlanQuery(Boolean(new URLSearchParams(window.location.search).get('plan')?.trim()))
  }, [])

  useEffect(() => {
    if (!hasPlanQuery || pauseUrlSync) return
    if (planStateKey === null) { setPlanStateKey(currentStateKey); return }
    if (planStateKey !== currentStateKey) {
      setHasPlanQuery(false)
      setPlanStateKey(null)
      if (typeof window !== 'undefined') {
        const cur = new URLSearchParams(window.location.search)
        if (cur.has('plan')) {
          cur.delete('plan')
          const qs = cur.toString()
          window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
        }
      }
    }
  }, [hasPlanQuery, pauseUrlSync, planStateKey, currentStateKey])

  const inlineAllowed = useMemo(() => canUseInlineVanityQuery(shareState), [shareState])
  const urlStateInput = useMemo<Partial<VanityUrlState>>(
    () => (inlineAllowed ? {
      patterns: serializePatternsForUrl(shareState.patterns),
      workers: shareState.workerCount, stop: shareState.stopMode, n: shareState.targetMatches,
      secs: shareState.targetSeconds ?? 30, t: shareState.maxRunMinutes, max: shareState.maxAttemptsCap,
      save: Boolean(shareState.autoSaveMatches),
      gen: shareState.generationMode ?? 'raw-key', scan: shareState.seedScanMode ?? 'main', wc: shareState.seedWordCount ?? 12,
      ...(shareState.sort ? { sort: shareState.sort } : {}), ...(shareState.histSort ? { histSort: shareState.histSort } : {}),
    } : {}),
    [shareState, inlineAllowed]
  )

  const effectivePause = Boolean(pauseUrlSync) || !inlineAllowed || hasPlanQuery
  useEffect(() => {
    if (inlineAllowed || hasPlanQuery || pauseUrlSync || typeof window === 'undefined') return
    const cur = new URLSearchParams(window.location.search)
    if (cur.has('p') || cur.has('patterns')) {
      cur.delete('p')
      cur.delete('patterns')
      if (Array.from(cur.keys()).every((k) => k === 'v')) cur.delete('v')
      const qs = cur.toString()
      window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
    }
  }, [inlineAllowed, hasPlanQuery, pauseUrlSync])
  const result = useUrlState(
    'vanity',
    urlStateInput,
    (parsed) => {
      const s = parsed.state
      const applied = parsed.appliedParts
      if (s.plan) return
      if (s.preset) {
        const candidatePresets = savedPresets.length > 0 ? savedPresets : loadVanityPresets()
        const matched = candidatePresets.find((p) => p.name.toLowerCase() === s.preset.toLowerCase())
        if (matched) {
          onApplyParsedUrl({
            patterns: serializePatternsForUrl(matched.patterns),
            workers: matched.workerCount, stop: matched.stopMode, n: matched.targetMatches,
            secs: matched.targetSeconds, t: matched.maxRunMinutes, max: matched.maxAttemptsCap,
            ...(matched.generationMode ? { gen: matched.generationMode } : {}),
            ...(matched.seedScanMode ? { scan: matched.seedScanMode } : {}),
            ...(matched.seedWordCount ? { wc: matched.seedWordCount } : {}),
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
      if (hasAppliedKey(applied, 'gen=')) patch.gen = s.gen
      if (hasAppliedKey(applied, 'scan=')) patch.scan = s.scan
      if (hasAppliedKey(applied, 'wc=')) patch.wc = s.wc
      if (hasAppliedKey(applied, 'sort=')) patch.sort = s.sort
      if (hasAppliedKey(applied, 'histSort=')) patch.histSort = s.histSort
      if (hasAppliedKey(applied, 'save=')) patch.save = s.save
      if (Object.keys(patch).length > 0) onApplyParsedUrl(patch)
    },
    { pauseUrlSync: effectivePause }
  )

  const markPlanSaved = (planId: string): void => {
    setHasPlanQuery(true)
    setPlanStateKey(currentStateKey)
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `${window.location.pathname}?plan=${encodeURIComponent(planId)}`)
    }
  }
  return { ...result, hasPlanQuery, markPlanSaved }
}

const SharedPlanStatusBanner = ({ sharedPlan }: { sharedPlan: VanitySharedPlanState }): React.ReactElement | null => {
  if (sharedPlan.isLoading) {
    return (
      <div role="status" className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-sky-500/40 bg-sky-950/30 text-xs text-sky-200">
        <Loader2 className="w-4 h-4 animate-spin text-sky-400 shrink-0" />
        <span>Loading shared Vanity plan from MongoDB…</span>
      </div>
    )
  }
  if (sharedPlan.error) {
    return (
      <div role="alert" className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-rose-500/50 bg-rose-950/30 text-xs text-rose-200">
        <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />{sharedPlan.error}</span>
        <button type="button" onClick={sharedPlan.dismiss} aria-label="Dismiss shared plan error" className="text-slate-400 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
      </div>
    )
  }
  if (!sharedPlan.loadedPlan) return null
  const patCount = sharedPlan.loadedPlan.patterns.length
  const grpCount = sharedPlan.loadedPlan.targetGroups.length
  return (
    <div role="status" className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 text-xs text-emerald-200">
      <span className="flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>Loaded shared plan ({patCount} pattern{patCount === 1 ? '' : 's'}{grpCount > 0 ? `, ${grpCount} group${grpCount === 1 ? '' : 's'}` : ''}) from MongoDB.</span>
      </span>
      <button type="button" onClick={sharedPlan.dismiss} aria-label="Dismiss shared plan notice" className="text-slate-400 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
    </div>
  )
}

export const VanityLinkBar = ({ shareState, savedPresets, onApplyParsedUrl, mode = 'both', pauseUrlSync, sharedPlan }: VanityLinkBarProps): React.ReactElement => {
  const { loadedFromLink, appliedParts, ignoredParts, dismissBanner, shareUrl, hasPlanQuery, markPlanSaved } = useVanityUrlSync(shareState, savedPresets, onApplyParsedUrl, pauseUrlSync)

  return (
    <>
      {mode !== 'controls' && sharedPlan && <SharedPlanStatusBanner sharedPlan={sharedPlan} />}
      {mode !== 'controls' && !hasPlanQuery && loadedFromLink && (
        <LoadedFromLinkBanner visible={loadedFromLink} appliedParts={appliedParts} ignoredParts={ignoredParts} onDismiss={dismissBanner} />
      )}
      {mode !== 'banner' && <VanityLinkShareCard shareUrl={shareUrl} shareState={shareState} onPlanSaved={markPlanSaved} />}
    </>
  )
}
