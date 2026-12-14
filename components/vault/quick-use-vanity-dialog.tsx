// components/vault/quick-use-vanity-dialog.tsx — Quick Use → Vanity modal with primary ranked shared-engine traits and collapsible custom tools
'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronRight, ExternalLink, Sparkles, X } from 'lucide-react'
import { QuickUseNonEvmPanel } from '@/components/vault/quick-use-non-evm-panel'
import { QuickUsePickPositionsCard } from '@/components/vault/quick-use-pick-positions-card'
import { QuickUseRankedList } from '@/components/vault/quick-use-ranked-list'
import { QuickUseVanityModeList } from '@/components/vault/quick-use-vanity-mode-list'
import { useAddressTraitContext } from '@/hooks/use-address-trait-context'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import {
  buildVanityQuickUseUrl, computeAddressCharCounts, deriveAllVanityQuickUseCandidates,
  deriveCharCountPattern, deriveDefaultCharCountTargets, deriveRankedQuickUseTraits, type CharCountEntry,
} from '@/lib/vanity-quick-use'
import { detectNonEvmVanityAddress } from '@/lib/vanity-quick-use-non-evm'
import type { VanityCharCountComparator, VanityPatternInput } from '@/lib/vanity-rules'

interface QuickUseVanityDialogProps {
  address: string; chain?: string; label?: string; walletLabel?: string; isOpen?: boolean; onClose: () => void
}

export const QuickUseVanityDialog = ({
  address, chain, label, walletLabel, isOpen = true, onClose,
}: QuickUseVanityDialogProps): React.ReactElement | null => {
  const router = useRouter()
  const { cohortIndex, speedCalibration, totalCohortWallets } = useAddressTraitContext()
  const nonEvmInfo = useMemo(() => detectNonEvmVanityAddress(address, chain), [address, chain])
  const rankedHits = useMemo(() => (nonEvmInfo ? [] : deriveRankedQuickUseTraits(address, { cohortIndex, speedCalibration })), [nonEvmInfo, address, cohortIndex, speedCalibration])
  const candidates = useMemo(() => (nonEvmInfo ? [] : deriveAllVanityQuickUseCandidates(address, { cohortIndex, speedCalibration })), [nonEvmInfo, address, cohortIndex, speedCalibration])
  const allCharCounts = useMemo(() => (nonEvmInfo ? [] : computeAddressCharCounts(address)), [nonEvmInfo, address])
  const defaultTargets = useMemo(() => deriveDefaultCharCountTargets(allCharCounts), [allCharCounts])

  const [selectedChars, setSelectedChars] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const t of defaultTargets) map[t.char] = t.count
    return map
  })
  const [comparator, setComparator] = useState<VanityCharCountComparator>('at-least')
  const [showPositions, setShowPositions] = useState<boolean>(false)
  const [showAllModes, setShowAllModes] = useState<boolean>(false)
  const [showCharPicker, setShowCharPicker] = useState<boolean>(() => rankedHits.length === 0)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const activeTargets: CharCountEntry[] = Object.entries(selectedChars).map(([char, count]) => ({ char, count }))
  const charDistPattern = useMemo(() => deriveCharCountPattern(activeTargets, comparator), [activeTargets, comparator])

  useMobileLayer({ open: isOpen, onClose, layerRefs: [panelRef], closeOnEscape: true })

  if (!isOpen) return null
  const displayLabel = label ?? walletLabel

  const toggleChar = (entry: CharCountEntry): void => {
    setSelectedChars((prev) => {
      const next = { ...prev }
      if (next[entry.char] !== undefined) delete next[entry.char]
      else next[entry.char] = entry.count
      return next
    })
  }
  const updateCharCount = (char: string, count: number): void => {
    setSelectedChars((prev) => ({ ...prev, [char]: Math.max(1, Math.min(40, Math.floor(count || 1))) }))
  }
  const openHrefSameTab = (href: string): void => { onClose(); router.push(href) }
  const openHrefNewTab = (href: string): void => {
    onClose()
    const link = document.createElement('a')
    link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.click()
  }
  const openSameTab = (pattern: VanityPatternInput): void => openHrefSameTab(buildVanityQuickUseUrl(pattern))
  const openNewTab = (pattern: VanityPatternInput): void => openHrefNewTab(buildVanityQuickUseUrl(pattern))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4">
      <div ref={panelRef} className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Quick Use in Vanity">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-sky-400 shrink-0"><Sparkles className="w-4 h-4" /></div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-100 flex flex-wrap items-center gap-2">
                <span>Quick Use → Vanity</span>
                {nonEvmInfo && <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-[10px] font-mono text-sky-300">{nonEvmInfo.chainBadge}</span>}
              </h3>
              <p className="text-[11px] font-mono text-slate-400 truncate">{displayLabel ? `${displayLabel} · ` : ''}{address.slice(0, 10)}…{address.slice(-6)}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>

        {nonEvmInfo ? (
          <QuickUseNonEvmPanel info={nonEvmInfo} onOpenSameTab={openHrefSameTab} onOpenNewTab={openHrefNewTab} />
        ) : (
          <>
            <QuickUseRankedList rankedHits={rankedHits} totalCohortWallets={totalCohortWallets} speedCalibration={speedCalibration} onOpenSameTab={openSameTab} onNewTabClick={onClose} />

            <div className="border border-slate-800 rounded-lg divide-y divide-slate-800 bg-slate-900/40">
              <div>
                <button type="button" onClick={() => setShowPositions((v) => !v)} aria-expanded={showPositions} className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer text-left">
                  <span className="flex items-center gap-1.5 min-w-0">{showPositions ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}<span>Pick Exact Positions (Own Wallet Slots)</span></span>
                  <span className="text-[11px] text-slate-400 shrink-0">{showPositions ? 'Hide' : 'Expand'}</span>
                </button>
                {showPositions && <div className="p-3 pt-1"><QuickUsePickPositionsCard address={address} onOpenSameTab={openSameTab} onOpenNewTab={openNewTab} /></div>}
              </div>

          <div>
            <button type="button" onClick={() => setShowCharPicker((v) => !v)} aria-expanded={showCharPicker} className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer text-left">
              <span className="flex items-center gap-1.5 min-w-0">{showCharPicker ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}<span>Custom Character Distribution (Char Count)</span></span>
              <span className="text-[11px] text-slate-400 shrink-0">{showCharPicker ? 'Hide' : 'Customize'}</span>
            </button>
            {showCharPicker && (
              <div className="p-3.5 pt-2 space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {allCharCounts.map((entry) => {
                    const isSel = selectedChars[entry.char] !== undefined
                    return (
                      <div key={entry.char} className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 rounded-md border px-2 py-1 text-xs font-mono ${isSel ? 'border-sky-500/60 bg-sky-950/40 text-sky-200' : 'border-slate-800 bg-slate-950 text-slate-400'}`}>
                        <button type="button" onClick={() => toggleChar(entry)} className="min-h-[36px] sm:min-h-0 cursor-pointer font-semibold">&apos;{entry.char}&apos; ({entry.count})</button>
                        {isSel && <input type="number" min={1} max={40} value={selectedChars[entry.char]} onChange={(e) => updateCharCount(entry.char, Number(e.target.value))} className="w-12 sm:w-11 px-1 py-0.5 text-base sm:text-[11px] bg-slate-900 border border-slate-700 rounded text-center text-slate-100" />}
                      </div>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <span>Mode:</span>
                    <select value={comparator} onChange={(e) => setComparator(e.target.value === 'exact' ? 'exact' : 'at-least')} className="min-h-[44px] sm:min-h-0 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200 text-base sm:text-[11px] font-mono">
                      <option value="at-least">At least (≥)</option><option value="exact">Exact (=)</option>
                    </select>
                  </div>
                  <span className="text-[11px] font-mono text-sky-300 break-words">{charDistPattern.label}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button type="button" disabled={activeTargets.length === 0} onClick={() => openSameTab(charDistPattern)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 text-xs font-semibold cursor-pointer">Open in Vanity</button>
                  <button type="button" disabled={activeTargets.length === 0} onClick={() => openNewTab(charDistPattern)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 text-xs cursor-pointer"><ExternalLink className="w-3.5 h-3.5" />Open in New Tab</button>
                </div>
              </div>
            )}
          </div>

          <div>
            <button type="button" onClick={() => setShowAllModes((v) => !v)} aria-expanded={showAllModes} className="w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-slate-900/70 cursor-pointer text-left">
              <span className="flex items-center gap-1.5 min-w-0">{showAllModes ? <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}<span>Browse All 12 Vanity Pattern Templates ({candidates.length})</span></span>
              <span className="text-[11px] text-slate-400 shrink-0">{showAllModes ? 'Hide' : 'Expand'}</span>
            </button>
            {showAllModes && <div className="p-3 pt-1"><QuickUseVanityModeList candidates={candidates} onOpenSameTab={openSameTab} onOpenNewTab={openNewTab} /></div>}
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  )
}
