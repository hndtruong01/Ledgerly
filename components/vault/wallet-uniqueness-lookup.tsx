// components/vault/wallet-uniqueness-lookup.tsx — Interactive arbitrary substring uniqueness lookup (click-and-drag hex selection or start/length inputs) within active cohort scope
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Crosshair, ExternalLink, Sparkles, X } from 'lucide-react'
import {
  computeSubstringUniqueness,
  type SubstringUniquenessMatch,
  type WalletAddressProfile,
} from '@/lib/wallet-analytics'

export interface WalletUniquenessLookupProps {
  profile: WalletAddressProfile
  scopedProfiles: readonly WalletAddressProfile[]
  initialStartPos?: number
  initialLength?: number
  onSelectWalletById?: (walletId: string) => void
  onClose?: () => void
  compact?: boolean
}

export const WalletUniquenessLookup = ({
  profile,
  scopedProfiles,
  initialStartPos = 0,
  initialLength = 4,
  onSelectWalletById,
  onClose,
  compact = false,
}: WalletUniquenessLookupProps): React.ReactElement => {
  const maxIdx = Math.max(0, profile.rawBody.length - 1)
  const [startPos, setStartPos] = useState<number>(() => Math.max(0, Math.min(maxIdx, initialStartPos)))
  const [length, setLength] = useState<number>(() => Math.max(1, Math.min(profile.rawBody.length - startPos, initialLength)))
  const [dragAnchor, setDragAnchor] = useState<number | null>(null)

  useEffect(() => {
    const clampedStart = Math.max(0, Math.min(maxIdx, initialStartPos))
    const clampedLen = Math.max(1, Math.min(profile.rawBody.length - clampedStart, initialLength))
    setStartPos(clampedStart)
    setLength(clampedLen)
  }, [profile.id, initialStartPos, initialLength, maxIdx, profile.rawBody.length])

  useEffect(() => {
    if (dragAnchor === null) return
    const handleUp = (): void => setDragAnchor(null)
    window.addEventListener('mouseup', handleUp)
    return () => window.removeEventListener('mouseup', handleUp)
  }, [dragAnchor])

  const result = useMemo(
    () => computeSubstringUniqueness(profile, scopedProfiles, startPos, length),
    [profile, scopedProfiles, startPos, length]
  )

  const handleCharMouseDown = (idx: number): void => {
    setDragAnchor(idx)
    setStartPos(idx)
    setLength(1)
  }

  const handleCharMouseEnter = (idx: number): void => {
    if (dragAnchor === null) return
    const lo = Math.min(dragAnchor, idx)
    const hi = Math.max(dragAnchor, idx)
    setStartPos(lo)
    setLength(hi - lo + 1)
  }

  const handleStartChange = (raw: string): void => {
    const parsed = Number.parseInt(raw, 10)
    if (Number.isNaN(parsed)) return
    const nextStart = Math.max(0, Math.min(maxIdx, parsed))
    setStartPos(nextStart)
    setLength((prev) => Math.max(1, Math.min(profile.rawBody.length - nextStart, prev)))
  }

  const handleLengthChange = (raw: string): void => {
    const parsed = Number.parseInt(raw, 10)
    if (Number.isNaN(parsed)) return
    const maxAllowed = Math.max(1, profile.rawBody.length - startPos)
    setLength(Math.max(1, Math.min(maxAllowed, parsed)))
  }

  const renderMatchesList = (matches: SubstringUniquenessMatch[], emptyText: string): React.ReactElement => {
    if (matches.length === 0) {
      return (
        <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-300 bg-emerald-950/40 border border-emerald-500/40 rounded px-2.5 py-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{emptyText}</span>
        </div>
      )
    }

    return (
      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
        {matches.map((m) => (
          <button
            key={m.walletId}
            type="button"
            onClick={() => onSelectWalletById?.(m.walletId)}
            title={`Open wallet detail for ${m.label} (${m.address}) · matched at pos ${m.matchPositions.join(', ')}`}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-sky-500/60 text-slate-200 cursor-pointer"
          >
            <span className="font-sans font-semibold text-sky-300">{m.label}</span>
            <span className="text-slate-500">({m.walletId.slice(0, 8)})</span>
            <span className="text-[10px] text-amber-300">pos[{m.matchPositions.join(',')}]</span>
            <ExternalLink className="w-2.5 h-2.5 text-slate-400 shrink-0" />
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-sky-500/40 bg-slate-950/95 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-100">
            Interactive Substring Uniqueness Lookup · <span className="text-sky-300">{profile.label}</span>
          </span>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-900 border border-slate-800 text-slate-300">
            Cohort: {result.scopedCohortCount} wallet{result.scopedCohortCount === 1 ? '' : 's'} ({result.otherWalletsCount} other)
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close substring uniqueness lookup"
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <p className="text-[11px] text-slate-400">
        Click and drag across the hex characters below or enter a start position (0–{maxIdx}) and length to check how many other wallets in the current cohort scope share that substring.
      </p>

      <div className="p-2.5 rounded-md border border-slate-800 bg-slate-900/90 space-y-2 select-none">
        <div className="flex items-center gap-0.5 font-mono text-xs overflow-x-auto pb-1">
          <span className="text-slate-500 mr-0.5 shrink-0">{profile.prefix}</span>
          {profile.rawBody.split('').map((ch, idx) => {
            const isSelected = idx >= result.startPos && idx < result.endPos
            return (
              <span
                key={idx}
                onMouseDown={() => handleCharMouseDown(idx)}
                onMouseEnter={() => handleCharMouseEnter(idx)}
                title={`Position ${idx}: '${ch}' (click and drag to select substring)`}
                className={`px-0.5 py-0.5 rounded-[2px] cursor-ew-resize transition-colors ${
                  isSelected
                    ? 'bg-sky-400 text-slate-950 font-bold'
                    : 'text-slate-200 hover:bg-slate-800'
                }`}
              >
                {ch}
              </span>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1 text-slate-300">
              <span>Start (0–{maxIdx}):</span>
              <input
                type="number"
                min={0}
                max={maxIdx}
                value={result.startPos}
                onChange={(e) => handleStartChange(e.target.value)}
                aria-label="Substring start position"
                className="w-16 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-base sm:text-xs text-slate-100 text-center"
              />
            </label>
            <label className="inline-flex items-center gap-1 text-slate-300">
              <span>Length (1–{Math.max(1, profile.rawBody.length - result.startPos)}):</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, profile.rawBody.length - result.startPos)}
                value={result.length}
                onChange={(e) => handleLengthChange(e.target.value)}
                aria-label="Substring length"
                className="w-16 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-base sm:text-xs text-slate-100 text-center"
              />
            </label>
          </div>
          <div className="inline-flex items-center gap-1.5 text-slate-300">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Selected:</span>
            <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/50 text-sky-200 font-bold">
              &quot;{result.rawSubstring}&quot;
            </span>
            <span className="text-slate-400">
              (pos {result.startPos}..{result.endPos - 1}, len {result.length})
            </span>
          </div>
        </div>
      </div>

      <div className={`grid grid-cols-1 ${compact ? '' : 'md:grid-cols-2'} gap-3`}>
        <div className="p-3 rounded-md border border-slate-800 bg-slate-900/60 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">Shared at ANY Position (0–{maxIdx})</span>
            <span className="font-mono font-bold text-sky-300">
              {result.anyPositionCount} other wallet{result.anyPositionCount === 1 ? '' : 's'}
            </span>
          </div>
          {renderMatchesList(
            result.anyPositionMatches,
            'Unique within scope — 0 other wallets share this'
          )}
        </div>

        <div className="p-3 rounded-md border border-slate-800 bg-slate-900/60 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">
              Shared at EXACT Position (pos[{result.startPos}..{result.endPos - 1}])
            </span>
            <span className="font-mono font-bold text-amber-300">
              {result.exactPositionCount} other wallet{result.exactPositionCount === 1 ? '' : 's'}
            </span>
          </div>
          {renderMatchesList(
            result.exactPositionMatches,
            'Unique within scope — 0 other wallets share this'
          )}
        </div>
      </div>
    </div>
  )
}
