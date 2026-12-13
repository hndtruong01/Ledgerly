// components/vault/quick-use-non-evm-panel.tsx — Chain-native Quick Use → Vanity panel for BTC, SOL, TRX, SUI, APT, and non-EVM addresses
'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, ExternalLink, Info, Sparkles } from 'lucide-react'
import { BASE58_CHAIN_SPECS, validateBase58Pattern, type Base58PlacementMode, type NonEvmSecretMode } from '@/lib/vanity-base58'
import { buildHex64AddressInfo, buildNonEvmVanityQuickUseUrl, deriveNonEvmQuickUseCandidates, type NonEvmAddressInfo } from '@/lib/vanity-quick-use-non-evm'
import { formatDurationEta } from '@/lib/vanity-rules'

interface QuickUseNonEvmPanelProps {
  info: NonEvmAddressInfo
  onOpenSameTab: (href: string) => void
  onOpenNewTab: (href: string) => void
}

const isPlacementMode = (v: string): v is Base58PlacementMode => v === 'prefix' || v === 'suffix' || v === 'contains'

export const QuickUseNonEvmPanel = ({
  info, onOpenSameTab, onOpenNewTab,
}: QuickUseNonEvmPanelProps): React.ReactElement => {
  const [hex64Target, setHex64Target] = useState<'sui' | 'aptos'>(() => (info.vanityChain === 'aptos' ? 'aptos' : 'sui'))
  const activeInfo = useMemo(
    () => (info.encoding === 'hex' ? buildHex64AddressInfo(info.variableBody, hex64Target, info.ambiguousHex64) : info),
    [info, hex64Target]
  )
  const isBase58 = activeInfo.encoding === 'base58'
  const isHex = activeInfo.encoding === 'hex'
  const [caseSensitive, setCaseSensitive] = useState<boolean>(activeInfo.defaultCaseSensitive)
  const [secretMode, setSecretMode] = useState<NonEvmSecretMode>('raw-key')
  const [customMode, setCustomMode] = useState<Base58PlacementMode>('prefix')
  const [customPattern, setCustomPattern] = useState<string>(() => activeInfo.variableBody.slice(0, isHex ? 4 : 3))

  const effectiveCs = isBase58 ? caseSensitive : false
  const candidates = useMemo(() => deriveNonEvmQuickUseCandidates(activeInfo, effectiveCs), [activeInfo, effectiveCs])
  const customValidation = useMemo(() => {
    if (!activeInfo.vanityChain) return null
    const spec = BASE58_CHAIN_SPECS[activeInfo.vanityChain]
    return validateBase58Pattern({
      rawPattern: customPattern, chain: activeInfo.vanityChain, mode: customMode, caseSensitive: effectiveCs,
      effectiveSpeed: secretMode === 'seed-12' ? spec.defaultSeedSpeed : spec.defaultBaselineSpeed,
    })
  }, [activeInfo.vanityChain, customPattern, customMode, effectiveCs, secretMode])

  if (!activeInfo.vanityChain) {
    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-amber-200"><Info className="w-4 h-4 text-amber-400 shrink-0" /><span>{activeInfo.chainLabel} is not yet supported in Vanity</span></div>
        <p className="text-slate-300 leading-relaxed">{activeInfo.unsupportedReason}</p>
        <p className="text-[11px] font-mono text-slate-400 break-all">{activeInfo.variableBody}</p>
      </div>
    )
  }

  const customHref = customValidation?.valid
    ? buildNonEvmVanityQuickUseUrl({ chain: activeInfo.vanityChain, mode: customMode, pattern: customValidation.effectiveVariablePattern, caseSensitive: effectiveCs, secretMode })
    : null

  return (
    <div className="space-y-3.5">
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-[10px] font-mono font-semibold text-sky-300">{activeInfo.chainBadge}</span>
            <span className="text-xs font-medium text-slate-200">{activeInfo.chainLabel}</span>
            {isHex && (
              <div className="inline-flex rounded border border-slate-700 bg-slate-950 p-0.5 text-[10px] font-mono">
                <button type="button" onClick={() => setHex64Target('sui')} className={`px-1.5 py-0.5 rounded cursor-pointer ${hex64Target === 'sui' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>SUI</button>
                <button type="button" onClick={() => setHex64Target('aptos')} className={`px-1.5 py-0.5 rounded cursor-pointer ${hex64Target === 'aptos' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>APT</button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded border border-slate-700 bg-slate-950 p-0.5 text-[10px] font-mono">
              <button type="button" onClick={() => setSecretMode('raw-key')} className={`px-1.5 py-0.5 rounded cursor-pointer ${secretMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>Raw Key</button>
              <button type="button" onClick={() => setSecretMode('seed-12')} className={`px-1.5 py-0.5 rounded cursor-pointer ${secretMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>12w Seed</button>
            </div>
            {isBase58 ? (
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
                <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-400" />
                <span>Case</span>
              </label>
            ) : (
              <span className="text-[10px] font-mono text-slate-400">{isHex ? 'Lowercase Hex' : 'Bech32'}</span>
            )}
          </div>
        </div>
        <p className="text-[11px] font-mono break-all">
          {activeInfo.fixedPrefix && <span className="text-sky-400 font-semibold">{activeInfo.fixedPrefix}</span>}
          <span className="text-slate-300">{activeInfo.variableBody}</span>
        </p>
        <p className="text-[10px] text-slate-400">{activeInfo.alphabetHint}{activeInfo.ambiguousHex64 ? ' · Pick SUI or APT above if needed' : ''}</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-medium text-slate-300">Suggested {activeInfo.chainBadge} Vanity Patterns</span>
          <span className="font-mono">{candidates.length} ready</span>
        </div>
        <div className="space-y-1.5">
          {candidates.map((cand) => {
            const href = buildNonEvmVanityQuickUseUrl({ chain: cand.chain, mode: cand.mode, pattern: cand.pattern, caseSensitive: cand.caseSensitive, secretMode })
            return (
              <div key={cand.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/50 hover:border-sky-500/40 px-3 py-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-sky-300">{cand.badge}</span>
                    {cand.isSpecialTrait && <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-[10px] font-mono text-emerald-300"><Sparkles className="w-2.5 h-2.5" />Detected Trait</span>}
                    <span className="text-xs font-mono font-semibold text-slate-100">{cand.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-400">{cand.description} · <span className="font-mono text-sky-300">1 in {cand.oddsOneIn.toLocaleString()}</span> · <span className="font-mono text-slate-300">~{formatDurationEta(cand.expectedSeconds)}</span></p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => onOpenSameTab(href)} className="px-2.5 py-1 rounded-md bg-sky-400 hover:bg-sky-300 text-slate-950 text-[11px] font-semibold cursor-pointer">Open in Vanity</button>
                  <button type="button" onClick={() => onOpenNewTab(href)} title="Open in new tab" aria-label={`Open ${cand.title} in new tab`} className="p-1.5 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"><ExternalLink className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3 space-y-2">
        <div className="text-xs font-medium text-slate-200">Custom {activeInfo.chainBadge} Pattern</div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={customMode} onChange={(e) => { if (isPlacementMode(e.target.value)) setCustomMode(e.target.value) }} className="min-h-[44px] sm:min-h-0 px-2 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
            <option value="prefix">Prefix</option><option value="suffix">Suffix</option><option value="contains">Contains</option>
          </select>
          <input type="text" value={customPattern} onChange={(e) => setCustomPattern(e.target.value)} placeholder={isHex ? 'e.g. dead or 8888' : isBase58 ? 'e.g. Ace or 777' : 'e.g. sat or 777'} className="flex-1 min-w-[120px] min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-100 focus:outline-none focus:border-sky-400" />
          <button type="button" disabled={!customHref} onClick={() => { if (customHref) onOpenSameTab(customHref) }} className="px-3 py-1.5 rounded-md bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 text-xs font-semibold cursor-pointer">Open</button>
          <button type="button" disabled={!customHref} onClick={() => { if (customHref) onOpenNewTab(customHref) }} title="Open custom pattern in new tab" className="p-1.5 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 cursor-pointer"><ExternalLink className="w-3.5 h-3.5" /></button>
        </div>
        {customValidation && !customValidation.valid && customPattern.trim().length > 0 && <p className="flex items-center gap-1 text-[11px] font-mono text-rose-400"><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{customValidation.error}</span></p>}
        {customValidation?.valid && <p className="text-[11px] font-mono text-slate-400">Exact odds: <span className="text-sky-300">1 in {customValidation.oddsOneIn.toLocaleString()}</span> · Est. <span className="text-slate-200">~{formatDurationEta(customValidation.expectedSeconds)}</span></p>}
      </div>
    </div>
  )
}
