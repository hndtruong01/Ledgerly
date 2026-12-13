// components/vault/vanity-word-to-hex.tsx — Word-to-hex helper (2–8 chars) with immediate 0-9a-f validation, leet toggle, odds + 2^160 count per mode, and ETA
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Ban, Play, Plus, Wand2 } from 'lucide-react'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import { formatDurationEta, MAX_VANITY_PATTERNS } from '@/lib/vanity'
import { analyzeWordToHex, type HexPlacementMode } from '@/lib/vanity-presets'

interface VanityWordToHexProps {
  effectiveSpeed: number
  patternCount: number
  disabled: boolean
  onAddHexCandidate: (hex: string, mode: HexPlacementMode) => void
  onStartWithCandidate: (hex: string, mode: HexPlacementMode, wordLabel: string) => void
}

export const VanityWordToHex = ({
  effectiveSpeed,
  patternCount,
  disabled,
  onAddHexCandidate,
  onStartWithCandidate,
}: VanityWordToHexProps): React.ReactElement => {
  const [word, setWord] = useState<string>('')
  const [allowLeetMapping, setAllowLeetMapping] = useState<boolean>(false)
  const [selectedModes, setSelectedModes] = useState<Record<string, HexPlacementMode>>({})

  const analysis = useMemo(() => analyzeWordToHex(word, !allowLeetMapping), [word, allowLeetMapping])
  const atPatternCap = patternCount >= MAX_VANITY_PATTERNS
  const getCandidateMode = (hex: string): HexPlacementMode => selectedModes[hex] ?? 'prefix'

  return (
    <div className="p-4 rounded-lg border border-slate-800 bg-slate-950/60 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wand2 className="w-4 h-4 text-sky-400 shrink-0" />
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">Word to Hex Helper</h3>
            <p className="text-[11px] text-slate-400">
              {allowLeetMapping
                ? 'Leet mode enabled: a–f stay, o→0, i/l→1, z→2, s→5, t→7, g→9. Any other character is rejected immediately.'
                : 'Strict Hex mode (0–9, a–f only). Enable Leet toggle to map o→0, i/l→1, z→2, s→5, t→7, g→9.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allowLeetMapping}
              onChange={(e) => setAllowLeetMapping(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer"
            />
            <span>Allow Leet (g,i,l,o,s,t,z)</span>
          </label>
          <input
            type="text"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            aria-invalid={analysis.unmappedLetters.length > 0}
            placeholder={allowLeetMapping ? 'Type word (e.g. coffee, tesla)' : 'Type hex word (0-9, a-f only, e.g. cafe, dead)'}
            className={`w-full sm:w-64 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border rounded text-slate-100 ${
              analysis.unmappedLetters.length > 0 ? 'border-rose-500 focus:border-rose-400' : 'border-slate-800'
            }`}
          />
        </div>
      </div>

      {analysis.unmappedLetters.length > 0 && (
        <div role="alert" className="flex items-center gap-2 p-2.5 text-xs text-rose-300 bg-rose-950/30 border border-rose-700/50 rounded">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            Invalid character(s) rejected immediately:{' '}
            <strong className="font-mono text-rose-200">
              {analysis.unmappedLetters.map((l) => `"${l}"`).join(', ')}
            </strong>
            . {allowLeetMapping ? 'Allowed characters: 0–9, a–f, g, i, l, o, s, t, z.' : 'Only hexadecimal characters 0–9 and a–f (case-insensitive) are allowed.'}{' '}
            Odds calculation halted until fixed.
          </span>
        </div>
      )}

      {analysis.blockedAbove8 && (
        <div role="alert" className="flex items-center gap-2 p-2.5 text-xs font-semibold text-rose-200 bg-rose-950/50 border border-rose-500/60 rounded">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Blocked: input length ({analysis.clean.length}) exceeds 8 characters. Shorten to 2–8 characters.</span>
        </div>
      )}

      {analysis.warnAbove6 && !analysis.blockedAbove8 && analysis.unmappedLetters.length === 0 && (
        <div className="flex items-center gap-2 p-2.5 text-xs text-amber-200 bg-amber-950/30 border border-amber-600/50 rounded">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Warning: {analysis.clean.length} characters requires high browser compute time. Consider Contains mode or a shorter word.</span>
        </div>
      )}

      {analysis.valid && analysis.candidates.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {analysis.candidates.map((cand) => {
            const activeMode = getCandidateMode(cand.hex)
            const activeOdds = activeMode === 'prefix' ? cand.prefixOdds : activeMode === 'suffix' ? cand.suffixOdds : cand.containsOdds
            const etaSec = activeOdds / Math.max(1, effectiveSpeed)
            return (
              <div key={cand.hex} className="flex flex-col justify-between gap-2 p-2.5 rounded border border-slate-800 bg-slate-900/80 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-sm font-bold text-emerald-300">0x{cand.hex}</span>
                    <span className="ml-2 text-[11px] text-slate-400">({cand.note} · {cand.hex.length} chars)</span>
                  </div>
                  {cand.hex.length > 6 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono text-amber-300 bg-amber-950/50 border border-amber-700/50 rounded">&gt;6 chars</span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px] font-mono text-slate-300 bg-slate-950/70 p-2 rounded border border-slate-800/80">
                  <div className="min-w-0 break-words">
                    <span className="text-slate-500 block">Prefix</span>
                    <VanityOddsReadout oddsOneIn={cand.prefixOdds} compact />
                    <span className="block text-sky-300">{formatDurationEta(cand.prefixOdds / Math.max(1, effectiveSpeed))}</span>
                  </div>
                  <div className="min-w-0 break-words">
                    <span className="text-slate-500 block">Suffix</span>
                    <VanityOddsReadout oddsOneIn={cand.suffixOdds} compact />
                    <span className="block text-sky-300">{formatDurationEta(cand.suffixOdds / Math.max(1, effectiveSpeed))}</span>
                  </div>
                  <div className="min-w-0 break-words">
                    <span className="text-slate-500 block">Contains</span>
                    <VanityOddsReadout oddsOneIn={cand.containsOdds} compact />
                    <span className="block text-emerald-300">{formatDurationEta(cand.containsOdds / Math.max(1, effectiveSpeed))}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex flex-wrap max-w-full items-center gap-1">
                    {(['prefix', 'suffix', 'contains'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedModes((p) => ({ ...p, [cand.hex]: m }))}
                        className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 text-[10px] font-mono uppercase rounded border cursor-pointer ${
                          activeMode === m ? 'bg-sky-400 text-slate-950 border-sky-400 font-semibold' : 'bg-slate-950 text-slate-400 border-slate-800'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex flex-wrap max-w-full items-center gap-1.5">
                    <button
                      type="button"
                      disabled={disabled || atPatternCap}
                      onClick={() => onAddHexCandidate(cand.hex, activeMode)}
                      className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-slate-950 border border-emerald-600/50 hover:bg-emerald-950/50 disabled:opacity-40 rounded cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to patterns</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartWithCandidate(cand.hex, activeMode, analysis.clean)}
                      title={`Start with ${cand.hex} (${activeMode}, est. ${formatDurationEta(etaSec)})`}
                      className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>Start with New Pattern</span>
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
