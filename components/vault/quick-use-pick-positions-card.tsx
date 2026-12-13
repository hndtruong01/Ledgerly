// components/vault/quick-use-pick-positions-card.tsx — Pick positions card for Quick Use Vanity
'use client'

import React, { useMemo, useState } from 'react'
import { ExternalLink, Grid, Shuffle } from 'lucide-react'
import { QuickUsePositionsStrip } from '@/components/vault/quick-use-positions-strip'
import {
  buildMaskedPreview, buildPositionsResultFromSlots, isValidAddressBody, normalizeAddressBody,
  resolveOwnWalletAddress, selectManualSlots, selectPositions, selectRandomSlots, type PositionStrategy,
} from '@/lib/vanity-positions'
import type { VanityPatternInput } from '@/lib/vanity-rules'
import { selectWallets, useWalletStore } from '@/store/wallets'

const STRATEGY_OPTIONS: ReadonlyArray<{ value: PositionStrategy; label: string }> = [
  { value: 'smart', label: 'Smart (score-ranked)' },
  { value: 'ends', label: 'Ends (bookends)' },
  { value: 'spread', label: 'Spread (evenly spaced)' },
  { value: 'block', label: 'Block (contiguous)' },
  { value: 'random', label: 'Random slots' },
  { value: 'manual', label: 'Manual (click cells)' },
]

const isPositionStrategy = (v: string): v is PositionStrategy =>
  STRATEGY_OPTIONS.some((opt) => opt.value === v)

export interface QuickUsePickPositionsCardProps {
  address: string
  ownWallets?: readonly string[]
  onOpenSameTab: (pattern: VanityPatternInput) => void
  onOpenNewTab: (pattern: VanityPatternInput) => void
}

export const QuickUsePickPositionsCard = ({
  address,
  ownWallets,
  onOpenSameTab,
  onOpenNewTab,
}: QuickUsePickPositionsCardProps): React.ReactElement | null => {
  const storeWallets = useWalletStore(selectWallets)
  const cohortAddresses = useMemo(() => ownWallets ?? storeWallets.map((w) => w.address), [ownWallets, storeWallets])
  const sourceAddress = useMemo(() => resolveOwnWalletAddress(address, cohortAddresses), [address, cohortAddresses])

  const [n, setN] = useState<number>(4)
  const [strategy, setStrategy] = useState<PositionStrategy>('smart')
  const [blockStart, setBlockStart] = useState<number>(0)
  const [manualSlots, setManualSlots] = useState<number[]>([0, 1, 38, 39])
  const [randomSlots, setRandomSlots] = useState<number[]>([0, 10, 25, 39])

  const addressBody = useMemo(() => (sourceAddress ? normalizeAddressBody(sourceAddress).toLowerCase() : ''), [sourceAddress])

  const result = useMemo(() => {
    if (!sourceAddress || !isValidAddressBody(addressBody)) return null
    const ctx = { wallets: cohortAddresses, blockStart, manualSlots }
    if (strategy === 'random') return buildPositionsResultFromSlots(randomSlots.slice(0, n), sourceAddress, ctx)
    if (strategy === 'manual' && manualSlots.length > 9) return buildPositionsResultFromSlots(manualSlots, sourceAddress, ctx)
    return selectPositions(strategy, n, sourceAddress, ctx)
  }, [sourceAddress, addressBody, cohortAddresses, strategy, n, blockStart, manualSlots, randomSlots])

  if (!sourceAddress || !result) return null

  const handleSliderChange = (nextVal: number): void => {
    const clamped = Math.max(1, Math.min(9, Math.floor(nextVal)))
    setN(clamped)
    if (strategy === 'manual') setManualSlots(selectManualSlots(clamped, result.slots))
    else if (strategy === 'random') setRandomSlots(selectRandomSlots(clamped))
  }

  const handleStrategyChange = (raw: string): void => {
    if (!isPositionStrategy(raw)) return
    if (raw === 'manual') setManualSlots(result.slots.slice(0, 9))
    if (raw === 'random') setRandomSlots(selectRandomSlots(n))
    setStrategy(raw)
  }

  const handleReshuffle = (): void => {
    if (strategy === 'block') { setBlockStart((prev) => (prev + 3) % Math.max(1, 41 - n)); return }
    const fresh = selectRandomSlots(n)
    setRandomSlots(fresh); setManualSlots(fresh); setStrategy('random')
  }

  const handleToggleSlot = (slotIdx: number): void => {
    const active = result.slots, exists = active.includes(slotIdx)
    const nextSlots = exists ? (active.length > 1 ? active.filter((s) => s !== slotIdx) : active) : [...active, slotIdx].sort((a, b) => a - b)
    setManualSlots(nextSlots); setStrategy('manual')
    if (nextSlots.length >= 1 && nextSlots.length <= 9) setN(nextSlots.length)
  }

  const maskedPreview = buildMaskedPreview(sourceAddress, result.positions)

  return (
    <div className="rounded-xl border border-sky-500/30 bg-slate-900/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
          <Grid className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Pick positions</span>
          <span className="text-[11px] font-mono text-slate-400">· Own wallet 0x{addressBody.slice(0, 6)}…{addressBody.slice(-4)}</span>
        </div>
        <button type="button" onClick={handleReshuffle} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-slate-950 hover:bg-slate-800 text-[11px] font-mono text-sky-300 cursor-pointer">
          <Shuffle className="w-3 h-3" /><span>Reshuffle</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center text-xs">
        <label className="flex items-center gap-2 font-mono text-slate-300">
          <span className="shrink-0">Positions (n={n}):</span>
          <input type="range" aria-label="Number of fixed positions n" min={1} max={9} step={1} value={n} onChange={(e) => handleSliderChange(Number(e.target.value))} className="w-full accent-sky-400 cursor-pointer" />
        </label>
        <label className="flex items-center justify-between sm:justify-end gap-2 font-mono text-slate-300">
          <span className="shrink-0">Strategy:</span>
          <select aria-label="Position selection strategy" value={strategy} onChange={(e) => handleStrategyChange(e.target.value)} className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-base sm:text-xs text-slate-100 font-mono">
            {STRATEGY_OPTIONS.map((opt) => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
          </select>
        </label>
      </div>

      <QuickUsePositionsStrip addressBody={addressBody} positions={result.positions} maskedPreview={maskedPreview} smartScore={result.smartScore} feasibility={result.feasibility} onToggleSlot={handleToggleSlot} />

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button type="button" disabled={result.feasibility.blocked} onClick={() => onOpenSameTab(result.pattern)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 text-xs font-semibold cursor-pointer">
          Open in Vanity
        </button>
        <button type="button" disabled={result.feasibility.blocked} onClick={() => onOpenNewTab(result.pattern)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 text-xs cursor-pointer">
          <ExternalLink className="w-3.5 h-3.5" /><span>Open in New Tab</span>
        </button>
      </div>
    </div>
  )
}
