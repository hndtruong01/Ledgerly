// components/vault/batch-generator-link-bar.tsx — Link sharing, autostart banner, and history toggle for batch generator
'use client'

import React from 'react'
import { CopyLinkButton, LoadedFromLinkBanner } from '@/components/ui/url-state-bar'
import { AutostartCountdownBanner } from '@/components/vault/autostart-countdown-banner'

export interface BatchGeneratorLinkBarProps {
  loadedFromLink: boolean
  appliedParts: string[]
  ignoredParts: string[]
  dismissBanner: () => void
  shareUrl: string
  recordHistory: boolean
  setRecordHistory: (val: boolean) => void
  autostartRequested: boolean
  autostartDelaySeconds: number
  autostartAllowed: boolean
  isRunning: boolean
  onStartNow: () => void
  onCancelAutostart: () => void
}

export const BatchGeneratorLinkBar = ({
  loadedFromLink,
  appliedParts,
  ignoredParts,
  dismissBanner,
  shareUrl,
  recordHistory,
  setRecordHistory,
  autostartRequested,
  autostartDelaySeconds,
  autostartAllowed,
  isRunning,
  onStartNow,
  onCancelAutostart,
}: BatchGeneratorLinkBarProps): React.ReactElement => (
  <>
    <LoadedFromLinkBanner
      visible={loadedFromLink}
      appliedParts={appliedParts}
      ignoredParts={ignoredParts}
      onDismiss={dismissBanner}
    />
    <div className="flex flex-wrap items-center justify-between gap-3 px-3 sm:px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <CopyLinkButton shareUrl={shareUrl} label="Copy link" showAutostartCopy />
      </div>
      <div className="flex items-center gap-4">
        <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={recordHistory}
            onChange={(e) => setRecordHistory(e.target.checked)}
            className="rounded border-slate-700 bg-slate-900 text-sky-400"
          />
          <span>History</span>
        </label>
        <span className="hidden sm:inline font-mono text-[11px] text-slate-400 tabular-nums">
          v=1 · 400ms debounced replaceState
        </span>
      </div>
    </div>
    <AutostartCountdownBanner
      isAutostartRequested={autostartRequested}
      delaySeconds={autostartDelaySeconds}
      isAllowed={autostartAllowed}
      isRunning={isRunning}
      onStartNow={onStartNow}
      onCancel={onCancelAutostart}
    />
  </>
)
