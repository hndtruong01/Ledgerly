// components/vault/vanity-seed-controls.tsx — Controls to toggle between Raw key and Seed 12 words (Main/Fast/Wide index modes + seeds/s and addresses/s readout)
'use client'

import React from 'react'
import { KeyRound, ListOrdered } from 'lucide-react'
import { getAddressesPerSeedForScanMode, type VanitySeedScanMode } from '@/lib/vanity-seed-core'

export type VanitySecretGenerationMode = 'raw-key' | 'seed-12'

export interface VanitySeedControlsProps {
  generationMode: VanitySecretGenerationMode
  onChangeGenerationMode: (mode: VanitySecretGenerationMode) => void
  seedScanMode: VanitySeedScanMode
  onChangeSeedScanMode: (scanMode: VanitySeedScanMode) => void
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
  {
    mode: 'main',
    label: 'Main (0)',
    pathText: "m/44'/60'/0'/0/0",
    tooltip: "Main: index 0 only (m/44'/60'/0'/0/0, 1 address per seed)",
  },
  {
    mode: 'fast',
    label: 'Fast (0–19)',
    pathText: "m/44'/60'/0'/0/{0..19}",
    tooltip: "Fast: indexes 0 to 19 (m/44'/60'/0'/0/{0..19}, 20 addresses per seed)",
  },
  {
    mode: 'wide',
    label: 'Wide (0–99)',
    pathText: "m/44'/60'/0'/0/{0..99}",
    tooltip: "Wide: indexes 0 to 99 (m/44'/60'/0'/0/{0..99}, 100 addresses per seed)",
  },
]

export const VanitySeedControls = ({
  generationMode,
  onChangeGenerationMode,
  seedScanMode,
  onChangeSeedScanMode,
  addressesPerSecond = 0,
  seedsPerSecond,
  disabled = false,
}: VanitySeedControlsProps): React.ReactElement => {
  const addrsPerSeed = getAddressesPerSeedForScanMode(seedScanMode)
  const resolvedSeedsPerSec =
    typeof seedsPerSecond === 'number' && seedsPerSecond > 0
      ? seedsPerSecond
      : Math.max(0, Math.round(addressesPerSecond / addrsPerSeed))
  const activeOption =
    INDEX_MODE_OPTIONS.find((opt) => opt.mode === seedScanMode) ?? INDEX_MODE_OPTIONS[0]

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-lg border border-slate-800 bg-slate-950/80">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-400">Generator Mode:</span>
        <div
          role="group"
          aria-label="Secret generation mode"
          className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5"
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeGenerationMode('raw-key')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
              generationMode === 'raw-key'
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>Raw key (secp256k1)</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeGenerationMode('seed-12')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
              generationMode === 'seed-12'
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <ListOrdered className="w-3.5 h-3.5 shrink-0" />
            <span>Seed 12 words (BIP-39)</span>
          </button>
        </div>
      </div>

      {generationMode === 'seed-12' && (
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
          <span className="text-slate-400">Index Mode:</span>
          <div
            role="group"
            aria-label="Seed derivation account range"
            className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5"
          >
            {INDEX_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                disabled={disabled}
                onClick={() => onChangeSeedScanMode(opt.mode)}
                title={opt.tooltip}
                className={`px-2 py-0.5 text-xs rounded transition-colors cursor-pointer ${
                  seedScanMode === opt.mode
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                } disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            {activeOption.pathText}
          </span>
          <span
            aria-label="Seed mode throughput"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-sky-800/50 bg-sky-950/30 text-[11px] text-sky-300 tabular-nums"
          >
            <span>{resolvedSeedsPerSec.toLocaleString('en-US')} seeds/s</span>
            <span className="text-slate-500">·</span>
            <span>{addressesPerSecond.toLocaleString('en-US')} addresses/s</span>
          </span>
        </div>
      )}
    </div>
  )
}
