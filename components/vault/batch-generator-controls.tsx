// components/vault/batch-generator-controls.tsx — Responsive grid controls for batch generation reading Chain Families (EVM, Bitcoin, Solana, Tron) from the registry
'use client'

import { Infinity as InfinityIcon, KeyRound, Play, ShieldCheck, Square } from 'lucide-react'
import { NumberStepperInput } from '@/components/ui/number-stepper-input'
import type { BatchRunMode, BatchSecretType, BatchThrottle } from '@/lib/batch-generator-worker'
import { BITCOIN_ADDRESS_TYPE_LABELS, BITCOIN_DEFAULT_PATHS, type BitcoinAddressType } from '@/lib/btc'
import { SOLANA_DEFAULT_PATH } from '@/lib/chains/solana'
import { TRON_DEFAULT_PATH } from '@/lib/chains/tron'
import type { ChainFamily, MnemonicWordCount } from '@/types/wallet'

export type BatchGeneratorStatus = 'Idle' | 'Running' | 'Done' | 'Stopped'

interface BatchGeneratorControlsProps {
  chainFamily: ChainFamily; setChainFamily: (cf: ChainFamily) => void
  addressType: BitcoinAddressType; setAddressType: (at: BitcoinAddressType) => void
  secretType: BatchSecretType; setSecretType: (st: BatchSecretType) => void
  effectiveEntropyBits: number
  wordCount: MnemonicWordCount; setWordCount: (wc: MnemonicWordCount) => void
  runMode: BatchRunMode; setRunMode: (m: BatchRunMode) => void
  targetQuantity: number; setTargetQuantity: (q: number) => void
  targetDuration: number; setTargetDuration: (d: number) => void
  throttle: BatchThrottle; setThrottle: (t: BatchThrottle) => void
  autoSave: boolean; setAutoSave: (s: boolean) => void
  labelPrefix: string; setLabelPrefix: (p: string) => void
  status: BatchGeneratorStatus; canStart?: boolean
  onStart: () => void; onStop: () => void
}

const RUN_MODES: ReadonlyArray<{ id: BatchRunMode; label: string }> = [
  { id: 'quantity', label: 'Quantity' },
  { id: 'duration', label: 'Duration' },
  { id: 'until-stopped', label: 'Until I stop' },
]

const BTC_ADDRESS_TYPES: ReadonlyArray<BitcoinAddressType> = ['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh']
const QTY_PRESETS = [{ label: '10', value: 10 }, { label: '50', value: 50 }, { label: '100', value: 100 }, { label: '500', value: 500 }, { label: '1000', value: 1000 }] as const
const SECS_PRESETS = [{ label: '5s', value: 5 }, { label: '10s', value: 10 }, { label: '30s', value: 30 }, { label: '60s', value: 60 }] as const

export const BatchGeneratorControls = ({
  chainFamily, setChainFamily, addressType, setAddressType,
  secretType, setSecretType, effectiveEntropyBits, wordCount, setWordCount,
  runMode, setRunMode, targetQuantity, setTargetQuantity,
  targetDuration, setTargetDuration, throttle, setThrottle,
  autoSave, setAutoSave, labelPrefix, setLabelPrefix,
  status, canStart = true, onStart, onStop,
}: BatchGeneratorControlsProps): React.ReactElement => {
  const isRunning = status === 'Running'
  const activeDerivationPreview =
    chainFamily === 'bitcoin'
      ? secretType === 'private-key' ? `WIF (${addressType})` : BITCOIN_DEFAULT_PATHS[addressType].replace('{index}', '0')
      : chainFamily === 'solana'
        ? secretType === 'private-key' ? 'key/ed25519 (Base58)' : SOLANA_DEFAULT_PATH
        : chainFamily === 'tron'
          ? secretType === 'private-key' ? 'key/tron-secp256k1' : TRON_DEFAULT_PATH
          : secretType === 'private-key' ? 'key/secp256k1' : "m/44'/60'/0'/0/0"

  const rawKeyLabel = chainFamily === 'bitcoin' ? 'WIF key' : chainFamily === 'solana' ? 'Base58 keypair' : 'Raw private key'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Chain Family (Registry)</label>
          <div className="grid grid-cols-4 h-10 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {([{ id: 'evm', label: 'EVM' }, { id: 'bitcoin', label: 'BTC' }, { id: 'solana', label: 'SOL' }, { id: 'tron', label: 'TRX' }] as const).map((item) => (
              <button
                key={item.id} type="button" disabled={isRunning} onClick={() => setChainFamily(item.id)}
                className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  chainFamily === item.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          {chainFamily === 'bitcoin' ? (
            <>
              <label htmlFor="btc-address-type-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                Bitcoin Address Type ({activeDerivationPreview})
              </label>
              <select
                id="btc-address-type-select" disabled={isRunning} value={addressType}
                onChange={(e) => setAddressType(e.target.value as BitcoinAddressType)}
                className="w-full h-10 sm:h-9 px-3 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer"
              >
                {BTC_ADDRESS_TYPES.map((t) => (
                  <option key={t} value={t}>{BITCOIN_ADDRESS_TYPE_LABELS[t]} · {t}</option>
                ))}
              </select>
            </>
          ) : (
            <>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Address Format &amp; Derivation Path</label>
              <div className="h-10 sm:h-9 px-3 flex items-center justify-between rounded-md border border-slate-800 bg-slate-950 text-xs font-mono text-slate-300">
                <span className="truncate">{chainFamily === 'solana' ? 'Ed25519 Base58' : chainFamily === 'tron' ? '0x41 Base58Check (T…)' : 'EIP-55 (0x…)'}</span>
                <span className="text-sky-400 shrink-0 ml-2">{activeDerivationPreview}</span>
              </div>
            </>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Secret Type</label>
          <div className="grid grid-cols-2 h-10 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {([{ id: 'seed', label: 'Seed phrase' }, { id: 'private-key', label: rawKeyLabel }] as const).map((item) => (
              <button
                key={item.id} type="button" disabled={isRunning} onClick={() => setSecretType(item.id)}
                className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  secretType === item.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          {secretType === 'seed' ? (
            <>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Word Count ({effectiveEntropyBits.toFixed(0)} bits entropy)</label>
              <div className="grid grid-cols-2 h-10 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
                {([12, 24] as const).map((wc) => (
                  <button
                    key={wc} type="button" disabled={isRunning} onClick={() => setWordCount(wc)}
                    className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {wc} Words
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Key Entropy &amp; Encoding</label>
              <div className="h-10 sm:h-9 px-3 flex items-center justify-between rounded-md border border-emerald-500/40 bg-emerald-950/30 text-xs font-mono text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{chainFamily === 'bitcoin' ? '256-bit WIF' : chainFamily === 'solana' ? 'Ed25519 64B Base58' : '256-bit Hex Key'}</span>
                </span>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-4 items-start">
        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Run Mode</label>
          <div className="grid grid-cols-3 h-10 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {RUN_MODES.map((m) => (
              <button
                key={m.id} type="button" disabled={isRunning} onClick={() => setRunMode(m.id)}
                className={`text-[11px] sm:text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed truncate px-1 ${
                  runMode === m.id ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            {runMode === 'quantity' ? 'Quantity (1–1000)' : runMode === 'duration' ? 'Seconds (1–60s)' : 'Rolling Window'}
          </label>
          {runMode === 'quantity' ? (
            <NumberStepperInput
              ariaLabel="Target quantity" min={1} max={1000} step={10} disabled={isRunning}
              value={targetQuantity} onChange={setTargetQuantity} presets={QTY_PRESETS}
            />
          ) : runMode === 'duration' ? (
            <NumberStepperInput
              ariaLabel="Target seconds" min={1} max={60} step={5} disabled={isRunning}
              value={targetDuration} onChange={setTargetDuration} presets={SECS_PRESETS}
            />
          ) : (
            <div className="h-10 sm:h-9 px-3 flex items-center justify-between rounded-md border border-sky-500/40 bg-sky-950/20 text-xs font-mono text-sky-300">
              <span className="inline-flex items-center gap-1.5 truncate">
                <InfinityIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">Newest 1,000</span>
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-300 mb-1.5" title="Default W- for Wordlist. Auto-prepended to wallet labels unless cleared.">
            Source Prefix (W-)
          </label>
          <input
            type="text" disabled={isRunning} value={labelPrefix}
            onChange={(e) => setLabelPrefix(e.target.value)} placeholder="W- (clear to omit)"
            className="w-full h-10 sm:h-9 px-3 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50"
          />
        </div>

        <div className="lg:col-span-1">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Auto-Save</label>
          <button
            type="button" role="switch" aria-checked={autoSave} disabled={isRunning} onClick={() => setAutoSave(!autoSave)}
            className="w-full h-10 sm:h-9 px-2.5 flex items-center justify-between bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 hover:border-slate-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span className="font-medium truncate">{autoSave ? 'ON' : 'OFF'}</span>
            <span className={`w-8 h-4 flex items-center rounded-full p-0.5 transition-colors shrink-0 ${autoSave ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'}`}>
              <span className="w-3 h-3 rounded-full bg-white" />
            </span>
          </button>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Throttle</label>
          <div className="grid grid-cols-3 h-10 sm:h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {(['Low', 'Medium', 'High'] as const).map((t) => (
              <button
                key={t} type="button" disabled={isRunning} onClick={() => setThrottle(t)}
                className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  throttle === t ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="sm:col-span-2 lg:col-span-1">
          <span className="hidden lg:block text-xs font-medium text-transparent select-none mb-1.5" aria-hidden="true">Go</span>
          <button
            type="button" disabled={!isRunning && !canStart} onClick={isRunning ? onStop : onStart}
            className={`w-full h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
              isRunning ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
            }`}
          >
            {isRunning ? <><Square className="w-3.5 h-3.5 fill-current" /><span>Stop</span></> : <><Play className="w-3.5 h-3.5 fill-current" /><span>Start</span></>}
          </button>
        </div>
      </div>
    </div>
  )
}
