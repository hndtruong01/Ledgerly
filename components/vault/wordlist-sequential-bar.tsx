// components/vault/wordlist-sequential-bar.tsx — Sequential & Permuted progress bar with known-weak phase banner, coverage note, and per-shard Continue/Restart
'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight, Play, RotateCcw } from 'lucide-react'
import type { ProgressStorageSource } from '@/lib/sheets/progress-client'
import {
  formatBigIntCompact,
  parseNonNegativeBigInt,
  total,
  type DateWorkerShardRange,
  type SequentialWordCount,
  type ShardCheckpoint,
  type WordlistOrderingMode,
  type WordlistStreamPhase,
} from '@/lib/wordlist-sequential'

export interface WordlistSequentialBarProps {
  orderingMode: WordlistOrderingMode; wordCount: SequentialWordCount; isRunning: boolean; dateKey: string
  shardWorkerCount: number; onChangeShardWorkerCount: (count: number) => void
  shardSpecs: readonly DateWorkerShardRange[]; shardCheckpoints: Readonly<Record<string, ShardCheckpoint>>
  progressSource: ProgressStorageSource; activePhase: WordlistStreamPhase
  onContinueAll: () => void; onRestartAllFromZero: () => void
  onContinueShard: (workerId: number) => void; onRestartShardFromZero: (workerId: number) => void
}

const SHARD_COUNTS: ReadonlyArray<number> = [1, 2, 4]

export const WordlistSequentialBar = ({
  orderingMode, wordCount, isRunning, dateKey, shardWorkerCount, onChangeShardWorkerCount,
  shardSpecs, shardCheckpoints, progressSource, activePhase,
  onContinueAll, onRestartAllFromZero, onContinueShard, onRestartShardFromZero,
}: WordlistSequentialBarProps): React.ReactElement | null => {
  const [shardsOpen, setShardsOpen] = useState<boolean>(false)
  if (orderingMode === 'random') return null

  const spaceTotal = total(wordCount), totalCompact = formatBigIntCompact(spaceTotal)
  let sumVisit = BigInt(0), sumAttempts = 0, anyWeakActive = false
  for (const s of shardSpecs) {
    const cp = shardCheckpoints[s.shardId]
    if (!cp) continue
    sumVisit += parseNonNegativeBigInt(cp.visitIndex); sumAttempts += cp.attempts
    if (cp.phase === 'weak') anyWeakActive = true
  }
  const showWeakPhase = orderingMode === 'permuted' && (activePhase === 'weak' || anyWeakActive)
  const daySlot = shardSpecs[0]?.daySlot ?? 0
  const primaryCursor = shardSpecs[0] ? (shardCheckpoints[shardSpecs[0].shardId]?.cursor ?? '0') : '0'
  const sourceLabel = progressSource === 'sheet' ? 'Sheet' : progressSource === 'mongodb' ? 'MongoDB' : progressSource === 'local' ? 'Local' : 'New'

  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80 p-3 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-200">
          <span className="font-sans font-semibold text-sky-300">
            {orderingMode === 'permuted' ? `Permuted ${wordCount}w` : `Sequential ${wordCount}w`}
          </span>
          <span className="text-slate-600">·</span>
          <span>visit-index/total: <strong className="text-sky-300">{sumVisit.toLocaleString()}</strong> / <span className="text-slate-400">{totalCompact}</span></span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">cursor: <span className="text-slate-300">{formatBigIntCompact(parseNonNegativeBigInt(primaryCursor))}</span></span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">Day {daySlot + 1}/365 ({dateKey}) · {sourceLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded border border-slate-800 bg-slate-900 p-0.5 mr-1">
            {SHARD_COUNTS.map((cnt) => (
              <button key={cnt} type="button" disabled={isRunning} onClick={() => onChangeShardWorkerCount(cnt)} className={`px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${shardWorkerCount === cnt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{cnt}w</button>
            ))}
          </div>
          <button type="button" disabled={isRunning} onClick={onContinueAll} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/60 bg-sky-950/50 text-sky-200 hover:bg-sky-900/60 disabled:opacity-40 font-medium cursor-pointer whitespace-nowrap shrink-0">
            <Play className="w-3 h-3 fill-current" /><span>Continue</span>
          </button>
          <button type="button" disabled={isRunning} onClick={onRestartAllFromZero} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-40 font-medium cursor-pointer whitespace-nowrap shrink-0">
            <RotateCcw className="w-3 h-3" /><span>Restart from zero</span>
          </button>
          <button type="button" onClick={() => setShardsOpen((o) => !o)} aria-expanded={shardsOpen} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0">
            {shardsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}<span>Shards ({shardSpecs.length})</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        {showWeakPhase ? (
          <span className="text-amber-300 font-medium">Trying known-weak patterns first (all-same-word &amp; incrementing BIP-39 sequences, deduplicated against stream)</span>
        ) : (
          <span className="text-emerald-300 font-medium">{orderingMode === 'permuted' ? 'Full-cycle Feistel permutation stream active' : 'Sequential mixed-radix stream active'}</span>
        )}
        <span>Full coverage of 2048^{wordCount - 1} ({totalCompact}) is not realistic at this speed ({sumAttempts.toLocaleString()} checked).</span>
      </div>

      {shardsOpen && (
        <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
          {shardSpecs.map((s) => {
            const cp = shardCheckpoints[s.shardId], vIdx = parseNonNegativeBigInt(cp?.visitIndex), shardTotal = formatBigIntCompact(s.size)
            const phaseText = orderingMode === 'permuted' && (cp?.phase ?? 'weak') === 'weak' ? 'trying known-weak patterns first' : 'main stream'
            return (
              <div key={s.shardId} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-800/90 bg-slate-900/50 font-mono text-[11px] tabular-nums">
                <div className="flex flex-wrap items-center gap-2 text-slate-300">
                  <strong className="text-sky-300">Worker #{s.workerId}</strong>
                  <span className="text-slate-600">·</span>
                  <span>visit: <strong className="text-slate-100">{vIdx.toLocaleString()}</strong> / {shardTotal}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">range [{formatBigIntCompact(s.start)}..{formatBigIntCompact(s.end)})</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-amber-300/90">{phaseText}</span>
                </div>
                <div className="flex items-center gap-1.5 font-sans">
                  <button type="button" disabled={isRunning} onClick={() => onContinueShard(s.workerId)} className="px-2 py-0.5 rounded border border-sky-500/50 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0">Continue</button>
                  <button type="button" disabled={isRunning} onClick={() => onRestartShardFromZero(s.workerId)} className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0">Restart from zero</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
