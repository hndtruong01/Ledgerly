// components/vault/batch-header-bar.tsx — Header bar, seeds/sec readout, buffer warning, and memory guard for Wordlist batch generator
'use client'

import React from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import type { BatchGeneratorStatus } from '@/components/vault/batch-generator-controls'
import type { BitcoinAddressType } from '@/lib/btc'
import type { BatchSecretType } from '@/lib/secp256k1-key'
import type { ChainFamily } from '@/types/wallet'

const STATUS_PILL_STYLES: Record<BatchGeneratorStatus, string> = {
  Idle: 'bg-slate-800/80 text-slate-300 border-slate-700',
  Running: 'bg-sky-950/80 text-sky-300 border-sky-500/60',
  Done: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60',
  Stopped: 'bg-amber-950/80 text-amber-300 border-amber-500/60',
}

export interface BatchHeaderBarProps {
  status: BatchGeneratorStatus
  chainFamily: ChainFamily
  addressType: BitcoinAddressType
  secretType?: BatchSecretType
  speedPerSec?: number
  effectiveEntropyBits: number
  liveCount: number
  attemptsPerValid: number
  totalAttempts: number
  savedCount: number
  elapsedMs: number
  isContinuousOrDropped: boolean
  bufferLength: number
  droppedCount: number
  memoryGuardAlert: string | null
  autoSaveCapped?: boolean
}

export const BatchHeaderBar = ({
  status, chainFamily, addressType, secretType = 'seed', speedPerSec = 0, effectiveEntropyBits, liveCount,
  attemptsPerValid, totalAttempts, savedCount, elapsedMs,
  isContinuousOrDropped, bufferLength, droppedCount, memoryGuardAlert, autoSaveCapped,
}: BatchHeaderBarProps): React.ReactElement => {
  const unitLabel = secretType === 'private-key' ? 'keys/s' : 'seeds/s'
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">BIP-39 &amp; Key Batch Generator</h2>
          <p className="text-xs text-slate-400 mt-0.5">Generates checksum-verified mnemonics (WebCrypto 32x concurrent deriveBits) or raw keys offline.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border ${STATUS_PILL_STYLES[status]}`}>
            <span className={`w-2 h-2 rounded-full ${status === 'Running' ? 'bg-sky-400 animate-pulse' : status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-slate-400'}`} />
            <span>{status}</span>
          </span>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5">
            <span>Fmt: <strong className="text-amber-300">{chainFamily === 'bitcoin' ? `BTC (${addressType})` : chainFamily === 'solana' ? 'SOL' : chainFamily === 'tron' ? 'TRX' : 'EVM'}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Entropy: <strong className="text-emerald-400">{effectiveEntropyBits.toFixed(0)}b</strong></span>
            <span className="text-slate-700">|</span>
            <span>Gen: <strong className="text-sky-400">{liveCount.toLocaleString()}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Speed: <strong className="text-sky-300">{speedPerSec > 0 ? `${speedPerSec.toLocaleString()} ${unitLabel}` : `0 ${unitLabel}`}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Att/v: <strong className="text-violet-400">{attemptsPerValid > 0 ? attemptsPerValid.toFixed(1) : '—'}</strong> ({totalAttempts.toLocaleString()})</span>
            <span className="text-slate-700">|</span>
            <span>Saved: <strong className="text-emerald-400">{savedCount}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Time: <strong className="text-amber-400">{(elapsedMs / 1000).toFixed(1)}s</strong></span>
          </div>
        </div>
      </div>

      {autoSaveCapped && (
        <div className="px-3 py-2 rounded bg-amber-950/60 border border-amber-500/50 text-xs text-amber-200">
          Auto-save paused: Reached 50 wallet limit for this run.
        </div>
      )}

      {isContinuousOrDropped && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-md border border-sky-500/40 bg-sky-950/25 text-xs text-sky-200">
          <span className="inline-flex items-center gap-2 font-medium"><Info className="w-4 h-4 text-sky-400 shrink-0" /><span>Older results are dropped; Save selected keeps wallets</span></span>
          <span className="font-mono text-[11px] text-sky-300 tabular-nums">Buffer: {bufferLength}/1000{droppedCount > 0 ? ` · Dropped: ${droppedCount.toLocaleString()}` : ''}</span>
        </div>
      )}

      {memoryGuardAlert && (
        <div role="alert" className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-amber-500/50 bg-amber-950/35 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" /><span>{memoryGuardAlert}</span>
        </div>
      )}
    </>
  )
}
