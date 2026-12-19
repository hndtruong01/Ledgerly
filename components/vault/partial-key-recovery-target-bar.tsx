// components/vault/partial-key-recovery-target-bar.tsx — Dual target bar with unboxed auto-routing readout for Linear, BSGS (<=32-bit), and Pollard's Kangaroo
'use client'

import React, { useId } from 'react'
import { AlertTriangle, FileText, Key, Loader2 } from 'lucide-react'
import { selectRecoveryEngine, type ContiguousBlankRange, type EngineSelectionResult } from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryTargetBarProps {
  readonly targetAddress: string
  readonly onTargetAddressChange: (val: string) => void
  readonly isTargetInvalid: boolean
  readonly targetPublicKey: string
  readonly onTargetPublicKeyChange: (val: string) => void
  readonly targetTxHash: string
  readonly onTargetTxHashChange: (val: string) => void
  readonly isResolvingTx: boolean
  readonly txResolveError: string | null
  readonly onResolveTxHash: () => void
  readonly contiguousRange: ContiguousBlankRange | null
  readonly engineSelection?: EngineSelectionResult
  readonly disabled?: boolean
}

export const PartialKeyRecoveryTargetBar: React.FC<PartialKeyRecoveryTargetBarProps> = ({
  targetAddress,
  onTargetAddressChange,
  isTargetInvalid,
  targetPublicKey,
  onTargetPublicKeyChange,
  targetTxHash,
  onTargetTxHashChange,
  isResolvingTx,
  txResolveError,
  onResolveTxHash,
  contiguousRange,
  engineSelection,
  disabled = false,
}) => {
  const txId = useId()
  const routing = engineSelection ?? selectRecoveryEngine(contiguousRange, targetPublicKey)
  const routeTone = routing.mode === 'bsgs' || routing.mode === 'kangaroo'
    ? 'text-emerald-400'
    : contiguousRange?.isContiguous
      ? 'text-amber-300'
      : 'text-slate-400'

  return (
    <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-100">Target Configuration</span>
        </div>
        <span className={`text-xs font-mono tabular-nums ${routeTone}`}>
          {routing.reason}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="pkr-target-address" className="flex items-center justify-between text-xs font-medium text-slate-300">
            <span>Target EVM Address (Optional)</span>
            {isTargetInvalid && <span className="text-rose-400 text-[11px]">Must be 40 hex chars</span>}
          </label>
          <input
            id="pkr-target-address"
            type="text"
            placeholder="0x... (matches any own wallet if empty)"
            value={targetAddress}
            onChange={(e) => onTargetAddressChange(e.target.value)}
            disabled={disabled}
            className={`w-full min-h-[44px] rounded-md border bg-slate-950 px-3 py-2 text-base font-mono text-slate-100 transition-colors focus:outline-none focus:ring-1 ${
              isTargetInvalid ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-800 focus:border-sky-400 focus:ring-sky-400'
            }`}
          />
          {isTargetInvalid && (
            <p role="alert" className="text-xs font-mono text-rose-400">
              Enter a valid 40-hex 0x EVM address or leave blank.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor={txId} className="flex items-center justify-between text-xs font-medium text-slate-300">
            <span>Target Public Key or Outgoing TX Hash</span>
            {targetPublicKey && <span className="text-[11px] text-emerald-400 font-mono">Curve point active</span>}
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id={txId}
              type="text"
              placeholder="0x... (TX Hash) or 04... (Public Key)"
              value={targetTxHash || targetPublicKey}
              onChange={(e) => {
                const val = e.target.value
                onTargetTxHashChange(val)
                const clean = val.trim().replace(/^0x/i, '')
                if (!clean) {
                  onTargetPublicKeyChange('')
                } else if (clean.startsWith('04') || clean.startsWith('02') || clean.startsWith('03')) {
                  onTargetPublicKeyChange(val.trim())
                }
              }}
              disabled={disabled || isResolvingTx}
              className="w-full min-h-[44px] rounded-md border border-slate-800 bg-slate-950 px-3 py-2 text-base font-mono text-slate-100 transition-colors focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
            />
            <button
              type="button"
              onClick={onResolveTxHash}
              disabled={disabled || isResolvingTx || !targetTxHash.trim()}
              className="inline-flex shrink-0 items-center gap-1 min-h-[44px] rounded-md border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Resolve uncompressed public key from Ethereum transaction"
            >
              {isResolvingTx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <>
                  <FileText className="h-3.5 w-3.5" />
                  <span>Resolve</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {txResolveError && (
        <div className="flex items-center gap-1.5 text-xs text-rose-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{txResolveError}</span>
        </div>
      )}

      {targetPublicKey && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2 text-[11px] font-mono text-slate-400">
          <span className="truncate">Public key: {targetPublicKey}</span>
          <button
            type="button"
            onClick={() => {
              onTargetPublicKeyChange('')
              onTargetTxHashChange('')
            }}
            disabled={disabled}
            className="text-xs text-slate-300 hover:text-slate-100 hover:underline shrink-0 cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  )
}
