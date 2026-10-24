// lib/recovery-benchmark.ts — 3-second BIP-39 recovery benchmark, multi-preset derivation matcher, and benchmark-based ETA calculator
import { mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { HDKey, hdKeyToAccount } from 'viem/accounts'
import { DEFAULT_PATH_TEMPLATE, resolvePathFromTemplate } from '@/lib/derive'

export const BENCHMARK_DURATION_MS = 3000

export interface RecoveryBenchmarkResult {
  durationMs: number
  wordCount: 12 | 24
  presetCount: number
  indexCount: number
  candidatesChecked: number
  validChecksums: number
  derivationsExecuted: number
  candidatesPerSec: number
  derivationsPerSec: number
  checksumPassRatePercent: number
  msPerCandidateChecksum: number
  msPerValidSeed: number
  msPerChildDerivation: number
}

export interface MultiPresetMatchResult {
  matched: { address: string; path: string; index: number } | null
  derivationsRun: number
  seedTimeMs: number
  deriveTimeMs: number
}

export const matchTargetAcrossTemplates = (params: {
  mnemonic: string
  targetAddressLower: string
  pathTemplates: string[]
  indexFrom: number
  indexTo: number
  passphrase?: string
}): MultiPresetMatchResult => {
  const templates = params.pathTemplates.length > 0 ? params.pathTemplates : [DEFAULT_PATH_TEMPLATE]
  const start = Math.max(0, Math.min(20, params.indexFrom))
  const end = Math.max(start, Math.min(20, params.indexTo))

  const t0 = performance.now()
  const seed = mnemonicToSeedSync(params.mnemonic, params.passphrase || '')
  const hdKey = HDKey.fromMasterSeed(seed)
  const t1 = performance.now()

  let derivationsRun = 0
  for (const tpl of templates) {
    for (let idx = start; idx <= end; idx += 1) {
      const resolvedPath = resolvePathFromTemplate(tpl, idx)
      const account = hdKeyToAccount(hdKey, { path: resolvedPath as `m/44'/60'/${string}` })
      derivationsRun += 1
      if (account.address.toLowerCase() === params.targetAddressLower) {
        const t2 = performance.now()
        return { matched: { address: account.address, path: resolvedPath, index: idx }, derivationsRun, seedTimeMs: t1 - t0, deriveTimeMs: t2 - t1 }
      }
    }
  }

  const t2 = performance.now()
  return { matched: null, derivationsRun, seedTimeMs: t1 - t0, deriveTimeMs: t2 - t1 }
}

export const runRecoveryBenchmarkSync = (params: {
  wordCount: 12 | 24
  pathTemplates: string[]
  indexFrom: number
  indexTo: number
  passphrase?: string
  durationMs?: number
}): RecoveryBenchmarkResult => {
  const durationTarget = params.durationMs ?? BENCHMARK_DURATION_MS
  const templates = params.pathTemplates.length > 0 ? params.pathTemplates : [DEFAULT_PATH_TEMPLATE]
  const startIdx = Math.max(0, Math.min(20, params.indexFrom))
  const endIdx = Math.max(startIdx, Math.min(20, params.indexTo))
  const indexCount = endIdx - startIdx + 1
  const presetCount = templates.length

  const baseWords: string[] = Array.from({ length: params.wordCount }, (_, i) => (i < params.wordCount - 2 ? 'test' : 'abandon'))
  const unmatchableTarget = '0x000000000000000000000000000000000000dead'

  let candidatesChecked = 0
  let validChecksums = 0
  let derivationsExecuted = 0
  let totalChecksumMs = 0
  let totalSeedMs = 0
  let totalChildDeriveMs = 0

  const startWall = performance.now()
  let cursor = 0

  while (performance.now() - startWall < durationTarget) {
    baseWords[params.wordCount - 2] = wordlist[Math.floor(cursor / 2048) % 2048]
    baseWords[params.wordCount - 1] = wordlist[cursor % 2048]
    cursor += 1

    const candidate = baseWords.join(' ')
    const c0 = performance.now()
    const isValid = validateMnemonic(candidate, wordlist)
    const c1 = performance.now()
    totalChecksumMs += c1 - c0
    candidatesChecked += 1

    if (isValid) {
      validChecksums += 1
      const res = matchTargetAcrossTemplates({
        mnemonic: candidate, targetAddressLower: unmatchableTarget,
        pathTemplates: templates, indexFrom: startIdx, indexTo: endIdx, passphrase: params.passphrase,
      })
      derivationsExecuted += res.derivationsRun
      totalSeedMs += res.seedTimeMs
      totalChildDeriveMs += res.deriveTimeMs
    }
  }

  const elapsedMs = Math.max(1, Math.round(performance.now() - startWall))
  const candidatesPerSec = Number(((candidatesChecked / elapsedMs) * 1000).toFixed(1))
  const derivationsPerSec = Number(((derivationsExecuted / elapsedMs) * 1000).toFixed(1))
  const checksumPassRatePercent = candidatesChecked > 0 ? Number(((validChecksums / candidatesChecked) * 100).toFixed(2)) : 0

  return {
    durationMs: elapsedMs, wordCount: params.wordCount, presetCount, indexCount,
    candidatesChecked, validChecksums, derivationsExecuted,
    candidatesPerSec, derivationsPerSec, checksumPassRatePercent,
    msPerCandidateChecksum: candidatesChecked > 0 ? totalChecksumMs / candidatesChecked : 0.002,
    msPerValidSeed: validChecksums > 0 ? totalSeedMs / validChecksums : 0.35,
    msPerChildDerivation: derivationsExecuted > 0 ? totalChildDeriveMs / derivationsExecuted : 0.12,
  }
}

export const computeBenchmarkEtaSeconds = (params: {
  rawCandidates: number
  estimatedValidChecksums: number
  expectedDerivations: number
  benchmark?: RecoveryBenchmarkResult | null
  liveCandidatesPerSec?: number
}): number => {
  const { rawCandidates, estimatedValidChecksums, expectedDerivations, benchmark, liveCandidatesPerSec } = params
  if (rawCandidates <= 0) return 0
  if (liveCandidatesPerSec && liveCandidatesPerSec > 0) return rawCandidates / liveCandidatesPerSec
  if (benchmark && benchmark.candidatesPerSec > 0) {
    const checksumSec = (rawCandidates * benchmark.msPerCandidateChecksum) / 1000
    const seedSec = (estimatedValidChecksums * benchmark.msPerValidSeed) / 1000
    const deriveSec = (expectedDerivations * benchmark.msPerChildDerivation) / 1000
    return Math.max(0.01, checksumSec + seedSec + deriveSec)
  }
  return Math.max(0.02, rawCandidates / 120000 + expectedDerivations / 1800)
}
