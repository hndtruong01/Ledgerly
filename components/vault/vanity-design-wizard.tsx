// components/vault/vanity-design-wizard.tsx — Guided 3-step "Design your wallet" flow composing existing vanity modes, live odds/safeguards, and Analytics Specialness Score comparison
'use client'

import React, { useMemo, useState } from 'react'
import { AlertTriangle, Award, Ban, BookOpen, CheckCircle2, Compass, Flame, FlipHorizontal, Hash, Play, Sliders, Sparkles, Square } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { buildLeadingZeroGasContext } from '@/lib/eip8117'
import {
  CONFIRM_EXPECTED_SECONDS, formatDurationEta, MAX_ALLOWED_EXPECTED_SECONDS,
  type VanityPatternInput, type VanitySearchConfigValidation,
} from '@/lib/vanity'
import { VALID_HEX_DICTIONARY_WORDS } from '@/lib/vanity-hex-words'
import { analyzeWordToHex, type HexPlacementMode } from '@/lib/vanity-presets'
import { buildWalletAddressProfile } from '@/lib/wallet-analytics'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export type DesignGoalId = 'leading-zeros' | 'word' | 'number-pattern' | 'symmetric' | 'custom'

export interface VanityDesignWizardProps {
  validation: VanitySearchConfigValidation
  effectiveSpeed: number
  meanSeconds: number
  medianSeconds: number
  confirmedOver24h: boolean
  onChangeConfirmedOver24h: (checked: boolean) => void
  isRunning: boolean
  onApplyPatterns: (next: VanityPatternInput[]) => void
  onStart: () => void
  onStop: () => void
  latestMatch: VanityMatchEntry | null
  matchCount: number
}

const GOAL_CARDS: ReadonlyArray<{
  id: DesignGoalId
  title: string
  subtitle: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'leading-zeros', title: 'Leading zeros', subtitle: 'Repeated-run at start (0x0000… gas saver)', icon: Flame },
  { id: 'word', title: 'A word I like', subtitle: 'Hex dictionary or leet word (prefix/suffix/contains)', icon: BookOpen },
  { id: 'number-pattern', title: 'A number pattern', subtitle: 'Character-count or fixed-position digits', icon: Hash },
  { id: 'symmetric', title: 'Symmetric/palindrome', subtitle: 'Mirror bookends or palindrome substring', icon: FlipHorizontal },
  { id: 'custom', title: 'Custom combination', subtitle: 'Manual multi-pattern builder below', icon: Sliders },
]

const FEATURED_WORDS = ['dead', 'beef', 'cafe', 'babe', 'face', 'fade', 'deed', 'feed', 'acab', 'decade']

export const VanityDesignWizard = ({
  validation, effectiveSpeed, meanSeconds, medianSeconds, confirmedOver24h,
  onChangeConfirmedOver24h, isRunning, onApplyPatterns, onStart, onStop, latestMatch, matchCount,
}: VanityDesignWizardProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const tracked = useWalletStore(selectTrackedAddresses)

  const [goal, setGoal] = useState<DesignGoalId>('leading-zeros')
  const [zeroCount, setZeroCount] = useState<number>(4)
  const [wordText, setWordText] = useState<string>('cafe')
  const [wordMode, setWordMode] = useState<HexPlacementMode>('prefix')
  const [numSubMode, setNumSubMode] = useState<'char-count' | 'fixed-positions'>('char-count')
  const [favDigit, setFavDigit] = useState<string>('7')
  const [digitTargetCount, setDigitTargetCount] = useState<number>(10)
  const [fixedSpec, setFixedSpec] = useState<string>('0=7,1=7,38=7,39=7')
  const [symSubMode, setSymSubMode] = useState<'mirror' | 'palindrome-anywhere'>('mirror')
  const [mirrorLen, setMirrorLen] = useState<number>(3)
  const [palLen, setPalLen] = useState<number>(7)

  const wordAnalysis = useMemo(() => analyzeWordToHex(wordText, false), [wordText])
  const exceeds24h = meanSeconds > CONFIRM_EXPECTED_SECONDS
  const exceeds30d = meanSeconds > MAX_ALLOWED_EXPECTED_SECONDS
  const startBlocked = !validation.valid || exceeds30d || (exceeds24h && !confirmedOver24h)

  const applyGoalPattern = (
    nextGoal: DesignGoalId,
    overrides?: Partial<{
      zeros: number; word: string; wMode: HexPlacementMode
      nMode: 'char-count' | 'fixed-positions'; digit: string; dCount: number; fSpec: string
      sMode: 'mirror' | 'palindrome-anywhere'; mLen: number; pLen: number
    }>
  ): void => {
    const z = overrides?.zeros ?? zeroCount
    const w = overrides?.word ?? wordText
    const wm = overrides?.wMode ?? wordMode
    const nm = overrides?.nMode ?? numSubMode
    const dg = overrides?.digit ?? favDigit
    const dc = overrides?.dCount ?? digitTargetCount
    const fs = overrides?.fSpec ?? fixedSpec
    const sm = overrides?.sMode ?? symSubMode
    const ml = overrides?.mLen ?? mirrorLen
    const pl = overrides?.pLen ?? palLen

    if (nextGoal === 'leading-zeros') {
      onApplyPatterns([{ id: 'design-zeros', mode: 'repeat-start', prefix: '0', suffix: '', length: z, label: `${z} Leading Zeros` }])
    } else if (nextGoal === 'word') {
      const analyzed = analyzeWordToHex(w, false)
      const hex = analyzed.candidates[0]?.hex ?? ( VALID_HEX_DICTIONARY_WORDS.includes(w.toLowerCase()) ? w.toLowerCase() : 'cafe')
      onApplyPatterns([{
        id: 'design-word', mode: wm,
        prefix: wm === 'suffix' ? '' : hex,
        suffix: wm === 'suffix' ? hex : '',
        label: `Word ${hex.toUpperCase()}`,
      }])
    } else if (nextGoal === 'number-pattern') {
      if (nm === 'char-count') {
        onApplyPatterns([{
          id: 'design-num', mode: 'char-count', prefix: `${dg}:${dc}`, suffix: '',
          charCounts: [{ char: dg, count: dc }], charCountComparator: 'at-least',
          label: `≥${dc}× '${dg}'`,
        }])
      } else {
        onApplyPatterns([{ id: 'design-fixed', mode: 'fixed-positions', prefix: fs, suffix: '', label: `Fixed ${fs}` }])
      }
    } else if (nextGoal === 'symmetric') {
      if (sm === 'mirror') {
        onApplyPatterns([{ id: 'design-mirror', mode: 'mirror', prefix: '', suffix: '', length: ml, label: `Mirror ${ml}+${ml}` }])
      } else {
        onApplyPatterns([{ id: 'design-pal', mode: 'palindrome-anywhere', prefix: String(pl), suffix: '', length: pl, palindromeLengthMode: 'min', label: `Palindrome ${pl}+` }])
      }
    }
  }

  const savedStats = useMemo(() => {
    const profiles = [
      ...wallets.map((w) => buildWalletAddressProfile({ id: w.id, label: w.label, address: w.address, chain: w.chain, chainFamily: w.chainFamily, source: 'vault' })),
      ...tracked.map((t) => buildWalletAddressProfile({ id: t.id, label: t.label, address: t.address, chain: t.chain, chainFamily: t.chainFamily ?? 'evm', source: 'watchlist' })),
    ]
    if (profiles.length === 0) return { count: 0, avgScore: 0, maxScore: 0, scores: [] as number[] }
    const scores = profiles.map((p) => p.specialnessScore).sort((a, b) => b - a)
    const sum = scores.reduce((acc, s) => acc + s, 0)
    return { count: profiles.length, avgScore: Math.round(sum / profiles.length), maxScore: scores[0] ?? 0, scores }
  }, [wallets, tracked])

  const latestMatchProfile = useMemo(() => {
    if (!latestMatch) return null
    return buildWalletAddressProfile({
      id: latestMatch.id,
      label: latestMatch.matchedLabel ?? `Vanity ${latestMatch.matchedPattern}`,
      address: latestMatch.address,
      chain: 'ethereum',
      chainFamily: 'evm',
      source: 'vault',
    })
  }, [latestMatch])

  const rankInSaved = useMemo(() => {
    if (!latestMatchProfile) return 1
    return 1 + savedStats.scores.filter((s) => s > latestMatchProfile.specialnessScore).length
  }, [latestMatchProfile, savedStats.scores])

  return (
    <section className="rounded-lg border border-sky-500/30 bg-slate-900/75 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2">
            <Compass className="w-4 h-4 text-sky-400" />
            <span>Design Your Wallet — Guided 3-Step Flow</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Step 1: Pick a goal preset · Step 2: Check live odds &amp; benchmark ETA with safeguards · Step 3: Compare your match&apos;s Specialness Score against saved wallets.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded text-[11px] font-mono bg-slate-950 border border-slate-800 text-sky-300">
          Benchmark: {Math.round(effectiveSpeed).toLocaleString()} addr/s
        </span>
      </div>

      {/* Step 1 */}
      <div className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">Step 1 · Pick a Goal Preset</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {GOAL_CARDS.map((card) => {
            const Icon = card.icon
            const active = goal === card.id
            return (
              <button
                key={card.id} type="button"
                onClick={() => { setGoal(card.id); applyGoalPattern(card.id) }}
                className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  active ? 'border-sky-400 bg-sky-950/50 text-slate-100' : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-sky-400' : 'text-slate-400'}`} />
                  <span>{card.title}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">{card.subtitle}</p>
              </button>
            )
          })}
        </div>

        {goal === 'leading-zeros' && (
          <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-slate-300 font-medium">Leading zero nibbles (after 0x):</span>
                {[2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n} type="button"
                    onClick={() => { setZeroCount(n); applyGoalPattern('leading-zeros', { zeros: n }) }}
                    className={`px-2.5 py-1 rounded font-mono text-xs border cursor-pointer ${
                      zeroCount === n ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    {n} zeros (0x{'0'.repeat(n)}…)
                  </button>
                ))}
              </div>
              <span className="font-mono text-cyan-300">Rarity: 1 in {(16 ** zeroCount).toLocaleString()}</span>
            </div>
            <p className="text-[11px] text-slate-400">{buildLeadingZeroGasContext(zeroCount)}</p>
          </div>
        )}

        {goal === 'word' && (
          <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-300 font-medium">Word or Leet:</span>
              <input
                type="text" value={wordText}
                onChange={(e) => { setWordText(e.target.value); applyGoalPattern('word', { word: e.target.value }) }}
                placeholder="e.g. cafe, dead, coffee"
                className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-100 w-40"
              />
              <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
                {(['prefix', 'suffix', 'contains'] as const).map((m) => (
                  <button
                    key={m} type="button"
                    onClick={() => { setWordMode(m); applyGoalPattern('word', { wMode: m }) }}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase cursor-pointer ${
                      wordMode === m ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {wordAnalysis.candidates[0] && (
                <span className="font-mono text-emerald-300">→ 0x{wordAnalysis.candidates[0].hex} ({wordAnalysis.candidates[0].note})</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Dictionary picks ({VALID_HEX_DICTIONARY_WORDS.length} words):</span>
              {FEATURED_WORDS.map((w) => (
                <button
                  key={w} type="button"
                  onClick={() => { setWordText(w); applyGoalPattern('word', { word: w }) }}
                  className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 hover:border-sky-500/50 font-mono text-[11px] text-amber-300 cursor-pointer"
                >
                  {w.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        )}

        {goal === 'number-pattern' && (
          <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
              <button type="button" onClick={() => { setNumSubMode('char-count'); applyGoalPattern('number-pattern', { nMode: 'char-count' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${numSubMode === 'char-count' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Character Count</button>
              <button type="button" onClick={() => { setNumSubMode('fixed-positions'); applyGoalPattern('number-pattern', { nMode: 'fixed-positions' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${numSubMode === 'fixed-positions' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Fixed Positions</button>
            </div>
            {numSubMode === 'char-count' ? (
              <div className="flex flex-wrap items-center gap-2">
                <span>Digit:</span>
                {['0', '7', '8', '9'].map((d) => (
                  <button key={d} type="button" onClick={() => { setFavDigit(d); applyGoalPattern('number-pattern', { digit: d }) }} className={`px-2 py-0.5 rounded font-mono border cursor-pointer ${favDigit === d ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{d}</button>
                ))}
                <span>Min count (out of 40):</span>
                {[8, 10, 12, 14].map((c) => (
                  <button key={c} type="button" onClick={() => { setDigitTargetCount(c); applyGoalPattern('number-pattern', { dCount: c }) }} className={`px-2 py-0.5 rounded font-mono border cursor-pointer ${digitTargetCount === c ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>≥{c}</button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span>Position map (pos=hex):</span>
                <input type="text" value={fixedSpec} onChange={(e) => { setFixedSpec(e.target.value); applyGoalPattern('number-pattern', { fSpec: e.target.value }) }} className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-100 w-56" />
              </div>
            )}
          </div>
        )}

        {goal === 'symmetric' && (
          <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
              <button type="button" onClick={() => { setSymSubMode('mirror'); applyGoalPattern('symmetric', { sMode: 'mirror' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${symSubMode === 'mirror' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Mirror Bookends (0xAB…BA)</button>
              <button type="button" onClick={() => { setSymSubMode('palindrome-anywhere'); applyGoalPattern('symmetric', { sMode: 'palindrome-anywhere' }) }} className={`px-2.5 py-1 rounded font-mono text-[11px] cursor-pointer ${symSubMode === 'palindrome-anywhere' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'}`}>Palindrome Substring</button>
            </div>
            {symSubMode === 'mirror' ? (
              <div className="flex items-center gap-2">
                <span>Bookend length:</span>
                {[2, 3, 4, 5].map((l) => (
                  <button key={l} type="button" onClick={() => { setMirrorLen(l); applyGoalPattern('symmetric', { mLen: l }) }} className={`px-2.5 py-0.5 rounded font-mono border cursor-pointer ${mirrorLen === l ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{l} chars</button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span>Palindrome odd length:</span>
                {[5, 7, 9, 11].map((l) => (
                  <button key={l} type="button" onClick={() => { setPalLen(l); applyGoalPattern('symmetric', { pLen: l }) }} className={`px-2.5 py-0.5 rounded font-mono border cursor-pointer ${palLen === l ? 'bg-sky-400 text-slate-950 border-sky-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{l} chars</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step 2 */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">Step 2 · Live Computed Odds &amp; Benchmark Time Estimate</div>
            <div className="text-xs font-mono text-slate-200">
              Active Rule: <strong className="text-sky-300">{validation.compiledPatterns.map((c) => c.label).join(' | ') || 'Configure pattern'}</strong>
              {' · '}Odds: <strong className="text-amber-300">1 in {Math.round(validation.combinedExpectedAttempts).toLocaleString()}</strong>
              {' · '}Mean ETA: <strong className="text-emerald-300">{formatDurationEta(meanSeconds)}</strong>
              {' · '}50% Median: <strong className="text-slate-300">{formatDurationEta(medianSeconds)}</strong>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isRunning ? (
              <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer">
                <Square className="w-3.5 h-3.5" /><span>Stop Search</span>
              </button>
            ) : (
              <button type="button" disabled={startBlocked} onClick={onStart} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
                <Play className="w-3.5 h-3.5" /><span>Start Guided Search</span>
              </button>
            )}
          </div>
        </div>

        {exceeds30d && (
          <div role="alert" className="flex items-center gap-2 p-2.5 rounded border border-rose-500/60 bg-rose-950/40 text-xs text-rose-200">
            <Ban className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Safeguard Blocked (&gt;30 days expected): Mean time ({formatDurationEta(meanSeconds)}) exceeds the 30-day browser cap. Pick a shorter pattern or Contains mode.</span>
          </div>
        )}
        {!exceeds30d && exceeds24h && (
          <label className="flex items-center gap-2 p-2.5 rounded border border-amber-500/50 bg-amber-950/30 text-xs text-amber-200 cursor-pointer">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <input type="checkbox" checked={confirmedOver24h} onChange={(e) => onChangeConfirmedOver24h(e.target.checked)} className="rounded border-amber-500 bg-slate-950 text-amber-400" />
            <span>Safeguard Confirm (&gt;24h expected): I understand this pattern has a mean ETA of {formatDurationEta(meanSeconds)} and wish to proceed.</span>
          </label>
        )}
      </div>

      {/* Step 3 */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-emerald-400" />
            <span>Step 3 · Match Specialness Score &amp; Cohort Comparison</span>
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            Saved cohort: {savedStats.count} wallets (Avg score: {savedStats.avgScore}/100 · Best: {savedStats.maxScore}/100)
          </span>
        </div>

        {latestMatch && latestMatchProfile ? (
          <div className="p-3 rounded border border-emerald-500/40 bg-emerald-950/20 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <Eip8117Address address={latestMatch.address} className="text-emerald-200 font-bold" />
                <span className="text-slate-400">({matchCount} found)</span>
              </div>
              <div className="flex items-center gap-2 font-mono">
                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 font-bold">
                  Specialness Score: {latestMatchProfile.specialnessScore}/100
                </span>
                <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-200">
                  Ranks #{rankInSaved} vs {savedStats.count} saved wallets
                </span>
              </div>
            </div>
            <div className="text-[11px] font-mono text-slate-300">{latestMatchProfile.traitProbabilityReadout}</div>
            {latestMatchProfile.traits.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {latestMatchProfile.traits.map((t) => (
                  <span key={t.id} title={t.description} className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-900 border border-slate-700 text-sky-200">
                    <Sparkles className="w-2.5 h-2.5 inline mr-1 text-amber-400" />
                    {t.label} (~1 in {t.probabilityOneIn.toLocaleString()})
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-400 font-mono">
            Run the generator above — as soon as a match is found, its Analytics Specialness Score (0–100), detected traits (including EIP-8117 leading zeros and checksum uniformity), and ranking against your {savedStats.count} saved wallets appear here immediately.
          </p>
        )}
      </div>
    </section>
  )
}
