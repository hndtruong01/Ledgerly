// components/vault/vanity-link-share-card.tsx — Share/Autostart link controls: inline query for <=5 short patterns, MongoDB ?plan=id (30d) for larger plans
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Check, Copy, Link2, Loader2 } from 'lucide-react'
import { readAutostartDelay } from '@/lib/autostart-manager'
import type { VanityPlanRunMode } from '@/lib/vanity-plan'
import type { VanityPatternInput, VanityStopMode, VanityTargetGroup } from '@/lib/vanity-rules'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { normalizeVanitySeedWordCount, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import { canUseInlineVanityQuery, VANITY_SHARED_PLAN_TTL_DAYS, type VanitySharedPlanPayload } from '@/lib/vanity-shared-plan'
import { buildVanityPlanShareUrl, saveVanitySharedPlanRemote } from '@/lib/vanity-shared-plan-client'

export interface VanityLinkShareState {
  patterns: VanityPatternInput[]
  targetGroups?: VanityTargetGroup[]
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  targetSeconds?: number
  maxRunMinutes: number
  maxAttemptsCap: number
  autoSaveMatches?: boolean
  generationMode?: 'raw-key' | 'seed-12'
  seedScanMode?: VanitySeedScanMode; seedWordCount?: VanitySeedWordCount
  planRunMode?: VanityPlanRunMode
  dropFulfilledPatterns?: boolean
  sort?: string
  histSort?: string
}

const DELAY_OPTIONS = [1, 3, 5, 10, 30] as const

const toSharedPlanPayload = (s: VanityLinkShareState): VanitySharedPlanPayload => ({
  patterns: s.patterns,
  targetGroups: s.targetGroups ?? [],
  options: {
    workerCount: s.workerCount, stopMode: s.stopMode, targetMatches: s.targetMatches,
    targetSeconds: s.targetSeconds ?? 30, maxRunMinutes: s.maxRunMinutes, maxAttemptsCap: s.maxAttemptsCap,
    autoSaveMatches: Boolean(s.autoSaveMatches), generationMode: s.generationMode ?? 'raw-key',
    seedScanMode: s.seedScanMode ?? 'main', seedWordCount: normalizeVanitySeedWordCount(s.seedWordCount), planRunMode: s.planRunMode ?? 'together',
    dropFulfilledPatterns: s.dropFulfilledPatterns ?? true,
    ...(s.sort ? { sort: s.sort } : {}), ...(s.histSort ? { histSort: s.histSort } : {}),
  },
})

const copyText = async (text: string): Promise<boolean> => {
  try { await navigator.clipboard.writeText(text); return true } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta); ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch { return false }
  }
}

export const VanityLinkShareCard = ({
  shareUrl, shareState, onPlanSaved,
}: {
  shareUrl: string; shareState: VanityLinkShareState; onPlanSaved?: (planId: string) => void
}): React.ReactElement => {
  const [autoDelay, setAutoDelay] = useState<number>(30)
  const [savingKind, setSavingKind] = useState<'share' | 'autostart' | null>(null)
  const [copiedKind, setCopiedKind] = useState<'share' | 'autostart' | null>(null)
  const [lastGeneratedUrl, setLastGeneratedUrl] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => { setAutoDelay(readAutostartDelay()) }, [])
  useEffect(() => { setLastGeneratedUrl(null); setSaveError(null) }, [shareState])

  const queryLength = useMemo(() => (shareUrl.includes('?') ? shareUrl.slice(shareUrl.indexOf('?') + 1).length : 0), [shareUrl])
  const useInline = useMemo(() => canUseInlineVanityQuery(shareState, queryLength), [shareState, queryLength])
  const delayChoices = useMemo(() => Array.from(new Set<number>([...DELAY_OPTIONS, autoDelay])).sort((a, b) => a - b), [autoDelay])

  const inlineAutoStartUrl = useMemo(() => {
    try {
      const parsed = new URL(shareUrl)
      parsed.searchParams.set('v', '1')
      parsed.searchParams.set('autostart', '1')
      parsed.searchParams.set('delay', String(autoDelay))
      if (shareState.autoSaveMatches) parsed.searchParams.set('save', '1')
      return parsed.toString()
    } catch {
      const sep = shareUrl.includes('?') ? '&' : '?v=1&'
      return `${shareUrl.replace(/[?&](autostart|delay)=[^&]*/g, '')}${sep}autostart=1&delay=${autoDelay}`
    }
  }, [shareUrl, autoDelay, shareState.autoSaveMatches])

  const handleCopy = async (kind: 'share' | 'autostart'): Promise<void> => {
    setSaveError(null)
    let targetUrl = kind === 'autostart' ? inlineAutoStartUrl : shareUrl
    if (!useInline) {
      setSavingKind(kind)
      const saved = await saveVanitySharedPlanRemote(toSharedPlanPayload(shareState))
      setSavingKind(null)
      if (!saved.ok) { setSaveError(saved.error); return }
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ledgerly.local'
      targetUrl = buildVanityPlanShareUrl(origin, saved.id, kind === 'autostart' ? { delaySeconds: autoDelay } : undefined)
      onPlanSaved?.(saved.id)
    }
    setLastGeneratedUrl(targetUrl)
    const ok = await copyText(targetUrl)
    if (!ok) { setSaveError('Clipboard blocked — copy the link shown below.'); return }
    setCopiedKind(kind)
    window.setTimeout(() => setCopiedKind((cur) => (cur === kind ? null : cur)), 2000)
  }

  return (
    <div className="space-y-1.5 px-3 sm:px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={savingKind !== null || shareState.patterns.length === 0} onClick={() => void handleCopy('share')} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:border-slate-600 disabled:opacity-40 cursor-pointer">
            {savingKind === 'share' ? <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" /> : copiedKind === 'share' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5 text-sky-400" />}
            <span>{copiedKind === 'share' ? 'Copied!' : useInline ? 'Copy Link' : 'Save & Copy Plan Link'}</span>
          </button>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-950/30 px-2 py-1">
            <label htmlFor="vanity-autostart-delay" className="text-[11px] text-indigo-200 font-medium">Quick Start:</label>
            <select id="vanity-autostart-delay" value={autoDelay} onChange={(e) => setAutoDelay(Number(e.target.value))} className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-sky-300 focus:outline-none cursor-pointer">
              {delayChoices.map((s) => <option key={s} value={s}>{s}s</option>)}
            </select>
            <button type="button" disabled={savingKind !== null || shareState.patterns.length === 0} onClick={() => void handleCopy('autostart')} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-indigo-500/50 bg-indigo-900/50 text-indigo-100 hover:bg-indigo-800/60 disabled:opacity-40 cursor-pointer">
              {savingKind === 'autostart' ? <Loader2 className="w-3 h-3 animate-spin" /> : copiedKind === 'autostart' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKind === 'autostart' ? 'Copied!' : `Copy Quick Start (${autoDelay}s)`}</span>
            </button>
          </div>
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {useInline ? `URL synced · ${shareUrl.length} chars` : `>5 / Plan rules use ?plan=id (${VANITY_SHARED_PLAN_TTL_DAYS}d MongoDB)`}
        </span>
      </div>
      {lastGeneratedUrl && (
        <div className="flex items-center gap-2 pt-1">
          <input type="text" readOnly value={lastGeneratedUrl} aria-label="Generated Vanity link" onFocus={(e) => e.currentTarget.select()} className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-sky-300" />
        </div>
      )}
      {saveError && (
        <div role="alert" className="flex items-center gap-1.5 text-[11px] text-rose-300">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{saveError}</span>
        </div>
      )}
    </div>
  )
}
