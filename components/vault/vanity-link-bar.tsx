// components/vault/vanity-link-bar.tsx — Vanity shared-plan status banner and URL-free share bar (no patterns or addresses synced to URL)
'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import type { VanitySharedPlanState } from '@/components/vault/use-vanity-shared-plan'
import { VanityLinkShareCard, type VanityLinkShareState } from '@/components/vault/vanity-link-share-card'
import type { VanityUrlState } from '@/lib/url-state'
import { stripLegacyVanityParamsFromUrl } from '@/lib/vanity-draft-store'
import type { SavedVanityPreset } from '@/lib/vanity-presets'

export { VanityLinkShareCard, type VanityLinkShareState }

interface VanityLinkBarProps {
  shareState: VanityLinkShareState
  savedPresets: SavedVanityPreset[]
  onApplyParsedUrl: (state: Partial<VanityUrlState>) => void
  mode?: 'banner' | 'controls' | 'both'
  pauseUrlSync?: boolean
  sharedPlan?: VanitySharedPlanState
  draftBytes?: number
  onSaveNamedPlan?: (name: string) => Promise<void>
}

export const useVanityUrlSync = (
  _shareState: VanityLinkShareState,
  _savedPresets: SavedVanityPreset[],
  _onApplyParsedUrl: (state: Partial<VanityUrlState>) => void,
  pauseUrlSync?: boolean
) => {
  const [hasPlanQuery, setHasPlanQuery] = useState<boolean>(false)
  const [shareUrl, setShareUrl] = useState<string>('https://ledgerly.local/vanity')

  useEffect(() => {
    if (typeof window === 'undefined') return
    setHasPlanQuery(Boolean(new URLSearchParams(window.location.search).get('plan')?.trim()))
    setShareUrl(`${window.location.origin}${window.location.pathname}`)
    if (!pauseUrlSync) {
      stripLegacyVanityParamsFromUrl()
    }
  }, [pauseUrlSync])

  const markPlanSaved = (_planId: string): void => {
    if (typeof window !== 'undefined') {
      stripLegacyVanityParamsFromUrl()
    }
  }

  return {
    loadedFromLink: false,
    appliedParts: [] as string[],
    ignoredParts: [] as string[],
    dismissBanner: (): void => {},
    shareUrl,
    hasPlanQuery,
    markPlanSaved,
  }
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
        <span className="flex items-center gap-2 min-w-0"><AlertCircle className="w-4 h-4 text-rose-400 shrink-0" /><span className="break-words">{sharedPlan.error}</span></span>
        <button type="button" onClick={sharedPlan.dismiss} aria-label="Dismiss shared plan error" className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 text-slate-400 hover:text-white cursor-pointer shrink-0"><X className="w-3.5 h-3.5" /></button>
      </div>
    )
  }
  if (!sharedPlan.loadedPlan) return null
  const patCount = sharedPlan.loadedPlan.patterns.length
  const grpCount = sharedPlan.loadedPlan.targetGroups.length
  return (
    <div role="status" className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 text-xs text-emerald-200">
      <span className="flex items-center gap-2 min-w-0">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>Loaded shared plan ({patCount} pattern{patCount === 1 ? '' : 's'}{grpCount > 0 ? `, ${grpCount} group${grpCount === 1 ? '' : 's'}` : ''}) from MongoDB.</span>
      </span>
      <button type="button" onClick={sharedPlan.dismiss} aria-label="Dismiss shared plan notice" className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 text-slate-400 hover:text-white cursor-pointer shrink-0"><X className="w-3.5 h-3.5" /></button>
    </div>
  )
}

export const VanityLinkBar = ({
  shareState, savedPresets, onApplyParsedUrl, mode = 'both', pauseUrlSync, sharedPlan, draftBytes, onSaveNamedPlan,
}: VanityLinkBarProps): React.ReactElement => {
  const { shareUrl, markPlanSaved } = useVanityUrlSync(shareState, savedPresets, onApplyParsedUrl, pauseUrlSync)

  return (
    <>
      {mode !== 'controls' && sharedPlan && <SharedPlanStatusBanner sharedPlan={sharedPlan} />}
      {mode !== 'banner' && (
        <VanityLinkShareCard
          shareUrl={shareUrl}
          shareState={shareState}
          onPlanSaved={markPlanSaved}
          draftBytes={draftBytes}
          onSaveNamedPlan={onSaveNamedPlan}
        />
      )}
    </>
  )
}
