// components/vault/vanity-seed-controls.tsx — Controls to toggle between Raw key and Seed 12 words generation modes
'use client'

import React from 'react'
import { KeyRound, ListOrdered } from 'lucide-react'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-worker'

export type VanitySecretGenerationMode = 'raw-key' | 'seed-12'

export interface VanitySeedControlsProps {
  generationMode: VanitySecretGenerationMode
  onChangeGenerationMode: (mode: VanitySecretGenerationMode) => void
  seedScanMode: VanitySeedScanMode
  onChangeSeedScanMode: (scanMode: VanitySeedScanMode) => void
  disabled?: boolean
}

export const VanitySeedControls = ({
  generationMode,
  onChangeGenerationMode,
  seedScanMode,
  onChangeSeedScanMode,
  disabled = false,
}: VanitySeedControlsProps): React.ReactElement => {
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
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="text-slate-400">Derivation:</span>
          <div
            role="group"
            aria-label="Seed derivation account range"
            className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5 gap-0.5"
          >
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeSeedScanMode('index0')}
              title="Derive only index 0: m/44'/60'/0'/0/0"
              className={`px-2 py-0.5 text-xs rounded transition-colors cursor-pointer ${
                seedScanMode === 'index0'
                  ? 'bg-sky-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              } disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              Index 0
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeSeedScanMode('scan0to9')}
              title="Scan indexes 0 to 9: m/44'/60'/0'/0/{0..9} (10 addresses per seed)"
              className={`px-2 py-0.5 text-xs rounded transition-colors cursor-pointer ${
                seedScanMode === 'scan0to9'
                  ? 'bg-sky-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              } disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              Scan 0 to 9
            </button>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            {seedScanMode === 'index0'
              ? "m/44'/60'/0'/0/0"
              : "m/44'/60'/0'/0/{0..9}"}
          </span>
        </div>
      )}
    </div>
  )
}
