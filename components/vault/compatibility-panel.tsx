// components/vault/compatibility-panel.tsx — Chain derivation compatibility matrix, preset selector, and multi-path warning banner
'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, ShieldAlert, SlidersHorizontal } from 'lucide-react'
import { CHAIN_COMPATIBILITY_SPECS, getChainCompatibility } from '@/lib/chains/compatibility'

interface CompatibilityPanelProps {
  chainId?: string
  onChainChange?: (chainId: string, defaultPath: string) => void
  selectedPath?: string
  onPathChange?: (path: string) => void
  verifiedInOfficialWallet?: boolean
  onVerifiedChange?: (checked: boolean) => void
  showVerifyGate?: boolean
}

export const CompatibilityPanel = ({
  chainId: controlledChainId,
  onChainChange,
  selectedPath: controlledPath,
  onPathChange,
  verifiedInOfficialWallet = false,
  onVerifiedChange,
  showVerifyGate = false,
}: CompatibilityPanelProps): React.ReactElement => {
  const [internalChain, setInternalChain] = useState<string>('ethereum')
  const activeChainId = controlledChainId ?? internalChain
  const spec = getChainCompatibility(activeChainId) ?? CHAIN_COMPATIBILITY_SPECS[0]
  const [internalPath, setInternalPath] = useState<string>(spec.defaultPath)
  const activePath = controlledPath ?? internalPath

  const handleSelectChain = (nextChainId: string): void => {
    const nextSpec = getChainCompatibility(nextChainId) ?? CHAIN_COMPATIBILITY_SPECS[0]
    setInternalChain(nextChainId)
    setInternalPath(nextSpec.defaultPath)
    onChainChange?.(nextChainId, nextSpec.defaultPath)
    onPathChange?.(nextSpec.defaultPath)
    onVerifiedChange?.(false)
  }

  const handleSelectPreset = (nextPath: string): void => {
    setInternalPath(nextPath)
    onPathChange?.(nextPath)
    onVerifiedChange?.(false)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/60 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Multi-Chain Derivation & Wallet Compatibility Matrix
          </h3>
        </div>
        <a
          href={spec.officialDocUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 transition-colors"
        >
          <span>Official Spec Docs</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Network / Chain</label>
          <select
            value={spec.chainId}
            onChange={(e) => handleSelectChain(e.target.value)}
            className="w-full px-3 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
          >
            {CHAIN_COMPATIBILITY_SPECS.map((c) => (
              <option key={c.chainId} value={c.chainId}>
                {c.name} ({c.symbol}) — {c.curve}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Derivation Path Preset</label>
          <select
            value={activePath}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="w-full px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
          >
            {spec.presets.map((p) => (
              <option key={p.id} value={p.pathTemplate}>
                {p.label} — {p.pathTemplate}
              </option>
            ))}
          </select>
        </div>
      </div>

      {spec.multiPathWarning && (
        <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/40 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-300">Wallet-Specific Derivation Paths: </span>
            {spec.multiPathWarning}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800/80">
          <span className="text-slate-400 block mb-0.5">Default Path Template</span>
          <code className="font-mono text-sky-300 font-semibold">{spec.defaultPath}</code>
        </div>
        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800/80">
          <span className="text-slate-400 block mb-0.5">Cryptographic Curve</span>
          <span className="font-mono text-slate-200 font-medium">{spec.curve}</span>
        </div>
        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800/80">
          <span className="text-slate-400 block mb-0.5">Address Encoding</span>
          <span className="text-slate-200 font-medium">{spec.addressFormat}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-400 block">Known Compatible Wallets</span>
        <div className="flex flex-wrap gap-2">
          {spec.wallets.map((w) => (
            <span
              key={w.name}
              title={w.notes}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border ${
                w.verified
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}
            >
              {w.verified ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-3 h-3 text-amber-400" />
              )}
              <span>{w.name}</span>
              {!w.verified && (
                <span className="px-1.5 py-0.2 text-[10px] font-mono uppercase bg-amber-500/20 text-amber-300 rounded">
                  Unverified
                </span>
              )}
            </span>
          ))}
        </div>
      </div>

      {showVerifyGate && !spec.isEvm && (
        <div className="pt-2 border-t border-slate-800">
          <label className="flex items-center gap-2.5 cursor-pointer text-xs text-amber-200 bg-amber-950/25 border border-amber-500/30 rounded-lg p-3">
            <input
              type="checkbox"
              checked={verifiedInOfficialWallet}
              onChange={(e) => onVerifiedChange?.(e.target.checked)}
              className="rounded border-amber-500/50 text-sky-500 focus:ring-sky-500"
            />
            <span className="font-medium">
              I verified this address in the official wallet ({spec.name}) before saving
            </span>
          </label>
        </div>
      )}
    </section>
  )
}
