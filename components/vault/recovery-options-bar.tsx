// components/vault/recovery-options-bar.tsx — Recovery search modes, Load sample dropdown, saved wallet target picker, multi-path presets, index range, and passphrase
'use client'

import { useState } from 'react'
import { AlertTriangle, CheckSquare, Eye, EyeOff, FlaskConical, KeyRound, Square, Wallet as WalletIcon } from 'lucide-react'
import { DERIVATION_PATH_PRESETS, type DerivationPresetId } from '@/lib/derive'
import type { RecoverySearchMode } from '@/lib/recovery-helpers'
import { PUBLIC_TEST_VECTOR_BADGE_TEXT, RECOVERY_SAMPLE_FIXTURES, type RecoverySampleId } from '@/lib/recovery-samples'
import { useWalletStore } from '@/store/wallets'

interface RecoveryOptionsBarProps {
  wordCount: 12 | 24; onChangeWordCount: (count: 12 | 24) => void
  targetAddress: string; onChangeTargetAddress: (addr: string) => void
  mode: RecoverySearchMode; onChangeMode: (mode: RecoverySearchMode) => void
  wrongWordPosition: number; onChangeWrongWordPosition: (pos: number) => void
  selectedPresetIds: DerivationPresetId[]; onChangeSelectedPresetIds: (ids: DerivationPresetId[]) => void
  indexFrom: number; indexTo: number; onChangeIndexRange: (from: number, to: number) => void
  passphrase: string; onChangePassphrase: (val: string) => void
  activeSampleId: RecoverySampleId | null; onSelectSample: (sampleId: RecoverySampleId) => void
  disabled: boolean
}

export const RecoveryOptionsBar = ({
  wordCount, onChangeWordCount, targetAddress, onChangeTargetAddress,
  mode, onChangeMode, wrongWordPosition, onChangeWrongWordPosition,
  selectedPresetIds, onChangeSelectedPresetIds, indexFrom, indexTo, onChangeIndexRange,
  passphrase, onChangePassphrase, activeSampleId, onSelectSample, disabled,
}: RecoveryOptionsBarProps): React.ReactElement => {
  const wallets = useWalletStore((s) => s.wallets)
  const trackedAddresses = useWalletStore((s) => s.trackedAddresses)
  const [showPassphrase, setShowPassphrase] = useState<boolean>(false)
  const maxIdx = mode === 'word-pool' ? 5 : 20

  const savedTargets = [
    ...wallets.map((w) => ({ id: w.id, label: w.label, address: w.address })),
    ...trackedAddresses
      .filter((t) => !wallets.some((w) => w.address.toLowerCase() === t.address.toLowerCase()))
      .map((t) => ({ id: t.id, label: `${t.label} (Tracked)`, address: t.address })),
  ]
  const selectedSaved = savedTargets.some((t) => t.address.toLowerCase() === targetAddress.trim().toLowerCase()) ? targetAddress.trim() : ''

  const togglePreset = (id: DerivationPresetId): void => {
    if (selectedPresetIds.includes(id)) {
      if (selectedPresetIds.length > 1) onChangeSelectedPresetIds(selectedPresetIds.filter((p) => p !== id))
    } else {
      onChangeSelectedPresetIds([...selectedPresetIds, id])
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="recovery-sample-select" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <FlaskConical className="w-3.5 h-3.5 text-sky-400" />
            <span>Load sample</span>
          </label>
          <select
            id="recovery-sample-select" aria-label="Load sample" disabled={disabled} value={activeSampleId ?? ''}
            onChange={(e) => { if (e.target.value) onSelectSample(e.target.value as RecoverySampleId) }}
            className="px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
          >
            <option value="">Load sample...</option>
            {RECOVERY_SAMPLE_FIXTURES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>

        {activeSampleId && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-amber-300 bg-amber-950/60 border border-amber-500/50 rounded-md">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{PUBLIC_TEST_VECTOR_BADGE_TEXT}</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">Expected Target EVM Address (Address-Match Only)</label>
          <input
            type="text" disabled={disabled} value={targetAddress} onChange={(e) => onChangeTargetAddress(e.target.value)} placeholder="0x..."
            className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <WalletIcon className="w-3.5 h-3.5 text-sky-400" />
            <span>Pick target from saved wallets</span>
          </label>
          <select
            disabled={disabled || savedTargets.length === 0} value={selectedSaved}
            onChange={(e) => { if (e.target.value) onChangeTargetAddress(e.target.value) }}
            className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value="">{savedTargets.length === 0 ? 'No saved wallets available' : 'Select a saved wallet...'}</option>
            {savedTargets.map((item) => (
              <option key={item.id} value={item.address}>{item.label} — {item.address.slice(0, 8)}...{item.address.slice(-6)}</option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">Ordered Phrase Length</label>
          <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
            {([12, 24] as const).map((n) => (
              <button
                key={n} type="button" disabled={disabled} onClick={() => onChangeWordCount(n)}
                className={`flex-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${wordCount === n ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
              >
                {n} Words
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-800/80">
        <div className="md:col-span-4 space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">Search Mode</label>
          <div className="flex gap-1.5">
            <select
              disabled={disabled} value={mode} onChange={(e) => onChangeMode(e.target.value as RecoverySearchMode)}
              className="flex-1 px-2.5 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            >
              <option value="missing">1. Missing Words (max 2)</option>
              <option value="wrong-word">2. One Wrong Word (known position)</option>
              <option value="adjacent-swap">3. Two Adjacent Words Swapped</option>
              <option value="word-pool">4. Word pool (12–16 known words)</option>
            </select>
            {mode === 'wrong-word' && (
              <select
                disabled={disabled} value={wrongWordPosition} onChange={(e) => onChangeWrongWordPosition(Number(e.target.value))}
                title="Known wrong word position" className="w-24 px-2 py-2 text-xs font-mono bg-slate-950 border border-sky-500/60 rounded-md text-sky-300 focus:outline-none"
              >
                {Array.from({ length: wordCount }, (_, i) => <option key={i} value={i}>Slot #{i + 1}</option>)}
              </select>
            )}
          </div>
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-300">Derivation Path Presets ({selectedPresetIds.length})</label>
            <button
              type="button" disabled={disabled}
              onClick={() => onChangeSelectedPresetIds(selectedPresetIds.length === DERIVATION_PATH_PRESETS.length ? ['metamask'] : DERIVATION_PATH_PRESETS.map((p) => p.id))}
              className="text-[11px] font-mono text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              {selectedPresetIds.length === DERIVATION_PATH_PRESETS.length ? 'Only MetaMask' : 'Select All 3'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DERIVATION_PATH_PRESETS.map((p) => {
              const active = selectedPresetIds.includes(p.id)
              const shortName = p.id === 'metamask' ? 'MetaMask' : p.id === 'ledger-live' ? 'Ledger Live' : 'Legacy'
              return (
                <button
                  key={p.id} type="button" disabled={disabled} onClick={() => togglePreset(p.id)} title={p.label}
                  className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                    active ? 'bg-sky-950/80 border-sky-500/70 text-sky-200 font-semibold' : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {active ? <CheckSquare className="w-3 h-3 text-sky-400 shrink-0" /> : <Square className="w-3 h-3 text-slate-600 shrink-0" />}
                  <span className="truncate">{shortName}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">Index Range (0–{maxIdx})</label>
          <div className="flex items-center gap-1">
            <input
              type="number" min={0} max={maxIdx} disabled={disabled} value={indexFrom}
              onChange={(e) => { const from = Math.max(0, Math.min(maxIdx, Number(e.target.value) || 0)); onChangeIndexRange(from, Math.max(from, Math.min(maxIdx, indexTo))) }}
              className="w-full px-2 py-2 text-xs font-mono text-center bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
            <span className="text-xs text-slate-500">–</span>
            <input
              type="number" min={0} max={maxIdx} disabled={disabled} value={indexTo}
              onChange={(e) => { const to = Math.max(0, Math.min(maxIdx, Number(e.target.value) || 0)); onChangeIndexRange(Math.min(indexFrom, to), to) }}
              className="w-full px-2 py-2 text-xs font-mono text-center bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="flex items-center gap-1 text-xs font-medium text-slate-300">
            <KeyRound className="w-3 h-3 text-slate-400" />
            <span>BIP-39 Passphrase</span>
          </label>
          <div className="relative flex items-center">
            <input
              type={showPassphrase ? 'text' : 'password'} disabled={disabled} value={passphrase}
              onChange={(e) => onChangePassphrase(e.target.value)} placeholder="Optional" autoComplete="off"
              className="w-full pl-2.5 pr-7 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
            />
            <button
              type="button" onClick={() => setShowPassphrase((prev) => !prev)}
              className="absolute right-2 text-slate-500 hover:text-slate-300 cursor-pointer" title={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
            >
              {showPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
