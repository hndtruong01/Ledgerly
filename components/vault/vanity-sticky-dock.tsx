// components/vault/vanity-sticky-dock.tsx — Compact sticky bottom bar with Start/Stop controls, live run status, and section jump buttons
'use client'

import React from 'react'
import { AlertTriangle, Play, RefreshCw, Square } from 'lucide-react'

export type VanityJumpSectionId = 'plan' | 'patterns' | 'stats' | 'controls' | 'results'

export interface VanityStickyDockProps {
  isRunning: boolean
  startDisabled: boolean
  needsConfirmOver24h: boolean
  hasPendingChanges: boolean
  patternCount: number
  matchCount: number
  attempts: number
  attemptsPerSecond: number
  activeSection: VanityJumpSectionId
  onStart: () => void
  onStop: () => void
  onApplyChanges: () => void
  onJumpToSection: (section: VanityJumpSectionId) => void
  onJumpToFound?: () => void
}

const SECTION_ITEMS: ReadonlyArray<{ id: VanityJumpSectionId; label: string }> = [
  { id: 'plan', label: 'Plan' }, { id: 'patterns', label: 'Patterns' }, { id: 'stats', label: 'Stats' },
  { id: 'controls', label: 'Controls' }, { id: 'results', label: 'Results' },
]

export const VanityStickyDock = ({
  isRunning, startDisabled, needsConfirmOver24h, hasPendingChanges, patternCount, matchCount,
  attempts, attemptsPerSecond, activeSection, onStart, onStop, onApplyChanges, onJumpToSection, onJumpToFound,
}: VanityStickyDockProps): React.ReactElement => {
  return (
    <div role="region" aria-label="Search quick controls and section navigation" className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-2 z-30 rounded-lg border border-slate-700/90 bg-slate-950/95 backdrop-blur px-2.5 py-2 shadow-2xl">
      <div className="flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {isRunning ? (
            <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
              <Square className="w-3.5 h-3.5 fill-current" /><span>Stop Search</span>
            </button>
          ) : (
            <button type="button" disabled={startDisabled} onClick={onStart} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
              <Play className="w-3.5 h-3.5 fill-current" /><span>Start Search</span>
            </button>
          )}
          {isRunning && hasPendingChanges && (
            <button type="button" disabled={startDisabled} onClick={onApplyChanges} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /><span>Apply changes</span>
            </button>
          )}
          {!isRunning && needsConfirmOver24h && (
            <button type="button" onClick={() => onJumpToSection('controls')} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-mono text-amber-200 bg-amber-950/50 border border-amber-500/50 hover:bg-amber-900/50 rounded whitespace-nowrap shrink-0 cursor-pointer">
              <AlertTriangle className="w-3 h-3 text-amber-400" /><span>Confirm &gt;24h</span>
            </button>
          )}
          <button
            type="button"
            data-dock-found-counter="true"
            onClick={() => (onJumpToFound ? onJumpToFound() : onJumpToSection('patterns'))}
            aria-label={`Jump to found matches (${matchCount})`}
            className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-mono tabular-nums rounded border whitespace-nowrap shrink-0 cursor-pointer motion-reduce:transition-none transition-colors ${
              matchCount > 0 ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60 font-semibold' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <span>Found ({matchCount})</span>
          </button>
          <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0 pl-1">
            {isRunning ? (
              <><span className="text-emerald-300 font-medium">Running</span><span aria-hidden="true">·</span><span>{attempts.toLocaleString()} tries</span><span aria-hidden="true">·</span><span className="text-sky-300">{attemptsPerSecond.toLocaleString()}/s</span></>
            ) : (
              <><span>Idle</span><span aria-hidden="true">·</span><span>{patternCount} patterns</span></>
            )}
          </span>
        </div>

        <nav aria-label="Jump to section" className="flex items-center gap-1 shrink-0">
          {SECTION_ITEMS.map((item) => {
            const isActive = activeSection === item.id
            const suffix =
              item.id === 'patterns' && patternCount > 0
                ? ` (${patternCount})`
                : item.id === 'results' && matchCount > 0
                  ? ` (${matchCount})`
                  : ''
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'location' : undefined}
                onClick={() => onJumpToSection(item.id)}
                className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-sky-400/20 text-sky-200 border border-sky-400/50 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80 border border-transparent'
                }`}
              >
                {item.label}{suffix}
              </button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
