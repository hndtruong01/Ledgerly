// lib/vanity-runner.ts — Unified dispatcher to run raw-key or seed-12 vanity worker pools with Together and One-by-one modes
import { createVanityWorkerPool, type VanityPoolStatsSnapshot } from '@/lib/vanity-pool'
import { createVanitySeedWorkerPool, type CreateVanitySeedWorkerPoolOptions } from '@/lib/vanity-seed-pool'
import {
  verifyAndFormatMatch,
  type ActiveWorkerPattern,
  type CompiledVanityPattern,
  type VanityCandidateSample,
  type VanityPerPatternCounters,
  type VanityStopMode,
  type VanityStopReason,
} from '@/lib/vanity'
import type { VanityPlanRunMode } from '@/lib/vanity-plan'
import { verifySeedMatchWithViem } from '@/lib/vanity-seed-core'
import { normalizeVanitySeedWordCount, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-worker'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

export interface VanityRunnerProgressStats {
  totalNearMisses: number
  perPatternStats: VanityPerPatternCounters
  bestMatch: VanityCandidateSample | null
  perWorkerSpeeds?: number[]; perWorkerAttempts?: number[]; perWorkerSeedSpeeds?: number[]
  totalSeedsSpeed?: number
}

export interface StartVanityPoolOptions {
  generationMode: 'raw-key' | 'seed-12'
  seedScanMode: VanitySeedScanMode
  seedWordCount?: VanitySeedWordCount
  patterns: CompiledVanityPattern[]
  workerCount: number
  stopMode: VanityStopMode
  targetMatches: number
  targetSeconds: number
  maxRunMinutes: number
  maxAttemptsCap: number
  planRunMode?: VanityPlanRunMode
  dropFulfilledPatterns?: boolean
  spawnWorker: () => Worker
  spawnSeedWorker: () => Worker
  runId: string
  onProgress: (total: number, rate: number, elapsed: number, stats?: VanityRunnerProgressStats) => void
  onSample?: (sample: VanityCandidateSample, workerSpeed: number, stats: VanityRunnerProgressStats, workerIndex?: number) => void
  onMatch: (entry: VanityMatchEntry) => void
  onStopped: (total: number, elapsed: number, reason: VanityStopReason) => void
  onError: (message: string) => void
}

const resolveMatchedSourceMeta = (
  patterns: readonly CompiledVanityPattern[],
  matchedPatternIds?: readonly string[],
): { sourceAddress?: string; patternKind?: string; batchTag?: string } => {
  const matched = matchedPatternIds?.length
    ? patterns.find((p) => matchedPatternIds.includes(p.id))
    : patterns[0]
  if (!matched) return {}
  return {
    ...(matched.sourceAddress ? { sourceAddress: matched.sourceAddress } : {}),
    ...(matched.patternKind ? { patternKind: matched.patternKind } : { patternKind: matched.mode }),
    ...(matched.batchTag ? { batchTag: matched.batchTag } : {}),
  }
}

export const startVanityPool = (options: StartVanityPoolOptions): { stop: () => void } => {
  const {
    generationMode, seedScanMode, seedWordCount, patterns, workerCount, stopMode, targetMatches, targetSeconds,
    maxRunMinutes, maxAttemptsCap, planRunMode = 'together', dropFulfilledPatterns = false,
    spawnWorker, spawnSeedWorker, runId, onProgress, onSample, onMatch, onStopped, onError,
  } = options
  const resolvedWordCount = normalizeVanitySeedWordCount(seedWordCount)

  const queueUnits: ActiveWorkerPattern[][] = []
  if (planRunMode === 'one-by-one' && patterns.length > 1) {
    const seenUnits = new Set<string>()
    for (const p of [...patterns].sort((a, b) => a.oddsOneIn - b.oddsOneIn)) {
      const uKey = p.targetGroupId ? `grp:${p.targetGroupId}` : `pat:${p.id}`
      if (seenUnits.has(uKey)) continue
      seenUnits.add(uKey)
      queueUnits.push(p.targetGroupId ? patterns.filter((x) => x.targetGroupId === p.targetGroupId) : [p])
    }
  }
  const isOneByOne = planRunMode === 'one-by-one' && queueUnits.length > 1
  let queueIndex = 0
  let currentPatternHits = 0
  const initialActive: ActiveWorkerPattern[] = isOneByOne ? queueUnits[0] : patterns
  let poolHandle: { stop: () => void; updatePatterns: (next: ActiveWorkerPattern[]) => void } | null = null

  const getUnitGoal = (unit: readonly ActiveWorkerPattern[]): number =>
    Math.max(1, unit[0]?.targetGroupTargetMatches ?? unit[0]?.targetMatches ?? 1)

  const advanceOneByOneIfSatisfied = (qualified?: boolean): boolean => {
    if (!isOneByOne || qualified === false) return false
    const unit = queueUnits[queueIndex] ?? []
    const goal = getUnitGoal(unit)
    currentPatternHits += 1
    if (currentPatternHits < goal) return false
    queueIndex += 1; currentPatternHits = 0
    if (queueIndex >= queueUnits.length) { poolHandle?.stop(); return true }
    poolHandle?.updatePatterns(queueUnits[queueIndex])
    return false
  }

  if (generationMode === 'seed-12') {
    const seedOptions: CreateVanitySeedWorkerPoolOptions = {
      patterns: initialActive,
      workerCount,
      scanMode: seedScanMode,
      wordCount: resolvedWordCount,
      targetMatches: isOneByOne ? queueUnits.reduce((s, u) => s + getUnitGoal(u), 0) : targetMatches,
      maxRunSeconds: maxRunMinutes * 60,
      maxAttempts: maxAttemptsCap,
      dropFulfilledPatterns: !isOneByOne && dropFulfilledPatterns,
      spawnWorker: spawnSeedWorker,
      onProgress: (total, rate, elapsed, seedsRate, stats) =>
        onProgress(total, rate, elapsed, {
          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats, bestMatch: stats.bestMatch,
          perWorkerSpeeds: stats.perWorkerSpeeds, perWorkerAttempts: stats.perWorkerAttempts, perWorkerSeedSpeeds: stats.perWorkerSeedSpeeds, totalSeedsSpeed: seedsRate,
        }),
      onSample: (sample, workerSpeed, stats, workerIdx) =>
        onSample?.(sample, workerSpeed, {
          totalNearMisses: stats.totalNearMisses, perPatternStats: stats.perPatternStats, bestMatch: stats.bestMatch,
          perWorkerSpeeds: stats.perWorkerSpeeds, perWorkerAttempts: stats.perWorkerAttempts, perWorkerSeedSpeeds: stats.perWorkerSeedSpeeds, totalSeedsSpeed: stats.totalSeedsSpeed,
        }, workerIdx),
      onFound: (hit) => {
        let verified: string
        try { verified = verifySeedMatchWithViem(hit.mnemonic, hit.derivationPath, hit.address) } catch { return }
        const meta = resolveMatchedSourceMeta(patterns, hit.matchedPatternIds)
        const matchedLabels = hit.matchedLabels?.length
          ? hit.matchedLabels
          : hit.matchedPatternIds.map((id) => patterns.find((p) => p.id === id)?.label ?? id)
        const entry: VanityMatchEntry = {
          id: `match-${Date.now()}-${hit.attempts}`, address: verified, matchedPattern: hit.matchedPattern,
          ...(hit.matchedLabel ? { matchedLabel: hit.matchedLabel } : {}),
          ...(hit.matchedPatternIds.length > 0 ? { matchedPatternIds: hit.matchedPatternIds } : {}),
          ...(matchedLabels.length > 0 ? { matchedLabels } : {}),
          highlightRanges: hit.highlightRanges,
          attempts: hit.attempts, elapsedMs: hit.elapsedMs, runId, secretType: 'seed',
          wordCount: hit.seedWordCount ?? resolvedWordCount,
          seedPhrase: hit.mnemonic, derivationPath: hit.derivationPath, accountIndex: hit.accountIndex, ...meta,
          ...(hit.targetGroupId ? { targetGroupId: hit.targetGroupId } : {}),
          ...(hit.targetGroupLabel ? { targetGroupLabel: hit.targetGroupLabel } : {}),
          ...(hit.matchedRuleCount !== undefined ? { matchedRuleCount: hit.matchedRuleCount } : {}),
          ...(hit.totalGroupRules !== undefined ? { totalGroupRules: hit.totalGroupRules } : {}),
          ...(hit.targetQualified !== undefined ? { targetQualified: hit.targetQualified } : {}),
        }
        onMatch(entry)
        advanceOneByOneIfSatisfied(hit.targetQualified)
      },
      onStopped,
      onError,
    }
    poolHandle = createVanitySeedWorkerPool(seedOptions)
    return poolHandle
  }

  poolHandle = createVanityWorkerPool({
    patterns: initialActive,
    workerCount,
    stopMode,
    targetMatches: isOneByOne ? queueUnits.reduce((s, u) => s + getUnitGoal(u), 0) : targetMatches,
    targetSeconds,
    maxRunSeconds: maxRunMinutes * 60,
    maxAttempts: maxAttemptsCap,
    dropFulfilledPatterns: !isOneByOne && dropFulfilledPatterns,
    spawnWorker,
    onProgress,
    onSample,
    onFound: (
      address: string, privateKey: `0x${string}`, matchedPattern: string, highlightRanges: Array<[number, number]>,
      attempts: number, elapsed: number, _stats?: VanityPoolStatsSnapshot, matchedLabel?: string, matchedPatternIds?: string[],
      targetMeta?: { targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean; matchedLabels?: string[] }
    ) => {
      let verified: string
      try { verified = verifyAndFormatMatch(privateKey, address, patterns) } catch { return }
      const meta = resolveMatchedSourceMeta(patterns, matchedPatternIds)
      const resolvedLabels = targetMeta?.matchedLabels?.length
        ? targetMeta.matchedLabels
        : (matchedPatternIds ?? []).map((id) => patterns.find((p) => p.id === id)?.label ?? id)
      const entry: VanityMatchEntry = {
        id: `match-${Date.now()}-${attempts}`, address: verified, privateKey, matchedPattern,
        ...(matchedLabel ? { matchedLabel } : {}),
        ...(matchedPatternIds && matchedPatternIds.length > 0 ? { matchedPatternIds } : {}),
        ...(resolvedLabels.length > 0 ? { matchedLabels: resolvedLabels } : {}),
        highlightRanges, attempts, elapsedMs: elapsed, runId, secretType: 'key', ...meta,
        ...(targetMeta?.targetGroupId ? { targetGroupId: targetMeta.targetGroupId } : {}),
        ...(targetMeta?.targetGroupLabel ? { targetGroupLabel: targetMeta.targetGroupLabel } : {}),
        ...(targetMeta?.matchedRuleCount !== undefined ? { matchedRuleCount: targetMeta.matchedRuleCount } : {}),
        ...(targetMeta?.totalGroupRules !== undefined ? { totalGroupRules: targetMeta.totalGroupRules } : {}),
        ...(targetMeta?.targetQualified !== undefined ? { targetQualified: targetMeta.targetQualified } : {}),
      }
      onMatch(entry)
      advanceOneByOneIfSatisfied(targetMeta?.targetQualified)
    },
    onStopped,
    onError,
  })
  return poolHandle
}
