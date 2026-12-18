// components/vault/vanity-secondary-panels.tsx — Quick Start, Presets & History, and Diagnostics tab panels for Vanity generator
'use client'

import { PartialKeyRecoveryPanel } from '@/components/vault/partial-key-recovery-panel'
import { VanityBenchmarkPanel } from '@/components/vault/vanity-benchmark-panel'
import { VanityDesignWizard } from '@/components/vault/vanity-design-wizard'
import { VanityHistoryTab } from '@/components/vault/vanity-history-tab'
import type { VanityLinkShareState } from '@/components/vault/vanity-link-bar'
import { VanityMyPresets } from '@/components/vault/vanity-my-presets'
import { VanityPerfProbePanel } from '@/components/vault/vanity-perf-probe-panel'
import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'
import type { VanitySectionTab } from '@/components/vault/vanity-section-tabs'
import { VanityWordToHex } from '@/components/vault/vanity-word-to-hex'
import { nowVietnamIsoString } from '@/lib/time-vn'
import type { compileVanityConfig, VanityPatternInput, VanityStopMode, VanityTargetGroup } from '@/lib/vanity'
import type { SavedVanityPreset, VanityRunHistoryEntry } from '@/lib/vanity-presets'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-core'
import type { VanityGenerationMode, VanitySeedWordCount } from '@/lib/vanity-seed-words'

export interface VanitySecondaryPanelsProps {
  activeTab: VanitySectionTab; resetNonce: number; validation: ReturnType<typeof compileVanityConfig>
  effectiveSpeed: number; meanSeconds: number; medianSeconds: number; isRunning: boolean; patterns: VanityPatternInput[]
  targetGroups: VanityTargetGroup[]; generationMode: VanityGenerationMode; seedScanMode: VanitySeedScanMode; seedWordCount: VanitySeedWordCount; results: VanityMatchEntry[]
  presets: SavedVanityPreset[]; history: VanityRunHistoryEntry[]; shareState: VanityLinkShareState
  histSortParam: string; onChangeHistSortParam: (s: string) => void; syncNotice: string | null
  workerCount: number; autoSaveMatches: boolean; getLiveAutoSaveToggle: () => boolean; stopMode: VanityStopMode; targetMatches: number; targetSeconds: number; maxRunMinutes: number; maxAttemptsCap: number
  onApplyPatterns: (pats: VanityPatternInput[], groups?: VanityTargetGroup[]) => void
  onAddPatternAndSwitch: (entry: VanityPatternInput, msg: string) => void
  onSwitchToSearchEvm: () => void; onFunnelStart: (msg: string, pats?: VanityPatternInput[], groups?: VanityTargetGroup[], bypass?: boolean) => void
  onStop: () => void; onCreatePreset: (preset: SavedVanityPreset) => void
  onApplyPreset: (pr: SavedVanityPreset) => void; onStartPreset: (pr: SavedVanityPreset) => void
  onRenamePreset: (id: string, name: string) => void; onDeletePreset: (id: string) => void
  onSyncMongo: () => Promise<void>; onRerunEntry: (e: VanityRunHistoryEntry) => void
  onDeleteRun: (id: string) => void; onClearHistory: () => void
}

export const VanitySecondaryPanels = (p: VanitySecondaryPanelsProps): React.ReactElement | null => {
  if (p.activeTab === 'quick-start') {
    return (
      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
        <VanityDesignWizard key={`wizard-${p.resetNonce}`} validation={p.validation} effectiveSpeed={p.effectiveSpeed} meanSeconds={p.meanSeconds} medianSeconds={p.medianSeconds} isRunning={p.isRunning} onApplyPatterns={(nextPats) => p.onApplyPatterns(nextPats)} onAddGoalPattern={(entry) => p.onAddPatternAndSwitch(entry, `Added "${entry.label ?? entry.prefix}" to Search pattern list`)} onSwitchToSearch={p.onSwitchToSearchEvm} onStart={() => p.onFunnelStart('Started guided vanity search')} onStop={p.onStop} latestMatch={p.results[0] ?? null} matchCount={p.results.length} />
        <VanityWordToHex key={`word2hex-${p.resetNonce}`} effectiveSpeed={p.effectiveSpeed} patternCount={p.patterns.length} disabled={false} onAddHexCandidate={(hex, mode) => p.onAddPatternAndSwitch({ id: `pat-${Date.now()}`, mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '', label: `Leet ${hex}`, labelAuto: true }, `Added Word-to-Hex 0x${hex.toUpperCase()} (${mode}) to Search`)} onStartWithCandidate={(hex, mode, wordLabel) => p.onFunnelStart(`Started Word-to-Hex 0x${hex.toUpperCase()} (${mode})`, [{ id: `pat-${Date.now()}`, mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '', label: wordLabel.slice(0, 30), labelAuto: true }], [], true)} />
      </div>
    )
  }
  if (p.activeTab === 'presets-history') {
    return (
      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
        <VanityMyPresets disabled={false} presets={p.presets} patternCount={p.patterns.length} onSavePreset={(name) => p.onCreatePreset({ id: `pr-${Date.now()}`, name, patterns: p.patterns, ...(p.targetGroups.length > 0 ? { targetGroups: p.targetGroups } : {}), workerCount: p.workerCount, stopMode: p.stopMode, targetMatches: p.targetMatches, targetSeconds: p.targetSeconds, maxRunMinutes: p.maxRunMinutes, maxAttemptsCap: p.maxAttemptsCap, generationMode: p.generationMode, seedScanMode: p.seedScanMode, ...(p.generationMode === 'seed-12' ? { seedWordCount: p.seedWordCount } : {}), updatedAt: nowVietnamIsoString() })} onApplyPreset={p.onApplyPreset} onStartPreset={p.onStartPreset} onRenamePreset={p.onRenamePreset} onDeletePreset={p.onDeletePreset} onSyncPresets={p.onSyncMongo} syncStatus={p.syncNotice} />
        <VanityHistoryTab autoLoadSheet history={p.history} sortParam={p.histSortParam} onSortParamChange={p.onChangeHistSortParam} onRerunEntry={p.onRerunEntry} onSaveEntryAsPreset={(e) => p.onCreatePreset({ id: `pr-${Date.now()}`, name: e.patternSummary.slice(0, 32), patterns: e.patterns, ...(e.targetGroups?.length ? { targetGroups: e.targetGroups } : {}), workerCount: e.workerCount, stopMode: e.stopMode, targetMatches: e.targetMatches, targetSeconds: e.targetSeconds, maxRunMinutes: e.maxRunMinutes, maxAttemptsCap: e.maxAttemptsCap, ...(e.generationMode ? { generationMode: e.generationMode } : e.mode === 'seed' ? { generationMode: 'seed-12' } : {}), ...(e.seedScanMode ? { seedScanMode: e.seedScanMode } : {}), ...(e.seedWordCount ? { seedWordCount: e.seedWordCount } : e.mode === 'seed' ? { seedWordCount: 12 } : {}), updatedAt: nowVietnamIsoString() })} onDeleteEntry={p.onDeleteRun} onClearHistory={p.onClearHistory} />
      </div>
    )
  }
  if (p.activeTab === 'diagnostics') {
    return (
      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
        <VanityPerfProbePanel
          isRunning={p.isRunning}
          effectiveSpeed={p.effectiveSpeed}
          workerCount={p.workerCount}
        />
        <VanityBenchmarkPanel
          patterns={p.validation.compiledPatterns}
          seedScanMode={p.seedScanMode}
          seedWordCount={p.seedWordCount}
          disabled={p.isRunning}
        />
      </div>
    )
  }
  if (p.activeTab === 'partial-key-recovery') {
    return (
      <div className="space-y-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
        <PartialKeyRecoveryPanel
          defaultWorkerCount={p.workerCount}
          autoSaveMatches={p.autoSaveMatches}
          getLiveAutoSaveToggle={p.getLiveAutoSaveToggle}
        />
      </div>
    )
  }
  return null
}
