// components/vault/partial-key-recovery-target-bar.tsx — Dual target bar supporting Target EVM Address and Kangaroo Public Key/TX Hash resolution
'use client'

import React, { useId } from 'react'
import { AlertTriangle, FileText, Key, Loader2, Sparkles } from 'lucide-react'
import type { ContiguousBlankRange } from '@/lib/partial-key-recovery'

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
  disabled = false,
}) => {
  const txId = useId()
  const isKangarooEligible = Boolean(contiguousRange && contiguousRange.isContiguous)
  const isKangarooActive = isKangarooEligible && Boolean(targetPublicKey.trim())

  return (
    <div className="space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4 text-primary" />
          <span className="text-xs font-semibold tracking-wide uppercase text-foreground">Target Configuration</span>
        </div>
        {isKangarooActive ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Sparkles className="h-3 w-3 animate-pulse" />
            Kangaroo Accelerated (O(√W))
          </span>
        ) : isKangarooEligible ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
            Contiguous range detected — add Public Key for Kangaroo
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            Linear Stepper Mode
          </span>
        )}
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
              isTargetInvalid ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500'
            }`}
          />
          {isTargetInvalid && (
            <p role="alert" className="text-xs font-mono text-rose-400">
              Enter a valid 40-hex 0x EVM address or leave blank.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor={txId} className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Target Public Key or Outgoing TX Hash</span>
            {targetPublicKey && <span className="text-[11px] text-emerald-500 font-mono">Curve Point Active</span>}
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
                if (val.startsWith('04') || val.startsWith('02') || val.startsWith('03')) {
                  onTargetPublicKeyChange(val)
                }
              }}
              disabled={disabled || isResolvingTx}
              className="w-full min-h-[44px] rounded-md border border-slate-800 bg-slate-950 px-3 py-2 text-base font-mono text-slate-100 transition-colors focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
            <button
              type="button"
              onClick={onResolveTxHash}
              disabled={disabled || isResolvingTx || !targetTxHash.trim()}
              className="inline-flex shrink-0 items-center gap-1 min-h-[44px] rounded-md border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50"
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
        <div className="flex items-center gap-1.5 rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{txResolveError}</span>
        </div>
      )}

      {targetPublicKey && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-background/50 px-2.5 py-1 text-[11px] font-mono text-muted-foreground border border-border/40">
          <span className="truncate">Public Key: {targetPublicKey}</span>
          <button
            type="button"
            onClick={() => {
              onTargetPublicKeyChange('')
              onTargetTxHashChange('')
            }}
            disabled={disabled}
            className="text-xs text-muted-foreground hover:text-foreground hover:underline shrink-0"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  )
}
