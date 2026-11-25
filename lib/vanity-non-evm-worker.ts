// lib/vanity-non-evm-worker.ts — Dedicated Web Worker for parallel non-EVM (BTC/SOL/TRX/SUI/APT) raw-key and 12-word seed Vanity search & benchmarking
import { generate } from '@/lib/bip39'
import { SEED_CONCURRENCY } from '@/lib/fast-bip39-seed'
import {
  deriveBase58CandidateFromBytes,
  matchBase58Address,
  type Base58PlacementMode,
  type Base58VanityChain,
  type NonEvmSecretMode,
} from '@/lib/vanity-base58'
import { deriveNonEvmSeedBatch } from '@/lib/vanity-non-evm-seed'

export type NonEvmWorkerCommand =
  | {
      type: 'benchmark'
      chain: Base58VanityChain
      secretMode: NonEvmSecretMode
      durationMs: number
    }
  | {
      type: 'search'
      chain: Base58VanityChain
      secretMode: NonEvmSecretMode
      mode: Base58PlacementMode
      effectivePattern: string
      caseSensitive: boolean
    }
  | { type: 'stop' }

export type NonEvmWorkerEvent =
  | { type: 'benchmark-result'; attempts: number; elapsedMs: number }
  | { type: 'progress'; attempts: number; elapsedMs: number }
  | {
      type: 'match'
      address: string
      secretHex: string
      secretFormatted: string
      secretMode: NonEvmSecretMode
      derivationPath?: string
      attempts: number
      elapsedMs: number
    }
  | { type: 'error'; message: string }

let activeRunId = 0
let running = false

const emit = (ev: NonEvmWorkerEvent): void => {
  globalThis.postMessage(ev)
}

const runBenchmark = async (
  runId: number,
  chain: Base58VanityChain,
  secretMode: NonEvmSecretMode,
  durationMs: number
): Promise<void> => {
  const start = performance.now()
  let attempts = 0
  if (secretMode === 'seed-12') {
    while (running && runId === activeRunId && performance.now() - start < durationMs) {
      const phrases: string[] = new Array(SEED_CONCURRENCY)
      for (let i = 0; i < SEED_CONCURRENCY; i += 1) phrases[i] = generate(12)
      await deriveNonEvmSeedBatch(phrases, chain)
      attempts += SEED_CONCURRENCY
    }
  } else {
    const buf = new Uint8Array(32)
    while (running && runId === activeRunId && performance.now() - start < durationMs) {
      crypto.getRandomValues(buf)
      deriveBase58CandidateFromBytes(buf, chain)
      attempts += 1
    }
  }
  if (running && runId === activeRunId) {
    emit({ type: 'benchmark-result', attempts, elapsedMs: Math.max(1, Math.round(performance.now() - start)) })
  }
}

const runSearch = async (
  runId: number,
  cmd: Extract<NonEvmWorkerCommand, { type: 'search' }>
): Promise<void> => {
  const start = performance.now()
  let attempts = 0
  let lastReport = start
  const buf = new Uint8Array(32)

  while (running && runId === activeRunId) {
    if (cmd.secretMode === 'seed-12') {
      const phrases: string[] = new Array(SEED_CONCURRENCY)
      for (let i = 0; i < SEED_CONCURRENCY; i += 1) phrases[i] = generate(12)
      const batch = await deriveNonEvmSeedBatch(phrases, cmd.chain)
      if (!running || runId !== activeRunId) return
      for (let i = 0; i < batch.length; i += 1) {
        attempts += 1
        const item = batch[i]
        const hit = matchBase58Address({
          address: item.address, chain: cmd.chain, mode: cmd.mode,
          effectivePattern: cmd.effectivePattern, caseSensitive: cmd.caseSensitive,
        })
        if (hit) {
          running = false
          emit({
            type: 'match', address: item.address, secretHex: '', secretFormatted: item.mnemonic,
            secretMode: 'seed-12', derivationPath: item.derivationPath,
            attempts, elapsedMs: Math.max(1, Math.round(performance.now() - start)),
          })
          return
        }
      }
    } else {
      const sliceStart = performance.now()
      while (running && runId === activeRunId && performance.now() - sliceStart < 25) {
        crypto.getRandomValues(buf)
        const cand = deriveBase58CandidateFromBytes(buf, cmd.chain)
        attempts += 1
        const hit = matchBase58Address({
          address: cand.address, chain: cmd.chain, mode: cmd.mode,
          effectivePattern: cmd.effectivePattern, caseSensitive: cmd.caseSensitive,
        })
        if (hit) {
          running = false
          emit({
            type: 'match', address: cand.address, secretHex: cand.secretHex,
            secretFormatted: cand.secretFormatted, secretMode: 'raw-key',
            attempts, elapsedMs: Math.max(1, Math.round(performance.now() - start)),
          })
          return
        }
      }
    }

    const now = performance.now()
    if (now - lastReport >= 150) {
      lastReport = now
      emit({ type: 'progress', attempts, elapsedMs: Math.max(1, Math.round(now - start)) })
    }
    await new Promise((r) => setTimeout(r, 0))
  }
}

globalThis.onmessage = (e: MessageEvent<NonEvmWorkerCommand>): void => {
  const cmd = e.data
  if (cmd.type === 'stop') {
    activeRunId += 1
    running = false
    return
  }
  activeRunId += 1
  const myId = activeRunId
  running = true
  const task = cmd.type === 'benchmark'
    ? runBenchmark(myId, cmd.chain, cmd.secretMode, Math.max(120, Math.min(2000, cmd.durationMs)))
    : runSearch(myId, cmd)
  void task.catch((err: unknown) => {
    if (myId === activeRunId) {
      running = false
      emit({ type: 'error', message: err instanceof Error ? err.message : 'Non-EVM worker error' })
    }
  })
}
