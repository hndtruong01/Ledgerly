// components/vault/wallets-compatibility-tab.tsx — Compatibility tab: derivation/chain compatibility matrix and natural-language search (collapsed by default)
'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight, SlidersHorizontal, Sparkles } from 'lucide-react'
import { CompatibilityPanel } from '@/components/vault/compatibility-panel'
import { WalletsNlSearchCard } from '@/components/vault/wallets-nl-search-card'

export const WalletsCompatibilityTab = (): React.ReactElement => {
  const [matrixExpanded, setMatrixExpanded] = useState<boolean>(false)
  const [nlSearchExpanded, setNlSearchExpanded] = useState<boolean>(false)

  return (
    <div className="space-y-4">
      <div className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setMatrixExpanded((v) => !v)}
          aria-expanded={matrixExpanded}
          className="wallets-btn-press w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-900/80 cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Derivation &amp; Chain Compatibility Matrix
              </h2>
              <p className="text-xs text-slate-400">
                Inspect BIP-44 / BIP-84 / SLIP-0010 / TON Native derivation path presets, curves, and official wallet compatibility across chains.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono text-sky-400 shrink-0">
            <span>{matrixExpanded ? 'Collapse' : 'Expand'}</span>
            {matrixExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
        </button>

        {matrixExpanded && (
          <div className="wallets-tab-fade p-4 pt-0 border-t border-slate-800/80">
            <CompatibilityPanel />
          </div>
        )}
      </div>

      <div className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setNlSearchExpanded((v) => !v)}
          aria-expanded={nlSearchExpanded}
          className="wallets-btn-press w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-900/80 cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Natural-Language Wallet Search (AI-Powered)
              </h2>
              <p className="text-xs text-slate-400">
                Translate English or Vietnamese natural-language queries into structured wallet filters without exposing private keys or addresses.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono text-emerald-400 shrink-0">
            <span>{nlSearchExpanded ? 'Collapse' : 'Expand'}</span>
            {nlSearchExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
        </button>

        {nlSearchExpanded && (
          <div className="wallets-tab-fade p-4 pt-0 border-t border-slate-800/80">
            <WalletsNlSearchCard />
          </div>
        )}
      </div>
    </div>
  )
}

export default WalletsCompatibilityTab
