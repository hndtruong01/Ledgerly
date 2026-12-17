// components/vault/vanity-plan-row-params.tsx — Per-row inline parameter editors for expanded Address Plan cards
'use client'

import React, { useState } from 'react'
import {
  parseCustomSlotList,
  type AddressPlanItemConfig,
  type PlanFixedStyle,
  type PlanOverlapMode,
} from '@/lib/vanity-plan'

export interface VanityPlanRowParamsProps {
  address: string
  config: AddressPlanItemConfig
  disabled?: boolean
  onChangeConfig: (address: string, next: AddressPlanItemConfig) => void
}

const VALID_STYLES: ReadonlyArray<PlanFixedStyle> = ['inner', 'spread', 'random', 'custom', 'smart', 'ends', 'block', 'manual']
const parseStyle = (val: string): PlanFixedStyle => VALID_STYLES.find((s) => s === val) ?? 'inner'
const parseOverlap = (val: string): PlanOverlapMode => (val === 'up-to' || val === 'allow' ? val : 'avoid')

export const VanityPlanRowParams = ({
  address, config, disabled = false, onChangeConfig,
}: VanityPlanRowParamsProps): React.ReactElement => {
  const [customDraft, setCustomDraft] = useState<string>(() => (config.fixedManualSlots ?? []).join(', '))
  const [customErr, setCustomErr] = useState<string | null>(null)
  const style = config.fixedStrategy ?? 'inner'
  const overlapMode = config.overlapMode ?? 'avoid'

  const handleCustomChange = (raw: string): void => {
    setCustomDraft(raw)
    const parsed = parseCustomSlotList(raw)
    setCustomErr(parsed.invalidTokens.length > 0 ? `Invalid: ${parsed.invalidTokens.join(', ')} (0–39)` : null)
    onChangeConfig(address, { ...config, fixedManualSlots: parsed.slots })
  }

  return (
    <div className="space-y-1.5 pt-1.5 border-t border-slate-800/60 text-[11px] font-mono text-slate-300">
      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Pre len</span>
          <input type="number" min={1} max={12} disabled={disabled} value={config.prefixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, prefixLen: Math.max(1, Math.min(12, Number(e.target.value) || 4)) })} className="w-16 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1.5 text-base font-mono text-right tabular-nums text-slate-100" />
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Suf len</span>
          <input type="number" min={1} max={12} disabled={disabled} value={config.suffixLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, suffixLen: Math.max(1, Math.min(12, Number(e.target.value) || 4)) })} className="w-16 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1.5 text-base font-mono text-right tabular-nums text-slate-100" />
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Both P/S</span>
          <span className="inline-flex items-center gap-1">
            <input type="number" min={1} max={6} disabled={disabled} value={config.bothPrefixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothPrefixLen: Math.max(1, Math.min(6, Number(e.target.value) || 2)) })} className="w-12 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base font-mono text-right tabular-nums text-slate-100" />
            <input type="number" min={1} max={6} disabled={disabled} value={config.bothSuffixLen ?? 2} onChange={(e) => onChangeConfig(address, { ...config, bothSuffixLen: Math.max(1, Math.min(6, Number(e.target.value) || 2)) })} className="w-12 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base font-mono text-right tabular-nums text-slate-100" />
          </span>
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Fixed</span>
          <span className="inline-flex items-center gap-1">
            <input type="number" min={1} max={9} disabled={disabled} value={config.fixedCount ?? 4} onChange={(e) => onChangeConfig(address, { ...config, fixedCount: Math.max(1, Math.min(9, Number(e.target.value) || 4)) })} className="w-12 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base font-mono text-right tabular-nums text-slate-100" />
            <select aria-label="Fixed position style" disabled={disabled} value={style} onChange={(e) => onChangeConfig(address, { ...config, fixedStrategy: parseStyle(e.target.value) })} className="min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base text-slate-200">
              <option value="inner">inner</option>
              <option value="spread">spread</option>
              <option value="random">random</option>
              <option value="custom">custom</option>
              <option value="smart">smart</option>
            </select>
          </span>
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Contains</span>
          <span className="inline-flex items-center gap-1">
            <input type="number" min={1} max={12} disabled={disabled} value={config.containsLen ?? 4} onChange={(e) => onChangeConfig(address, { ...config, containsLen: Math.max(1, Math.min(12, Number(e.target.value) || 4)) })} className="w-12 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base font-mono text-right tabular-nums text-slate-100" />
            <select aria-label="Contains placement mode" disabled={disabled} value={config.containsMode ?? 'middle'} onChange={(e) => onChangeConfig(address, { ...config, containsMode: e.target.value === 'random' ? 'random' : 'middle' })} className="min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base text-slate-200">
              <option value="middle">middle</option>
              <option value="random">random</option>
            </select>
          </span>
        </label>
        <label className="flex items-center justify-between gap-1 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80">
          <span className="text-slate-400">Overlap</span>
          <span className="inline-flex items-center gap-1">
            <select aria-label="Row overlap policy" disabled={disabled} value={overlapMode} onChange={(e) => onChangeConfig(address, { ...config, overlapMode: parseOverlap(e.target.value) })} className="min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base text-slate-200">
              <option value="avoid">avoid</option>
              <option value="up-to">up to %</option>
              <option value="allow">allow</option>
            </select>
            {overlapMode === 'up-to' && (
              <input type="number" min={0} max={100} disabled={disabled} value={config.overlapMaxPercent ?? 25} onChange={(e) => onChangeConfig(address, { ...config, overlapMaxPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} className="w-12 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1 text-base text-right tabular-nums text-slate-100" />
            )}
          </span>
        </label>
      </div>
      {(style === 'random' || style === 'custom' || style === 'manual' || config.containsMode === 'random') && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {style === 'random' && (
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-400">Fixed seed</span>
              <input type="number" min={0} max={999999999} disabled={disabled} value={config.fixedSeed ?? 1337} onChange={(e) => onChangeConfig(address, { ...config, fixedSeed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className="w-24 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1.5 text-base font-mono tabular-nums text-slate-100" />
            </label>
          )}
          {(style === 'custom' || style === 'manual') && (
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-400">Custom slots (0–39)</span>
              <input type="text" disabled={disabled} value={customDraft} onChange={(e) => handleCustomChange(e.target.value)} placeholder="2, 5, 34, 37" className={`w-40 min-h-[44px] bg-slate-900 border rounded px-1.5 text-base font-mono text-slate-100 ${customErr ? 'border-rose-500' : 'border-slate-800'}`} />
            </label>
          )}
          {config.containsMode === 'random' && (
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-400">Contains seed</span>
              <input type="number" min={0} max={999999999} disabled={disabled} value={config.containsSeed ?? 1337} onChange={(e) => onChangeConfig(address, { ...config, containsSeed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className="w-24 min-h-[44px] bg-slate-900 border border-slate-800 rounded px-1.5 text-base font-mono tabular-nums text-slate-100" />
            </label>
          )}
          {customErr && <span className="text-rose-300">{customErr}</span>}
        </div>
      )}
    </div>
  )
}
