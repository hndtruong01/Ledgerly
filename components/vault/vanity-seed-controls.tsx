// components/vault/vanity-seed-controls.tsx — Generator mode (Raw key vs Seed 12/24 words) with index modes (Main, Fast, Wide) showing live speed
'use client'

import React from 'react'
import { KeyRound, ListOrdered } from 'lucide-react'
import { getAddressesPerSeedForScanMode, type VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { VANITY_DEFAULT_SEED_WORD_COUNT, VANITY_SEED_WORD_COUNTS, type VanitySeedWordCount } from '@/lib/vanity-seed-words'

export type VanitySecretGenerationMode = 'raw-key' | 'seed-12'

export interface VanitySeedControlsProps {
  generationMode: VanitySecretGenerationMode
  onChangeGenerationMode: (mode: VanitySecretGenerationMode) => void
  seedScanMode: VanitySeedScanMode
  onChangeSeedScanMode: (scanMode: VanitySeedScanMode) => void
  seedWordCount?: VanitySeedWordCount
  onChangeSeedWordCount?: (wordCount: VanitySeedWordCount) => void
  addressesPerSecond?: number
  seedsPerSecond?: number
  disabled?: boolean
}

const INDEX_MODE_OPTIONS: ReadonlyArray<{
  mode: VanitySeedScanMode
  label: string
  pathText: string
  tooltip: string
}> = [
  { mode: 'main', label: 'Main (0)', pathText: "m/44'/60'/0'/0/0", tooltip: "Main: index 0 only (m/44'/60'/0'/0/0, 1 address per seed)" },
  { mode: 'fast', label: 'Fast (0–19)', pathText: "m/44'/60'/0'/0/{0..19}", tooltip: "Fast: indexes 0 to 19 (m/44'/60'/0'/0/{0..19}, 20 addresses per seed)" },
  { mode: 'wide', label: 'Wide (0–99)', pathText: "m/44'/60'/0'/0/{0..99}", tooltip: "Wide: indexes 0 to 99 (m/44'/60'/0'/0/{0..99}, 100 addresses per seed)" },
]

const formatCompactRate = (n: number): string =>
  n >= 1000 ? `${(n / 1000).toFixed(1)}k/s` : `${Math.max(1, Math.round(n))}/s`

export const VanitySeedControls = ({
  generationMode, onChangeGenerationMode, seedScanMode, onChangeSeedScanMode,
  seedWordCount = VANITY_DEFAULT_SEED_WORD_COUNT, onChangeSeedWordCount,
  addressesPerSecond = 0, seedsPerSecond, disabled = false,
}: VanitySeedControlsProps): React.ReactElement => {
  const addrsPerSeed = getAddressesPerSeedForScanMode(seedScanMode)
  const resolvedSeedsPerSec = typeof seedsPerSecond === 'number' && seedsPerSecond > 0
    ? seedsPerSecond
    : Math.max(1, Math.round(addressesPerSecond / addrsPerSeed))
  const activeOption = INDEX_MODE_OPTIONS.find((opt) => opt.mode === seedScanMode) ?? INDEX_MODE_OPTIONS[0]

  const handleSelectWordCount = (wc: VanitySeedWordCount): void => {
    if (generationMode !== 'seed-12') onChangeGenerationMode('seed-12')
    onChangeSeedWordCount?.(wc)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-lg border border-slate-800 bg-slate-950/80">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="text-xs font-medium text-slate-400">Generator Mode:</span>
        <div role="group" aria-label="Secret generation mode" className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
          <button
            type="button" disabled={disabled} onClick={() => onChangeGenerationMode('raw-key')}
            className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${generationMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" /><span>Raw key</span>
          </button>
          <button
            type="button" disabled={disabled} onClick={() => onChangeGenerationMode('seed-12')}
            className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${generationMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
          >
            <ListOrdered className="w-3.5 h-3.5 shrink-0" /><span>Seed ({seedWordCount}w)</span>
          </button>
        </div>
        <div role="group" aria-label="Seed word count" className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
          {VANITY_SEED_WORD_COUNTS.map((wc) => {
            const active = generationMode === 'seed-12' && seedWordCount === wc
            return (
              <button
                key={wc} type="button" disabled={disabled} onClick={() => handleSelectWordCount(wc)}
                aria-pressed={active}
                title={`BIP-39 ${wc}-word mnemonic (${wc === 24 ? '256-bit' : '128-bit'} entropy)`}
                className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${active ? 'bg-sky-400 text-slate-950 font-semibold' : seedWordCount === wc ? 'text-slate-200 hover:text-white' : 'text-slate-400 hover:text-white'} disabled:opacity-40`}
              >
                {wc} words
              </button>
            )
          })}
        </div>
        {generationMode === 'raw-key' && addressesPerSecond > 0 && (
          <span className="text-xs font-mono text-sky-300 tabular-nums">~{addressesPerSecond.toLocaleString('en-US')} addr/s</span>
        )}
      </div>

      {generationMode === 'seed-12' && (
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono min-w-0">
          <span className="text-slate-400">Index Mode:</span>
          <div role="group" aria-label="Seed derivation account range" className="inline-flex flex-wrap max-w-full rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
            {INDEX_MODE_OPTIONS.map((opt) => {
              const mult = getAddressesPerSeedForScanMode(opt.mode)
              const estRate = opt.mode === seedScanMode ? addressesPerSecond : Math.round(resolvedSeedsPerSec * mult)
              return (
                <button
                  key={opt.mode} type="button" disabled={disabled} onClick={() => onChangeSeedScanMode(opt.mode)} title={opt.tooltip}
                  className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-xs rounded transition-colors cursor-pointer ${seedScanMode === opt.mode ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'} disabled:opacity-40`}
                >
                  <span>{opt.label}</span>
                  <span className={seedScanMode === opt.mode ? 'text-slate-800 text-[10px]' : 'text-slate-500 text-[10px]'}>({formatCompactRate(estRate)})</span>
                </button>
              )
            })}
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">{activeOption.pathText}</span>
          <span aria-label="Seed mode throughput" className="inline-flex items-center gap-1.5 text-[11px] text-sky-300 tabular-nums">
            <span>{resolvedSeedsPerSec.toLocaleString('en-US')} seeds/s</span>
            <span className="text-slate-500">·</span>
            <span>{addressesPerSecond.toLocaleString('en-US')} addr/s</span>
          </span>
        </div>
      )}
    </div>
  )
}
