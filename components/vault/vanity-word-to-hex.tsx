// components/vault/vanity-word-to-hex.tsx — Word-to-hex leet converter (2–8 letters) with odds per mode, ETA, >6 warning, >8 block, and Add button
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Ban, Play, Plus, Wand2 } from 'lucide-react'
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
  const [selectedModes, setSelectedModes] = useState<Record<string, HexPlacementMode>>({})

  const analysis = useMemo(() => analyzeWordToHex(word), [word])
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
              Type a word or name (2–8 letters). Leet table: o→0, i/l→1, s→5, t→7, g→9, z→2; a–f stay.
            </p>
          </div>
        </div>
        <input
          type="text"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          placeholder="Type word (e.g. coffee, tesla, gold, sol)"
          className="w-64 px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
        />
      </div>

      {/* Unmapped letters rejection */}
      {analysis.unmappedLetters.length > 0 && (
        <div className="flex items-center gap-2 p-2.5 text-xs text-rose-300 bg-rose-950/30 border border-rose-700/50 rounded">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            Rejected — letter(s) with no hex mapping:{' '}
            <strong className="font-mono text-rose-200">
              {analysis.unmappedLetters.map((l) => `"${l}"`).join(', ')}
            </strong>
            . Allowed letters: a–f, g, i, l, o, s, t, z.
          </span>
        </div>
      )}

      {/* Block above 8 characters */}
      {analysis.blockedAbove8 && (
        <div className="flex items-center gap-2 p-2.5 text-xs font-semibold text-rose-200 bg-rose-950/50 border border-rose-500/60 rounded">
          <Ban className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Blocked: word length ({analysis.clean.length}) exceeds 8 characters. Shorten to 2–8 letters.</span>
        </div>
      )}

      {/* Warn above 6 characters */}
      {analysis.warnAbove6 && !analysis.blockedAbove8 && (
        <div className="flex items-center gap-2 p-2.5 text-xs text-amber-200 bg-amber-950/30 border border-amber-600/50 rounded">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Warning: {analysis.clean.length} characters requires high browser compute time. Consider Contains mode or a shorter word.
          </span>
        </div>
      )}

      {/* Candidate Variants */}
      {analysis.valid && analysis.candidates.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {analysis.candidates.map((cand) => {
            const activeMode = getCandidateMode(cand.hex)
            const activeOdds =
              activeMode === 'prefix' ? cand.prefixOdds : activeMode === 'suffix' ? cand.suffixOdds : cand.containsOdds
            const etaSec = activeOdds / Math.max(1, effectiveSpeed)
            const candOver6 = cand.hex.length > 6

            return (
              <div
                key={cand.hex}
                className="flex flex-col justify-between gap-2 p-2.5 rounded border border-slate-800 bg-slate-900/80 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-sm font-bold text-emerald-300">0x{cand.hex}</span>
                    <span className="ml-2 text-[11px] text-slate-400">({cand.note} · {cand.hex.length} chars)</span>
                  </div>
                  {candOver6 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono text-amber-300 bg-amber-950/50 border border-amber-700/50 rounded">
                      &gt;6 chars
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-slate-300 bg-slate-950/70 p-1.5 rounded border border-slate-800/80">
                  <div>
                    <span className="text-slate-500 block">Prefix</span>
                    <span>1:{cand.prefixOdds.toLocaleString()}</span>
                    <span className="block text-sky-300">{formatDurationEta(cand.prefixOdds / Math.max(1, effectiveSpeed))}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Suffix</span>
                    <span>1:{cand.suffixOdds.toLocaleString()}</span>
                    <span className="block text-sky-300">{formatDurationEta(cand.suffixOdds / Math.max(1, effectiveSpeed))}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Contains</span>
                    <span>1:{cand.containsOdds.toLocaleString()}</span>
                    <span className="block text-emerald-300">{formatDurationEta(cand.containsOdds / Math.max(1, effectiveSpeed))}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1">
                    {(['prefix', 'suffix', 'contains'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedModes((p) => ({ ...p, [cand.hex]: m }))}
                        className={`px-2 py-0.5 text-[10px] font-mono uppercase rounded border cursor-pointer ${
                          activeMode === m
                            ? 'bg-sky-400 text-slate-950 border-sky-400 font-semibold'
                            : 'bg-slate-950 text-slate-400 border-slate-800'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={disabled || atPatternCap}
                      onClick={() => onAddHexCandidate(cand.hex, activeMode)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-300 bg-slate-950 border border-emerald-600/50 hover:bg-emerald-950/50 disabled:opacity-40 rounded cursor-pointer"
                      title={`Append ${cand.hex} (${activeMode}) to pattern list`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to patterns</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartWithCandidate(cand.hex, activeMode, analysis.clean)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded cursor-pointer"
                      title={`Replace patterns with ${cand.hex} (${activeMode}, est. ${formatDurationEta(etaSec)}) and start immediately`}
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
