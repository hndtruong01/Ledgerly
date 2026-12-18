// components/vault/vanity-section-tabs.tsx — Navigation tabs for Vanity Generator (Search, Quick Start, Presets & History, Diagnostics)
'use client'

import { Activity, Bookmark, Compass, KeyRound, Search } from 'lucide-react'

export type VanitySectionTab = 'search' | 'quick-start' | 'presets-history' | 'diagnostics' | 'partial-key-recovery'

export interface VanitySectionTabsProps {
  activeTab: VanitySectionTab
  patternCount: number
  presetCount: number
  historyCount: number
  onSelectTab: (tab: VanitySectionTab) => void
}

export const VanitySectionTabs = ({
  activeTab,
  patternCount,
  presetCount,
  historyCount,
  onSelectTab,
}: VanitySectionTabsProps): React.ReactElement => {
  const tabClass = (tab: VanitySectionTab): string =>
    `inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
      activeTab === tab
        ? 'bg-sky-400 text-slate-950'
        : 'bg-slate-900/70 text-slate-300 border border-slate-800 hover:bg-slate-800'
    }`

  return (
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 border-b border-slate-800 pb-2.5">
      <button type="button" onClick={() => onSelectTab('search')} className={tabClass('search')}>
        <Search className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">1. Search ({patternCount})</span>
      </button>
      <button type="button" onClick={() => onSelectTab('quick-start')} className={tabClass('quick-start')}>
        <Compass className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">2. Quick Start</span>
      </button>
      <button type="button" onClick={() => onSelectTab('presets-history')} className={tabClass('presets-history')}>
        <Bookmark className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">3. Presets ({presetCount}/{historyCount})</span>
      </button>
      <button type="button" onClick={() => onSelectTab('diagnostics')} className={tabClass('diagnostics')}>
        <Activity className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">4. Diagnostics</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectTab('partial-key-recovery')}
        className={`col-span-2 sm:col-span-1 ${tabClass('partial-key-recovery')}`}
      >
        <KeyRound className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">5. Key Recovery</span>
      </button>
    </div>
  )
}
