// components/vault/wordlist-controls-card.tsx — Chain, Ordering Mode (Random/Sequential/Permuted), word count, run controls, and mobile-sticky Start/Stop
'use client'

import { Infinity as InfinityIcon, Play, Square } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import type { BatchRunMode, BatchSecretType, BatchThrottle } from '@/lib/batch-generator-worker'
import { BITCOIN_ADDRESS_TYPE_LABELS, BITCOIN_DEFAULT_PATHS, type BitcoinAddressType } from '@/lib/btc'
import { SOLANA_DEFAULT_PATH } from '@/lib/chains/solana'
import { APTOS_DEFAULT_PATH, SUI_DEFAULT_PATH } from '@/lib/chains/sui-aptos'
import { TRON_DEFAULT_PATH } from '@/lib/chains/tron'
import type { WordlistOrderingMode } from '@/lib/wordlist-sequential'
import type { MnemonicWordCount } from '@/types/wallet'

export type BatchGeneratorStatus = 'Idle' | 'Running' | 'Done' | 'Stopped'
export type WordlistChainTarget = 'evm' | 'bitcoin' | 'solana' | 'tron' | 'sui' | 'aptos'

export interface WordlistControlsCardProps {
  chainTarget: WordlistChainTarget; setChainTarget: (ct: WordlistChainTarget) => void
  addressType: BitcoinAddressType; setAddressType: (at: BitcoinAddressType) => void
  orderingMode: WordlistOrderingMode; setOrderingMode: (m: WordlistOrderingMode) => void
  secretType: BatchSecretType; setSecretType: (st: BatchSecretType) => void
  effectiveEntropyBits: number; wordCount: MnemonicWordCount; setWordCount: (wc: MnemonicWordCount) => void
  runMode: BatchRunMode; setRunMode: (m: BatchRunMode) => void
  targetQuantity: number; setTargetQuantity: (q: number) => void
  targetDuration: number; setTargetDuration: (d: number) => void
  throttle: BatchThrottle; setThrottle: (t: BatchThrottle) => void
  labelPrefix: string; setLabelPrefix: (p: string) => void
  status: BatchGeneratorStatus; canStart?: boolean; onStart: () => void; onStop: () => void
}

const WORD_COUNTS: ReadonlyArray<MnemonicWordCount> = [12, 24]
const CHAIN_OPTIONS: ReadonlyArray<{ id: WordlistChainTarget; label: string }> = [
  { id: 'evm', label: 'EVM' }, { id: 'bitcoin', label: 'BTC' }, { id: 'solana', label: 'SOL' }, { id: 'tron', label: 'TRX' }, { id: 'sui', label: 'SUI' }, { id: 'aptos', label: 'APT' },
]
const ORDERING_MODES: ReadonlyArray<{ id: WordlistOrderingMode; label: string }> = [
  { id: 'random', label: 'Random' }, { id: 'sequential', label: 'Sequential' }, { id: 'permuted', label: 'Permuted (recommended)' },
]
const BTC_ADDRESS_TYPES: ReadonlyArray<BitcoinAddressType> = ['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh']
const RUN_MODES: ReadonlyArray<{ id: BatchRunMode; label: string }> = [{ id: 'quantity', label: 'Quantity' }, { id: 'duration', label: 'Duration' }, { id: 'until-stopped', label: 'Until I stop' }]
const THROTTLES: ReadonlyArray<BatchThrottle> = ['Low', 'Medium', 'High']
const QTY_PRESETS: ReadonlyArray<{ label: string; value: number }> = [{ label: '10', value: 10 }, { label: '50', value: 50 }, { label: '100', value: 100 }, { label: '500', value: 500 }, { label: '1000', value: 1000 }]
const SECS_PRESETS: ReadonlyArray<{ label: string; value: number }> = [{ label: '5s', value: 5 }, { label: '10s', value: 10 }, { label: '30s', value: 30 }, { label: '60s', value: 60 }]
const findBitcoinAddressType = (value: string): BitcoinAddressType | null => BTC_ADDRESS_TYPES.find((t) => t === value) ?? null

export const WordlistControlsCard = ({
  chainTarget, setChainTarget, addressType, setAddressType, orderingMode, setOrderingMode,
  secretType, setSecretType, effectiveEntropyBits, wordCount, setWordCount, runMode, setRunMode,
  targetQuantity, setTargetQuantity, targetDuration, setTargetDuration, throttle, setThrottle,
  labelPrefix, setLabelPrefix, status, canStart = true, onStart, onStop,
}: WordlistControlsCardProps): React.ReactElement => {
  const isRunning = status === 'Running'
  const rawKeyLabel = chainTarget === 'bitcoin' ? 'WIF key' : chainTarget === 'solana' ? 'Base58 keypair' : chainTarget === 'sui' ? 'suiprivkey1…' : chainTarget === 'aptos' ? 'Ed25519 key' : 'Raw key'
  const pathText = chainTarget === 'bitcoin'
    ? (secretType === 'private-key' ? `WIF · ${addressType}` : BITCOIN_DEFAULT_PATHS[addressType].replace('{index}', '0'))
    : chainTarget === 'solana' ? (secretType === 'private-key' ? 'Ed25519 Base58' : SOLANA_DEFAULT_PATH)
      : chainTarget === 'tron' ? (secretType === 'private-key' ? 'Tron hex' : TRON_DEFAULT_PATH)
        : chainTarget === 'sui' ? (secretType === 'private-key' ? 'suiprivkey1…' : SUI_DEFAULT_PATH)
          : chainTarget === 'aptos' ? (secretType === 'private-key' ? 'ed25519-priv-0x…' : APTOS_DEFAULT_PATH)
            : (secretType === 'private-key' ? 'secp256k1' : "m/44'/60'/0'/0/0")
  const chipLabel = chainTarget === 'bitcoin' ? `BTC (${addressType})` : chainTarget === 'aptos' ? 'APT' : chainTarget.toUpperCase()
  const formatChip = `${chipLabel} · ${pathText} · ${effectiveEntropyBits.toFixed(0)}b`

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-auto sm:min-w-[260px]">
          <label className="block text-xs font-medium text-slate-300 mb-1">Chain</label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {CHAIN_OPTIONS.map((item) => (
              <button key={item.id} type="button" disabled={isRunning} onClick={() => setChainTarget(item.id)} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${chainTarget === item.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{item.label}</button>
            ))}
          </div>
        </div>
        <div className="w-full sm:w-auto sm:min-w-[285px]">
          <label className="block text-xs font-medium text-slate-300 mb-1">Generator Mode</label>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {ORDERING_MODES.map((m) => (
              <button key={m.id} type="button" disabled={isRunning} onClick={() => setOrderingMode(m.id)} className={`flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-2.5 sm:h-full text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${orderingMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{m.label}</button>
            ))}
          </div>
        </div>
        {orderingMode === 'random' && (
          <div className="w-full sm:w-auto sm:min-w-[180px]">
            <label className="block text-xs font-medium text-slate-300 mb-1">Secret Type</label>
            <div className="grid grid-cols-2 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
              <button type="button" disabled={isRunning} onClick={() => setSecretType('seed')} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${secretType === 'seed' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>Seed phrase</button>
              <button type="button" disabled={isRunning} onClick={() => setSecretType('private-key')} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${secretType === 'private-key' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{rawKeyLabel}</button>
            </div>
          </div>
        )}
        {(orderingMode !== 'random' || secretType === 'seed') && (
          <div className="w-full sm:w-auto sm:min-w-[115px]">
            <label className="block text-xs font-medium text-slate-300 mb-1">Words</label>
            <div className="grid grid-cols-2 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
              {WORD_COUNTS.map((wc) => (
                <button key={wc} type="button" disabled={isRunning} onClick={() => setWordCount(wc)} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{wc}w</button>
              ))}
            </div>
          </div>
        )}
        {chainTarget === 'bitcoin' && (
          <div className="w-full sm:w-auto sm:min-w-[165px]">
            <label htmlFor="btc-address-type-select" className="block text-xs font-medium text-slate-300 mb-1">Bitcoin Format</label>
            <select id="btc-address-type-select" disabled={isRunning} value={addressType} onChange={(e) => { const next = findBitcoinAddressType(e.target.value); if (next) setAddressType(next) }} className="w-full min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer">
              {BTC_ADDRESS_TYPES.map((t) => <option key={t} value={t}>{BITCOIN_ADDRESS_TYPE_LABELS[t]}</option>)}
            </select>
          </div>
        )}
        <div className="w-full sm:w-auto sm:ml-auto inline-flex items-center px-2.5 min-h-[36px] py-1 rounded-md border border-slate-800 bg-slate-950/90 font-mono text-[11px] text-sky-300 max-w-full overflow-hidden"><span className="truncate">{formatChip}</span></div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-300 mb-1">Run Mode</label>
          <div className="grid grid-cols-3 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {RUN_MODES.map((m) => (
              <button key={m.id} type="button" disabled={isRunning} onClick={() => setRunMode(m.id)} className={`min-h-[38px] sm:min-h-0 text-[11px] sm:text-xs font-medium rounded truncate px-1 cursor-pointer disabled:cursor-not-allowed ${runMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{m.label}</button>
            ))}
          </div>
        </div>
        <div className="lg:col-span-4">
          <label className="block text-xs font-medium text-slate-300 mb-1">{runMode === 'quantity' ? 'Quantity (1–1000)' : runMode === 'duration' ? 'Seconds (1–60s)' : 'Rolling Window'}</label>
          {runMode === 'quantity' ? <NumberStepperInput ariaLabel="Target quantity" min={1} max={1000} step={10} disabled={isRunning} value={targetQuantity} onChange={setTargetQuantity} presets={QTY_PRESETS} />
            : runMode === 'duration' ? <NumberStepperInput ariaLabel="Target seconds" min={1} max={60} step={5} disabled={isRunning} value={targetDuration} onChange={setTargetDuration} presets={SECS_PRESETS} />
              : <div className="min-h-[44px] sm:h-9 px-3 flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-950/20 text-xs font-mono text-sky-300"><InfinityIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" /><span>Newest 1,000 in memory</span></div>}
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-300 mb-1">Speed Throttle</label>
          <div className="grid grid-cols-3 gap-1 min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {THROTTLES.map((t) => (
              <button key={t} type="button" disabled={isRunning} onClick={() => setThrottle(t)} className={`min-h-[38px] sm:min-h-0 text-xs font-medium rounded cursor-pointer disabled:cursor-not-allowed ${throttle === t ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}>{t}</button>
            ))}
          </div>
        </div>
        <div className="lg:col-span-1">
          <label htmlFor="wl-prefix" className="block text-xs font-medium text-slate-300 mb-1">Prefix</label>
          <input id="wl-prefix" type="text" disabled={isRunning} value={labelPrefix} onChange={(e) => setLabelPrefix(e.target.value)} placeholder="W-" className="w-full min-h-[44px] sm:h-9 px-2.5 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50" />
        </div>
        <div className="sm:col-span-2 lg:col-span-2 sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] z-30 md:static">
          <span className="hidden lg:block text-xs font-medium text-transparent select-none mb-1" aria-hidden="true">Go</span>
          <button type="button" disabled={!isRunning && !canStart} onClick={isRunning ? onStop : onStart} className={`w-full min-h-[44px] sm:h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold rounded-md shadow-lg md:shadow-none transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${isRunning ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-sky-400 hover:bg-sky-300 text-slate-950'}`}>
            {isRunning ? <><Square className="w-3.5 h-3.5 fill-current" /><span>Stop</span></> : <><Play className="w-3.5 h-3.5 fill-current" /><span>Start</span></>}
          </button>
        </div>
      </div>
    </div>
  )
}
