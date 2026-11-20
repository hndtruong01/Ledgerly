// components/vault/vanity-base58-panel.tsx — Parallel Base58 vanity address generator for Bitcoin (P2PKH/P2SH), Solana, and Tron with shared feasibility bar and zero search-loop re-renders
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, BookOpen, Check, Gauge, Loader2, Play, RefreshCw, ShieldCheck, Square, Wallet } from 'lucide-react'
import {
  BASE58_ALPHABET, BASE58_CHAIN_SPECS, BASE58_DICTIONARY_WORDS, BECH32_ALPHABET, BECH32_DICTIONARY_WORDS, deriveBase58CandidateFromBytes, matchBase58Address,
  validateBase58Pattern, verifyBase58MatchByRederivation, type Base58PlacementMode, type Base58VanityChain, type Base58VerifiedMatch,
} from '@/lib/vanity-base58'
import type { BitcoinAddressType } from '@/lib/btc'
import { getStorageBackend } from '@/lib/storage-backend'
import { feasibilityForPattern } from '@/lib/vanity-positions'
import { formatDurationEta } from '@/lib/vanity-rules'
import { VanityBase58DictionaryBrowser } from '@/components/vault/vanity-base58-dictionary-browser'
import { VanityFeasibilityBar } from '@/components/vault/vanity-feasibility-bar'
import { classifyWalletBalance, fetchAddressBalanceQueued, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { useBase58WorkingState } from '@/hooks/use-base58-working-state'
import { DEFAULT_BASE58_WORKING_STATE } from '@/lib/vanity-reset'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'

const isBase58Chain = (v: string): v is Base58VanityChain => v === 'bitcoin-p2wpkh' || v === 'bitcoin-p2tr' || v === 'bitcoin-p2pkh' || v === 'bitcoin-p2sh' || v === 'solana' || v === 'tron'
const isBase58Mode = (v: string): v is Base58PlacementMode => v === 'prefix' || v === 'suffix' || v === 'contains'
const btcAddressTypeForChain = (c: Base58VanityChain): BitcoinAddressType | undefined => c === 'bitcoin-p2wpkh' ? 'p2wpkh' : c === 'bitcoin-p2tr' ? 'p2tr' : c === 'bitcoin-p2pkh' ? 'p2pkh' : c === 'bitcoin-p2sh' ? 'p2sh-p2wpkh' : undefined

export interface VanityBase58PanelProps { resetNonce?: number; onRunningChange?: (running: boolean) => void }

export const VanityBase58Panel = ({ resetNonce = 0, onRunningChange }: VanityBase58PanelProps = {}): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)
  const [chain, setChain] = useState<Base58VanityChain>(DEFAULT_BASE58_WORKING_STATE.chain), [mode, setMode] = useState<Base58PlacementMode>(DEFAULT_BASE58_WORKING_STATE.mode)
  const [pattern, setPattern] = useState<string>(DEFAULT_BASE58_WORKING_STATE.pattern), [caseSensitive, setCaseSensitive] = useState<boolean>(DEFAULT_BASE58_WORKING_STATE.caseSensitive)
  const [confirmedOver24h, setConfirmedOver24h] = useState<boolean>(false)
  const [measuredSpeed, setMeasuredSpeed] = useState<number>(BASE58_CHAIN_SPECS.solana.defaultBaselineSpeed)
  const [isBenchmarking, setIsBenchmarking] = useState<boolean>(false)
  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [attempts, setAttempts] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0)
  const [matches, setMatches] = useState<Base58VerifiedMatch[]>([]), [savedIds, setSavedIds] = useState<Record<string, boolean>>({}), [failedIds, setFailedIds] = useState<Record<string, boolean>>({})
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({})
  const [showWords, setShowWords] = useState<boolean>(false)
  const runningRef = useRef<boolean>(false), timerRef = useRef<number | null>(null), attemptsRef = useRef<number>(0), startTimeRef = useRef<number>(0)
  const spec = BASE58_CHAIN_SPECS[chain]
  const effectiveSpeed = measuredSpeed > 0 ? measuredSpeed : spec.defaultBaselineSpeed
  const validation = useMemo(() => validateBase58Pattern({ rawPattern: pattern, chain, mode, caseSensitive, effectiveSpeed }), [pattern, chain, mode, caseSensitive, effectiveSpeed])
  const b58Feasibility = useMemo(
    () => (validation.valid ? feasibilityForPattern({ probability: validation.probability, positionCount: validation.effectiveVariablePattern.length, speed: effectiveSpeed, confirmed: confirmedOver24h }) : null),
    [validation.valid, validation.probability, validation.effectiveVariablePattern.length, effectiveSpeed, confirmedOver24h]
  )
  useEffect(() => { onRunningChange?.(isRunning) }, [isRunning, onRunningChange])
  const stopLoop = useCallback((): void => {
    if (runningRef.current) { setAttempts(attemptsRef.current); setElapsedMs(Math.max(0, Math.round(performance.now() - startTimeRef.current))) }
    runningRef.current = false; setIsRunning(false)
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null }
  }, [])
  useBase58WorkingState({
    chain, mode, pattern, caseSensitive, resetNonce, isRunning, stopLoop,
    onHydrateOrReset: (next, isReset) => {
      setChain(next.chain); setMode(next.mode); setPattern(next.pattern); setCaseSensitive(next.caseSensitive)
      if (isReset) { setConfirmedOver24h(false); setShowWords(false); setAttempts(0); setElapsedMs(0) }
    },
  })
  const runChainBenchmark = useCallback((targetChain: Base58VanityChain): void => {
    setIsBenchmarking(true)
    window.setTimeout(() => {
      const start = performance.now(), buf = new Uint8Array(32)
      let count = 0
      while (performance.now() - start < 180) {
        crypto.getRandomValues(buf); deriveBase58CandidateFromBytes(buf, targetChain); count += 1
      }
      const elapsed = Math.max(1, performance.now() - start)
      setMeasuredSpeed(Math.max(50, Math.round((count / elapsed) * 1000))); setIsBenchmarking(false)
    }, 20)
  }, [])
  useEffect(() => { runChainBenchmark(chain) }, [chain, runChainBenchmark])
  const startDisabled = !validation.valid || Boolean(b58Feasibility?.blocked) || ((validation.exceeds30d || validation.exceeds24h) && !confirmedOver24h)
  const handleStart = (): void => {
    if (startDisabled) return
    stopLoop(); runningRef.current = true; attemptsRef.current = 0; startTimeRef.current = performance.now()
    setIsRunning(true); setAttempts(0); setElapsedMs(0)
    const runId = `b58-run-${Date.now()}`
    const step = (): void => {
      if (!runningRef.current) return
      const sliceStart = performance.now(), buf = new Uint8Array(32)
      while (performance.now() - sliceStart < 24 && runningRef.current) {
        crypto.getRandomValues(buf)
        const cand = deriveBase58CandidateFromBytes(buf, chain)
        attemptsRef.current += 1
        const hit = matchBase58Address({ address: cand.address, chain, mode, effectivePattern: validation.effectiveVariablePattern, caseSensitive })
        if (hit) {
          const verified = verifyBase58MatchByRederivation({ secretHex: cand.secretHex, reportedAddress: cand.address, chain, mode, effectivePattern: validation.effectiveVariablePattern, caseSensitive })
          const elapsed = Math.round(performance.now() - startTimeRef.current)
          const matchItem: Base58VerifiedMatch = { id: `${runId}-${attemptsRef.current}`, chain, address: verified.address, secretHex: cand.secretHex, secretFormatted: verified.secretFormatted, matchedPattern: validation.cleanPattern, highlightRange: verified.highlightRange, attempts: attemptsRef.current, elapsedMs: elapsed }
          runningRef.current = false; setIsRunning(false)
          setMatches((prev) => [matchItem, ...prev].slice(0, 50)); setAttempts(attemptsRef.current); setElapsedMs(elapsed); return
        }
      }
      if (runningRef.current) timerRef.current = window.setTimeout(step, 4)
    }
    timerRef.current = window.setTimeout(step, 4)
  }
  const handleSaveMatch = async (m: Base58VerifiedMatch): Promise<void> => {
    const mSpec = BASE58_CHAIN_SPECS[m.chain], btcType = btcAddressTypeForChain(m.chain)
    const label = `Vanity-${m.matchedPattern}`, derivationPath = `vanity/${mSpec.encoding}/${m.chain}`
    try {
      const prog = await getStorageBackend('vanity').save([
        { id: m.id, label, chain: mSpec.walletChain, family: mSpec.family, ...(btcType ? { addressType: btcType } : {}), address: m.address, batchId: m.id, runId: m.id, tracked: false, type: 'key', secretType: mSpec.family === 'bitcoin' ? 'wif' : 'key', secret: m.secretFormatted, derivationPath },
      ], undefined, { source: 'vanity', actionType: 'manual-save' })
      if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
      setFailedIds((prev) => ({ ...prev, [m.id]: false })); setSavedIds((prev) => ({ ...prev, [m.id]: true }))
    } catch { setFailedIds((prev) => ({ ...prev, [m.id]: true })) }
  }
  const handleCheckMatchBalance = async (m: Base58VerifiedMatch): Promise<void> => {
    const mSpec = BASE58_CHAIN_SPECS[m.chain]
    setBalances((p) => ({
      ...p,
      [m.id]: { eth: p[m.id]?.eth ?? null, usdt: p[m.id]?.usdt ?? null, usdc: p[m.id]?.usdc ?? null, status: p[m.id]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking balance…', updatedAt: p[m.id]?.updatedAt ?? null, isStale: Boolean(p[m.id]?.eth), endpointUsed: null, blockNumber: null },
    }))
    const res = await fetchAddressBalanceQueued({ address: m.address, chain: mSpec.walletChain, customChains, tokens, rpcUrls, prevBalance: balances[m.id], bypassCache: true })
    setBalances((p) => ({ ...p, [m.id]: res }))
  }
  const isBech32 = spec.encoding === 'bech32', encLabel = isBech32 ? 'Bech32' : 'Base58'
  return (
    <section className="p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Non-EVM Vanity Generator (Bitcoin / Solana / Tron)</h3>
          <p className="text-[11px] text-slate-400">Alphabet: <code className="text-sky-300 font-mono">{isBech32 ? BECH32_ALPHABET : BASE58_ALPHABET}</code> {isBech32 ? '(Bech32 lowercase · excludes 1, b, i, o)' : '(Base58 · excludes 0, O, I, l)'}</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300"><Gauge className="w-3.5 h-3.5 inline mr-1 text-sky-400" />{isBenchmarking ? 'Benchmarking…' : `${effectiveSpeed.toLocaleString()} keys/s`}</span>
          <button type="button" onClick={() => runChainBenchmark(chain)} className="px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-300 hover:text-slate-100 cursor-pointer">Re-benchmark</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Address Family</label>
          <select value={chain} onChange={(e) => { if (isBase58Chain(e.target.value)) { setChain(e.target.value); if (BASE58_CHAIN_SPECS[e.target.value].encoding === 'bech32') setCaseSensitive(false); setConfirmedOver24h(false) } }} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
            {Object.values(BASE58_CHAIN_SPECS).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Placement Mode</label>
          <select value={mode} onChange={(e) => { if (isBase58Mode(e.target.value)) { setMode(e.target.value); setConfirmedOver24h(false) } }} className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded text-slate-100">
            <option value="prefix">Prefix {spec.fixedLeadingChar ? `(after '${spec.fixedLeadingChar}')` : '(start)'}</option>
            <option value="suffix">Suffix (end of address)</option>
            <option value="contains">Contains (anywhere in {spec.variablePositions} positions)</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block text-[11px] text-slate-400 mb-1">{encLabel} Target Pattern {spec.fixedLeadingChar && mode === 'prefix' ? `(after ${spec.fixedLeadingChar})` : ''}</label>
          <div className="flex items-center gap-2">
            <input type="text" value={pattern} onChange={(e) => { setPattern(e.target.value); setConfirmedOver24h(false) }} placeholder={isBech32 ? 'e.g. sat or 777' : 'e.g. Ace or 777'} className={`flex-1 px-3 py-1.5 text-xs font-mono bg-slate-950 border rounded text-slate-100 focus:outline-none ${!validation.valid && pattern.trim().length > 0 ? 'border-rose-500' : 'border-slate-800 focus:border-sky-400'}`} />
            {isBech32 ? <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">Lowercase</span> : <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer"><input type="checkbox" checked={caseSensitive} onChange={(e) => { setCaseSensitive(e.target.checked); setConfirmedOver24h(false) }} className="rounded border-slate-700 bg-slate-900 text-sky-400" /><span>Case-sensitive</span></label>}
          </div>
          {!validation.valid && <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-400 font-mono"><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{validation.error}</span></p>}
        </div>
      </div>

      {b58Feasibility && <VanityFeasibilityBar feasibility={b58Feasibility} speed={effectiveSpeed} confirmed={confirmedOver24h} onChangeConfirmed={setConfirmedOver24h} disabled={isRunning} />}
      {validation.valid && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded border border-slate-800 bg-slate-950/80 text-xs font-mono">
          <div><span className="text-slate-400 block text-[10px]">Exact {encLabel} Odds</span><span className="text-sky-300 font-semibold">1 in {validation.oddsOneIn.toLocaleString()}</span></div>
          <div><span className="text-slate-400 block text-[10px]">Expected Time (@ {effectiveSpeed.toLocaleString()}/s)</span><span className={validation.exceeds30d ? 'text-rose-400 font-semibold' : validation.exceeds24h ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>~{formatDurationEta(validation.expectedSeconds)}</span></div>
          <div><span className="text-slate-400 block text-[10px]">Completed Progress</span><span className="text-slate-200">{attempts.toLocaleString()} tries ({(elapsedMs / 1000).toFixed(1)}s)</span></div>
        </div>
      )}
      {validation.valid && (validation.exceeds24h || validation.exceeds30d) && b58Feasibility && b58Feasibility.positionCount <= 9 && (
        <label className="flex items-center gap-2 p-2.5 rounded border border-amber-700/60 bg-amber-950/30 text-xs text-amber-200 cursor-pointer">
          <input type="checkbox" checked={confirmedOver24h} onChange={(e) => setConfirmedOver24h(e.target.checked)} className="rounded border-amber-600 bg-slate-900 text-amber-400" />
          <span>Expected search time exceeds 24 hours (~{formatDurationEta(validation.expectedSeconds)}). Confirm to enable Start.</span>
        </label>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" disabled={startDisabled || isRunning} onClick={handleStart} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-sky-400 text-slate-950 text-xs font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start {encLabel} Search</span></button>
          <button type="button" disabled={!isRunning} onClick={stopLoop} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-700 bg-slate-950 text-slate-200 text-xs hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
        </div>
        <button type="button" onClick={() => setShowWords((p) => !p)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-800 bg-slate-950 text-xs text-sky-300 hover:border-sky-500/40 cursor-pointer"><BookOpen className="w-3.5 h-3.5" /><span>{showWords ? 'Hide' : 'Browse'} {encLabel} Words ({(isBech32 ? BECH32_DICTIONARY_WORDS : BASE58_DICTIONARY_WORDS).length})</span></button>
      </div>
      {showWords && (
        <VanityBase58DictionaryBrowser chain={chain} mode={mode} caseSensitive={caseSensitive} effectiveSpeed={effectiveSpeed} onSelectWord={(w) => { setPattern(w); setConfirmedOver24h(false) }} />
      )}
      {matches.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-800">
          <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /><span>Verified Matches ({matches.length})</span></h4>
          {matches.map((m) => {
            const [s, e] = m.highlightRange
            const mSpec = BASE58_CHAIN_SPECS[m.chain]
            const mFamily = m.chain === 'solana' ? 'solana' : m.chain === 'tron' ? 'tron' : 'bitcoin'
            const bal = balances[m.id], isChecking = Boolean(bal?.isRefreshing)
            const balInfo = classifyWalletBalance(bal, mFamily, mSpec.walletChain)
            const displayBalance = balInfo.mainAmountText ?? balInfo.statusLabel
            return (
              <article key={m.id} className="p-3.5 rounded-lg border border-slate-800 bg-slate-950 space-y-2.5 text-xs font-mono">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5 break-all">
                    <div><span className="text-slate-400">{m.address.slice(0, s)}</span><span className="text-emerald-300 font-bold bg-emerald-950/60 px-0.5 rounded">{m.address.slice(s, e)}</span><span className="text-slate-400">{m.address.slice(e)}</span></div>
                    <div className="text-[10px] text-slate-500">Verified by private-key re-derivation · {m.attempts.toLocaleString()} attempts · {(m.elapsedMs / 1000).toFixed(2)}s</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={isRunning || isChecking} aria-busy={isChecking} onClick={() => void handleCheckMatchBalance(m)} className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 cursor-pointer">
                      <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} /><span>{isChecking ? 'Checking…' : 'Check Balance'}</span>
                    </button>
                    <button type="button" disabled={Boolean(savedIds[m.id])} onClick={() => void handleSaveMatch(m)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border disabled:opacity-50 cursor-pointer ${failedIds[m.id] ? 'border-rose-600/60 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50' : 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40'}`}><Check className="w-3 h-3" /><span>{savedIds[m.id] ? 'Saved to Wallets' : failedIds[m.id] ? 'Not saved, retry' : 'Save Wallet'}</span></button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-[11px] tabular-nums">
                  <Wallet className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span className="text-slate-400">Wallet Balance:</span>
                  {isChecking ? (
                    <span className="inline-flex items-center gap-1.5 text-sky-200"><Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" /><span>Checking {mSpec.label} balance…</span></span>
                  ) : (
                    <>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
                      <span className="font-semibold text-slate-200">{displayBalance}</span>
                      {balInfo.checkState !== 'not-checked' && <span className="px-1.5 py-0.5 text-[10px] rounded border border-sky-500/40 bg-sky-950/70 text-sky-300">{balInfo.checkLabel}</span>}
                      {balInfo.valueLabel && <span className="px-1.5 py-0.5 text-[10px] rounded border border-slate-700 bg-slate-900 text-slate-300">{balInfo.valueLabel}</span>}
                      {balInfo.checkedTimeShort && <span className="text-slate-400">· Checked {balInfo.checkedTimeShort}</span>}
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
