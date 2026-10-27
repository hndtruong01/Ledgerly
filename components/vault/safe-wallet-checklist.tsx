// components/vault/safe-wallet-checklist.tsx — Step 1: Readiness checklist (offline, extension detection, screen share hints, BIP-39)
'use client'

import { AlertTriangle, CheckCircle2, Monitor, RefreshCw, ShieldCheck, Wifi, WifiOff } from 'lucide-react'
import type { ReadinessCheckResult } from '@/lib/safe-wallet'

interface Props {
  readiness: ReadinessCheckResult
  checking: boolean
  onRefresh: () => void
  onProceed: () => void
}

export const SafeWalletChecklist = ({
  readiness,
  checking,
  onRefresh,
  onProceed,
}: Props): React.ReactElement => {
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-sky-400" />
          Step 1: Security & Offline Readiness Checklist
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Verify your environment before generating high-value mnemonic seed phrases.
        </p>
      </div>

      <div className="grid gap-3">
        {/* Offline Status */}
        <div className={`p-3.5 rounded-xl border flex items-start gap-3 ${
          readiness.offline
            ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
            : 'bg-amber-950/20 border-amber-500/30 text-amber-300'
        }`}>
          {readiness.offline ? (
            <WifiOff className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Wifi className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="text-xs">
            <div className="font-semibold text-slate-200">
              {readiness.offline ? 'Air-Gapped / Offline Detected' : 'Online Connection Active (Warning)'}
            </div>
            <p className="mt-0.5 text-slate-400">
              {readiness.offline
                ? 'Network fetch failed and navigator reports offline. Your mnemonic will remain strictly isolated.'
                : 'For absolute maximum cold-storage security, turn off your Wi-Fi or unplug your Ethernet cable.'}
            </p>
          </div>
        </div>

        {/* Extensions Detection */}
        <div className={`p-3.5 rounded-xl border flex items-start gap-3 ${
          readiness.extensionsDetected
            ? 'bg-amber-950/20 border-amber-500/30 text-amber-300'
            : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
        }`}>
          {readiness.extensionsDetected ? (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="text-xs">
            <div className="font-semibold text-slate-200">
              {readiness.extensionsDetected
                ? `Browser Extensions Detected (${readiness.detectedExtensions.join(', ')})`
                : 'No Injected Wallet Extensions Detected'}
            </div>
            <p className="mt-0.5 text-slate-400">
              {readiness.extensionsDetected
                ? 'Third-party extensions can observe DOM and memory. Recommended: Open this wizard in Incognito without extensions.'
                : 'No injected Web3 providers (window.ethereum, Solana, Phantom) detected in the global scope.'}
            </p>
          </div>
        </div>

        {/* Screen Share / Privacy Hint */}
        <div className="p-3.5 rounded-xl border bg-slate-900/60 border-slate-800 flex items-start gap-3">
          <Monitor className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-slate-200">Shared Screen & Physical Privacy</div>
            <p className="mt-0.5 text-slate-400">
              Ensure you are not screen sharing (Zoom, Discord, Meet), streaming, or within line-of-sight of security cameras.
            </p>
          </div>
        </div>

        {/* BIP-39 Standard Guarantee */}
        <div className="p-3.5 rounded-xl border bg-slate-900/60 border-slate-800 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-slate-200">Full BIP-39 & BIP-44 EVM Standard</div>
            <p className="mt-0.5 text-slate-400">
              Generates an industry-standard 12 or 24-word English mnemonic with standard EVM derivation path{' '}
              <code className="text-sky-300 font-mono">m/44&apos;/60&apos;/0&apos;/0/0</code>. Compatible with Ledger, Trezor, and MetaMask.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={checking}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin text-sky-400' : ''}`} />
          <span>Re-check Environment</span>
        </button>

        <button
          type="button"
          onClick={onProceed}
          className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <span>Acknowledge & Continue</span>
        </button>
      </div>
    </div>
  )
}
