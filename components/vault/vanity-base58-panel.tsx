// components/vault/vanity-base58-panel.tsx — Multi-worker non-EVM Vanity generator (BTC, SOL, TRX, SUI, APT) with Raw Key & 12-word Seed modes
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, BookOpen, Check, Gauge, KeyRound, Loader2, Play, RefreshCw, ShieldCheck, Square, Wallet } from 'lucide-react'
import {
  BASE58_ALPHABET, BASE58_CHAIN_SPECS, BASE58_DICTIONARY_WORDS, BECH32_ALPHABET, BECH32_DICTIONARY_WORDS, HEX_ALPHABET, HEX_DICTIONARY_WORDS,
  validateBase58Pattern, verifyBase58MatchByRederivation, type Base58PlacementMode, type Base58VanityChain, type Base58VerifiedMatch, type NonEvmSecretMode,
} from '@/lib/vanity-base58'
import { NON_EVM_SEED_PATHS, verifyNonEvmSeedMatchByRederivation } from '@/lib/vanity-non-evm-seed'
import { runNonEvmBenchmark, startNonEvmVanityPool } from '@/lib/vanity-non-evm-pool'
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

const ALL_CHAINS: readonly Base58VanityChain[] = ['bitcoin-p2wpkh', 'bitcoin-p2tr', 'bitcoin-p2pkh', 'bitcoin-p2sh', 'solana', 'tron', 'sui', 'aptos']
const isBase58Chain = (v: string): v is Base58VanityChain => ALL_CHAINS.some((c) => c === v)
const isBase58Mode = (v: string): v is Base58PlacementMode => v === 'prefix' || v === 'suffix' || v === 'contains'
const btcAddressTypeForChain = (c: Base58VanityChain): BitcoinAddressType | undefined => c === 'bitcoin-p2wpkh' ? 'p2wpkh' : c === 'bitcoin-p2tr' ? 'p2tr' : c === 'bitcoin-p2pkh' ? 'p2pkh' : c === 'bitcoin-p2sh' ? 'p2sh-p2wpkh' : undefined

export interface VanityBase58PanelProps { resetNonce?: number; workerCount?: number; onRunningChange?: (running: boolean) => void }

export const VanityBase58Panel = ({ resetNonce = 0, workerCount = 4, onRunningChange }: VanityBase58PanelProps = {}): React.ReactElement => {
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)
  const [chain, setChain] = useState<Base58VanityChain>(DEFAULT_BASE58_WORKING_STATE.chain), [mode, setMode] = useState<Base58PlacementMode>(DEFAULT_BASE58_WORKING_STATE.mode)
  const [pattern, setPattern] = useState<string>(DEFAULT_BASE58_WORKING_STATE.pattern), [caseSensitive, setCaseSensitive] = useState<boolean>(DEFAULT_BASE58_WORKING_STATE.caseSensitive)
  const [secretMode, setSecretMode] = useState<NonEvmSecretMode>(DEFAULT_BASE58_WORKING_STATE.secretMode)
  const [confirmedOver24h, setConfirmedOver24h] = useState<boolean>(false)
  const [measuredSpeed, setMeasuredSpeed] = useState<number>(BASE58_CHAIN_SPECS.solana.defaultBaselineSpeed * workerCount)
  const [liveSpeed, setLiveSpeed] = useState<number>(0), [isBenchmarking, setIsBenchmarking] = useState<boolean>(false)
  const [isRunning, setIsRunning] = useState<boolean>(false), [workerError, setWorkerError] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0), [elapsedMs, setElapsedMs] = useState<number>(0)
  const [matches, setMatches] = useState<Base58VerifiedMatch[]>([]), [savedIds, setSavedIds] = useState<Record<string, boolean>>({}), [failedIds, setFailedIds] = useState<Record<string, boolean>>({})
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [showWords, setShowWords] = useState<boolean>(false)
  const poolRef = useRef<{ stop: () => void } | null>(null), benchRef = useRef<{ cancel: () => void } | null>(null)
  const spec = BASE58_CHAIN_SPECS[chain]
  const fallbackSpeed = (secretMode === 'seed-12' ? spec.defaultSeedSpeed : spec.defaultBaselineSpeed) * Math.max(1, workerCount)
  const effectiveSpeed = liveSpeed > 0 ? liveSpeed : measuredSpeed > 0 ? measuredSpeed : fallbackSpeed
  const validation = useMemo(() => validateBase58Pattern({ rawPattern: pattern, chain, mode, caseSensitive, effectiveSpeed }), [pattern, chain, mode, caseSensitive, effectiveSpeed])
  const b58Feasibility = useMemo(
    () => (validation.valid ? feasibilityForPattern({ probability: validation.probability, positionCount: validation.effectiveVariablePattern.length, speed: effectiveSpeed, confirmed: confirmedOver24h }) : null),
    [validation.valid, validation.probability, validation.effectiveVariablePattern.length, effectiveSpeed, confirmedOver24h]
  )
  useEffect(() => { onRunningChange?.(isRunning) }, [isRunning, onRunningChange])
  const stopLoop = useCallback((): void => {
    poolRef.current?.stop(); poolRef.current = null
    benchRef.current?.cancel(); benchRef.current = null
    setIsRunning(false); setLiveSpeed(0)
  }, [])
  useBase58WorkingState({
    chain, mode, pattern, caseSensitive, secretMode, resetNonce, isRunning, stopLoop,
    onHydrateOrReset: (next, isReset) => {
      setChain(next.chain); setMode(next.mode); setPattern(next.pattern); setCaseSensitive(next.caseSensitive)
      setSecretMode(next.secretMode === 'seed-12' ? 'seed-12' : 'raw-key')
      if (isReset) { setConfirmedOver24h(false); setShowWords(false); setAttempts(0); setElapsedMs(0); setWorkerError(null) }
    },
  })
  const runChainBenchmark = useCallback((targetChain: Base58VanityChain, targetSecret: NonEvmSecretMode, wCount: number): void => {
    benchRef.current?.cancel(); setIsBenchmarking(true)
    benchRef.current = runNonEvmBenchmark({
      workerCount: wCount, chain: targetChain, secretMode: targetSecret, durationMs: 450,
      onComplete: (speed) => {
        benchRef.current = null; setIsBenchmarking(false)
        const s = BASE58_CHAIN_SPECS[targetChain]
        setMeasuredSpeed(speed > 0 ? speed : (targetSecret === 'seed-12' ? s.defaultSeedSpeed : s.defaultBaselineSpeed) * Math.max(1, wCount))
      },
    })
  }, [])
  useEffect(() => {
    if (!isRunning) runChainBenchmark(chain, secretMode, workerCount)
    return () => { benchRef.current?.cancel(); benchRef.current = null }
  }, [chain, secretMode, workerCount, isRunning, runChainBenchmark])
  const startDisabled = !validation.valid || Boolean(b58Feasibility?.blocked) || ((validation.exceeds30d || validation.exceeds24h) && !confirmedOver24h)
  const handleStart = (): void => {
    if (startDisabled) return
    stopLoop(); setWorkerError(null); setIsRunning(true); setAttempts(0); setElapsedMs(0); setLiveSpeed(0)
    const runId = `nevm-run-${Date.now()}`
    poolRef.current = startNonEvmVanityPool({
      workerCount, chain, secretMode, mode, effectivePattern: validation.effectiveVariablePattern, caseSensitive,
      onProgress: (total, elapsed, speed) => { setAttempts(total); setElapsedMs(elapsed); if (speed > 0) setLiveSpeed(speed) },
      onMatch: (hit) => {
        try {
          const verified = hit.secretMode === 'seed-12'
            ? verifyNonEvmSeedMatchByRederivation({ mnemonic: hit.secretFormatted, reportedAddress: hit.address, chain, mode, effectivePattern: validation.effectiveVariablePattern, caseSensitive })
            : verifyBase58MatchByRederivation({ secretHex: hit.secretHex, reportedAddress: hit.address, chain, mode, effectivePattern: validation.effectiveVariablePattern, caseSensitive })
          const matchItem: Base58VerifiedMatch = {
            id: `${runId}-${hit.totalAttempts}`, chain, address: verified.address, secretHex: hit.secretHex, secretFormatted: verified.secretFormatted,
            secretMode: hit.secretMode, derivationPath: hit.secretMode === 'seed-12' ? NON_EVM_SEED_PATHS[chain] : `vanity/${spec.encoding}/${chain}`,
            matchedPattern: validation.cleanPattern, highlightRange: verified.highlightRange, attempts: hit.totalAttempts, elapsedMs: hit.elapsedMs,
          }
          setMatches((prev) => [matchItem, ...prev].slice(0, 50)); setAttempts(hit.totalAttempts); setElapsedMs(hit.elapsedMs)
        } catch (err: unknown) { setWorkerError(err instanceof Error ? err.message : 'Match verification failed') }
        poolRef.current = null; setIsRunning(false); setLiveSpeed(0)
      },
      onError: (msg) => { poolRef.current = null; setIsRunning(false); setLiveSpeed(0); setWorkerError(msg) },
    })
  }
  const handleSaveMatch = async (m: Base58VerifiedMatch): Promise<void> => {
    const mSpec = BASE58_CHAIN_SPECS[m.chain], btcType = btcAddressTypeForChain(m.chain), isSeed = m.secretMode === 'seed-12'
    const label = `Vanity-${m.matchedPattern}`, derivationPath = m.derivationPath || (isSeed ? NON_EVM_SEED_PATHS[m.chain] : `vanity/${mSpec.encoding}/${m.chain}`)
    try {
      const prog = await getStorageBackend('vanity').save([{
        id: m.id, label, chain: mSpec.walletChain, family: mSpec.family, ...(btcType ? { addressType: btcType } : {}),
        address: m.address, batchId: m.id, runId: m.id, tracked: false, type: isSeed ? 'seed' : 'key',
        secretType: isSeed ? 'seed' : mSpec.family === 'bitcoin' ? 'wif' : 'key', secret: m.secretFormatted, derivationPath,
      }], undefined, { source: 'vanity', actionType: 'manual-save' })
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
  const enc = spec.encoding, isBase58 = enc === 'base58', encLabel = enc === 'hex' ? 'Hex' : enc === 'bech32' ? 'Bech32' : 'Base58'
  const alphabetStr = enc === 'hex' ? HEX_ALPHABET : enc === 'bech32' ? BECH32_ALPHABET : BASE58_ALPHABET
  const alphabetHint = enc === 'hex' ? '(Hex lowercase · 64 variable chars)' : enc === 'bech32' ? '(Bech32 lowercase · excludes 1, b, i, o)' : '(Base58 · excludes 0, O, I, l)'
  const wordCountLen = (enc === 'hex' ? HEX_DICTIONARY_WORDS : enc === 'bech32' ? BECH32_DICTIONARY_WORDS : BASE58_DICTIONARY_WORDS).length
  const keyFormatNote = secretMode === 'seed-12' ? `12-word BIP-39 (${NON_EVM_SEED_PATHS[chain]})` : chain === 'sui' ? 'Sui Bech32 (suiprivkey1…)' : chain === 'aptos' ? 'Aptos Ed25519 (ed25519-priv-0x…)' : spec.family === 'bitcoin' ? 'WIF private key' : 'Raw private key'
  return (
    <section className="p-3.5 sm:p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4 mb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:mb-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="min-w-0 max-w-full">
          <h3 className="text-sm font-semibold text-slate-100">Parallel Multi-Chain Vanity Generator (BTC / SOL / TRX / SUI / APT)</h3>
          <p className="text-[11px] text-slate-400 break-words">Alphabet: <code className="text-sky-300 font-mono break-all">{alphabetStr}</code> {alphabetHint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="px-2 py-1 rounded border border-slate-800 bg-slate-950 text-sky-300">{workerCount}w</span>
          <span className="px-2.5 py-1 rounded border border-slate-800 bg-slate-950 text-slate-300"><Gauge className="w-3.5 h-3.5 inline mr-1 text-sky-400" />{isBenchmarking ? 'Benchmarking…' : `${effectiveSpeed.toLocaleString()} ${secretMode === 'seed-12' ? 'seeds/s' : 'keys/s'}`}</span>
          <button type="button" disabled={isRunning} onClick={() => runChainBenchmark(chain, secretMode, workerCount)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-300 hover:text-slate-100 disabled:opacity-40 cursor-pointer">Re-benchmark</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <KeyRound className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span className="text-slate-400">Secret Mode:</span>
          <div className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
            <button type="button" disabled={isRunning} onClick={() => { setSecretMode('raw-key'); setConfirmedOver24h(false) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded text-[11px] cursor-pointer disabled:opacity-40 ${secretMode === 'raw-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}>Raw Key (Fastest)</button>
            <button type="button" disabled={isRunning} onClick={() => { setSecretMode('seed-12'); setConfirmedOver24h(false) }} className={`min-h-[44px] sm:min-h-0 px-2.5 py-0.5 rounded text-[11px] cursor-pointer disabled:opacity-40 ${secretMode === 'seed-12' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300'}`}>12-Word Seed</button>
          </div>
        </div>
        <span className="text-[11px] font-mono text-slate-400 break-words min-w-0">Output: <span className="text-sky-300 break-all sm:break-normal">{keyFormatNote}</span></span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Address Family</label>
          <select disabled={isRunning} value={chain} onChange={(e) => { if (isBase58Chain(e.target.value)) { setChain(e.target.value); if (BASE58_CHAIN_SPECS[e.target.value].encoding !== 'base58') setCaseSensitive(false); setConfirmedOver24h(false) } }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 disabled:opacity-50">
            {Object.values(BASE58_CHAIN_SPECS).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Placement Mode</label>
          <select disabled={isRunning} value={mode} onChange={(e) => { if (isBase58Mode(e.target.value)) { setMode(e.target.value); setConfirmedOver24h(false) } }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100 disabled:opacity-50">
            <option value="prefix">Prefix {spec.fixedLeadingChar ? `(after '${spec.fixedLeadingChar}')` : '(start)'}</option>
            <option value="suffix">Suffix (end of address)</option>
            <option value="contains">Contains (anywhere in {spec.variablePositions} positions)</option>
          </select>
        </div>
        <div className="md:col-span-2 min-w-0">
          <label className="block text-[11px] text-slate-400 mb-1">{encLabel} Target Pattern {spec.fixedLeadingChar && mode === 'prefix' ? `(after ${spec.fixedLeadingChar})` : ''}</label>
          <div className="flex flex-wrap items-center gap-2">
            <input type="text" disabled={isRunning} value={pattern} onChange={(e) => { setPattern(e.target.value); setConfirmedOver24h(false) }} placeholder={enc === 'hex' ? 'e.g. dead or 8888' : enc === 'bech32' ? 'e.g. sat or 777' : 'e.g. Ace or 777'} className={`min-w-0 w-full sm:w-auto flex-1 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-base sm:text-xs font-mono bg-slate-950 border rounded text-slate-100 focus:outline-none disabled:opacity-50 ${!validation.valid && pattern.trim().length > 0 ? 'border-rose-500' : 'border-slate-800 focus:border-sky-400'}`} />
            {isBase58 ? <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer"><input type="checkbox" disabled={isRunning} checked={caseSensitive} onChange={(e) => { setCaseSensitive(e.target.checked); setConfirmedOver24h(false) }} className="rounded border-slate-700 bg-slate-900 text-sky-400" /><span>Case-sensitive</span></label> : <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">Lowercase</span>}
          </div>
          {!validation.valid && <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-400 font-mono break-words"><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{validation.error}</span></p>}
        </div>
      </div>
      {workerError && <p className="flex items-center gap-1.5 text-xs text-rose-400 font-mono"><AlertCircle className="w-3.5 h-3.5 shrink-0" /><span>{workerError}</span></p>}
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
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={startDisabled || isRunning} onClick={handleStart} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-1.5 rounded bg-sky-400 text-slate-950 text-xs font-semibold hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start {encLabel} Search ({workerCount}w)</span></button>
          <button type="button" disabled={!isRunning} onClick={stopLoop} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-950 text-slate-200 text-xs hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
        </div>
        <button type="button" onClick={() => setShowWords((p) => !p)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-800 bg-slate-950 text-xs text-sky-300 hover:border-sky-500/40 cursor-pointer"><BookOpen className="w-3.5 h-3.5" /><span>{showWords ? 'Hide' : 'Browse'} {encLabel} Words ({wordCountLen})</span></button>
      </div>
      {showWords && <VanityBase58DictionaryBrowser chain={chain} mode={mode} caseSensitive={caseSensitive} effectiveSpeed={effectiveSpeed} onSelectWord={(w) => { setPattern(w); setConfirmedOver24h(false) }} />}
      {matches.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-800">
          <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /><span>Verified Matches ({matches.length})</span></h4>
          {matches.map((m) => {
            const [s, e] = m.highlightRange, mSpec = BASE58_CHAIN_SPECS[m.chain], bal = balances[m.id], isChecking = Boolean(bal?.isRefreshing)
            const balInfo = classifyWalletBalance(bal, mSpec.family, mSpec.walletChain), displayBalance = balInfo.mainAmountText ?? balInfo.statusLabel
            return (
              <article key={m.id} className="p-3.5 rounded-lg border border-slate-800 bg-slate-950 space-y-2.5 text-xs font-mono">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5 break-all min-w-0">
                    <div><span className="text-slate-400">{m.address.slice(0, s)}</span><span className="text-emerald-300 font-bold bg-emerald-950/60 px-0.5 rounded">{m.address.slice(s, e)}</span><span className="text-slate-400">{m.address.slice(e)}</span></div>
                    <div className="text-[10px] text-slate-500">Verified by {m.secretMode === 'seed-12' ? '12-word seed' : 'private-key'} re-derivation · {mSpec.label} · {m.attempts.toLocaleString()} tries · {(m.elapsedMs / 1000).toFixed(2)}s</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={isRunning || isChecking} aria-busy={isChecking} onClick={() => void handleCheckMatchBalance(m)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 disabled:opacity-40 cursor-pointer"><RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} /><span>{isChecking ? 'Checking…' : 'Check Balance'}</span></button>
                    <button type="button" disabled={Boolean(savedIds[m.id])} onClick={() => void handleSaveMatch(m)} className={`inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border disabled:opacity-50 cursor-pointer ${failedIds[m.id] ? 'border-rose-600/60 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50' : 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40'}`}><Check className="w-3 h-3" /><span>{savedIds[m.id] ? 'Saved to Wallets' : failedIds[m.id] ? 'Not saved, retry' : 'Save Wallet'}</span></button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-[11px] tabular-nums">
                  <Wallet className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span className="text-slate-400">Wallet Balance:</span>
                  {isChecking ? <span className="inline-flex items-center gap-1.5 text-sky-200"><Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" /><span>Checking {mSpec.label} balance…</span></span> : (<><span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} /><span className="font-semibold text-slate-200">{displayBalance}</span>{balInfo.checkState !== 'not-checked' && <span className="px-1.5 py-0.5 text-[10px] rounded border border-sky-500/40 bg-sky-950/70 text-sky-300">{balInfo.checkLabel}</span>}{balInfo.valueLabel && <span className="px-1.5 py-0.5 text-[10px] rounded border border-slate-700 bg-slate-900 text-slate-300">{balInfo.valueLabel}</span>}{balInfo.checkedTimeShort && <span className="text-slate-400">· Checked {balInfo.checkedTimeShort}</span>}</>)}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
