// lib/vanity.ts — Multi-worker secp256k1 batched-affine vanity generator with reusable zero-allocation Keccak-256, byte/nibble mask matching, and viem verification
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { getAddress } from 'viem'
import { privateKeyToAddress } from 'viem/accounts'
import {
  type AffinePoint, BATCH_INVERSION_SIZE, computeAnchorPointForBase, createReusableKeccak256Pub64Hasher,
  generateBaseScalar256, scalarToBytes32, stepAffineBatch256, VANITY_RESEED_INTERVAL, writeFieldElementBytes32,
} from '@/lib/vanity-batch-affine'
import {
  checkDigestIndexed, type CompiledNibblePattern, compileNibblePatterns, digestToAddressLowerBody,
  getCachedDigestLengthIndex, matchDigestAgainstCompiled, scoreDigestNibblePrefix, verifyDigestRulesMatch,
} from '@/lib/vanity-byte-matcher'
import type { DigestLengthIndex } from '@/lib/vanity-digest-index'
import { hasAnyTargetGroup } from '@/lib/vanity-target-matcher'
import {
  computeMultinomialCharCountProbability, parseCharCountSpec, serializeCharCountSpec,
  validateCharCountTargets, verifyAddressCharCounts,
  type VanityCharCountComparator, type VanityCharCountTarget,
} from '@/lib/vanity-char-count'
import { createPatternCounters, matchAddressAgainstRules, scoreCandidatePrefix } from '@/lib/vanity-matcher'
import { checkFixedPositionsMatch, parseFixedPositionsSpec, type FixedPositionMap } from '@/lib/vanity-fixed-positions'
import { checkMultiSubstringAndMatch, resolveMultiAndParts } from '@/lib/vanity-multi-and'
import {
  clampPalindromeOddLength, computePalindromeAnywhereProbability, findPalindromeSubstring,
  validatePalindromeOddLength, verifyAddressPalindrome, type VanityPalindromeLengthMode,
} from '@/lib/vanity-palindrome'
import {
  addPatternToVanityList, compileVanityConfig, CONFIRM_EXPECTED_SECONDS, formatDurationEta, formatProbabilityReadout,
  MAX_ALLOWED_EXPECTED_SECONDS, MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS,
  resolvePatternSource, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type CompiledTargetGroupSummary, type CompiledVanityPattern, type VanityMatchMode, type VanityPatternCounter,
  type VanityPatternInput, type VanityPatternMatchResult, type VanityPatternMode, type VanityPatternSource,
  type VanityPerPatternCounters, type VanitySearchConfigValidation,
  type VanityStopMode, type VanityStopReason, type VanityTargetGroup,
  type VanityTargetGroupEnforcement, type VanityTargetGroupMode,
} from '@/lib/vanity-rules'

export {
  addPatternToVanityList, BATCH_INVERSION_SIZE, clampPalindromeOddLength, compileVanityConfig, computeMultinomialCharCountProbability,
  computePalindromeAnywhereProbability, CONFIRM_EXPECTED_SECONDS, createPatternCounters, findPalindromeSubstring,
  formatDurationEta, formatProbabilityReadout, matchAddressAgainstRules, MAX_ALLOWED_EXPECTED_SECONDS,
  MAX_VANITY_HEX_LENGTH, MAX_VANITY_PATTERN_LABEL_LENGTH, MAX_VANITY_PATTERNS, parseCharCountSpec,
  resolvePatternSource, scoreCandidatePrefix, serializeCharCountSpec, validateCharCountTargets, validatePalindromeOddLength,
  VANITY_RESEED_INTERVAL, verifyAddressCharCounts, verifyAddressPalindrome, WARN_EXPECTED_SECONDS, WARN_VANITY_HEX_LENGTH,
  type CompiledTargetGroupSummary, type CompiledVanityPattern, type FixedPositionMap, type VanityCharCountComparator, type VanityCharCountTarget,
  type VanityMatchMode, type VanityPalindromeLengthMode, type VanityPatternCounter, type VanityPatternInput,
  type VanityPatternMatchResult, type VanityPatternMode, type VanityPatternSource, type VanityPerPatternCounters,
  type VanitySearchConfigValidation, type VanityStopMode, type VanityStopReason, type VanityTargetGroup,
  type VanityTargetGroupEnforcement, type VanityTargetGroupMode,
}

export const MIN_VANITY_WORKERS = 1
export const MAX_VANITY_WORKERS = 8

const ZERO = BigInt(0)
const CURVE_N = secp256k1.CURVE.n
const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

export interface VanityCandidateSample {
  address: string
  matchedPrefixLen: number
  targetLen: number
  isNearMiss: boolean
  highlightRange?: [number, number]
  highlightRanges?: Array<[number, number]>
  matchedPatternId?: string
  matchedPatternLabel?: string
  matchedPatternIndex?: number
  accountIndex?: number
  attempts?: number
}

export type ActiveWorkerPattern = Pick<
  CompiledVanityPattern,
  | 'id' | 'mode' | 'encoding' | 'label' | 'customLabel' | 'cleanPrefix' | 'cleanSuffix' | 'length' | 'freeChars' | 'caseSensitive'
  | 'charCounts' | 'charCountComparator' | 'palindromeLengthMode' | 'targetMatches' | 'fixedPositions' | 'substrings'
  | 'sourceAddress' | 'patternKind' | 'batchTag' | 'targetGroupId' | 'targetGroupLabel' | 'targetGroupMode'
  | 'targetGroupMinRules' | 'targetGroupEnforcement' | 'targetGroupTargetMatches'
>

export type VanityWorkerCommand =
  | { type: 'start'; patterns: ActiveWorkerPattern[] }
  | { type: 'update-patterns'; patterns: ActiveWorkerPattern[] }
  | { type: 'stop' }

export type VanityWorkerEvent =
  | { type: 'progress'; attempts: number; attemptsPerSecond: number; elapsedMs: number; nearMissCount: number; bestMatch: VanityCandidateSample | null; patternStats: VanityPerPatternCounters; sample?: VanityCandidateSample }
  | { type: 'sample'; sample: VanityCandidateSample; workerAttemptsPerSec: number; nearMissCount: number; bestMatch: VanityCandidateSample | null; patternStats: VanityPerPatternCounters }
  | { type: 'found'; address: string; privateKey: `0x${string}`; matchedPattern: string; matchedLabel?: string; matchedPatternIds: string[]; matchedLabels?: string[]; highlightRanges: Array<[number, number]>; attempts: number; elapsedMs: number; nearMissCount: number; bestMatch: VanityCandidateSample | null; patternStats: VanityPerPatternCounters; targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean }
  | { type: 'stopped'; attempts: number; elapsedMs: number; nearMissCount: number; bestMatch: VanityCandidateSample | null; patternStats: VanityPerPatternCounters }
  | { type: 'error'; message: string }

const isPhoneViewport = (): boolean => {
  if (typeof window === 'undefined') return false
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return coarse || window.innerWidth < 640
}

export const clampWorkerCount = (count?: number): number => {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2
  const phone = isPhoneViewport()
  const maxAllowed = phone
    ? Math.max(MIN_VANITY_WORKERS, Math.min(MAX_VANITY_WORKERS, Math.floor(cores) - 2))
    : MAX_VANITY_WORKERS
  const fallback = phone ? Math.min(4, maxAllowed) : Math.max(MIN_VANITY_WORKERS, cores - 1)
  const raw = typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : fallback
  return Math.max(MIN_VANITY_WORKERS, Math.min(maxAllowed, raw))
}

export const getDefaultWorkerCount = (): number => clampWorkerCount()

export const verifyAndFormatMatch = (
  privateKey: `0x${string}`,
  expectedAddressLower: string,
  patterns?: ActiveWorkerPattern[]
): string => {
  const recomputed = privateKeyToAddress(privateKey)
  if (recomputed.toLowerCase() !== expectedAddressLower.toLowerCase()) {
    throw new Error('Address verification mismatch against viem privateKeyToAddress')
  }
  if (patterns && patterns.length > 0) {
    const ruleHit = matchAddressAgainstRules(recomputed.slice(2).toLowerCase(), patterns, () => recomputed.slice(2))
    if (!ruleHit) {
      throw new Error('Recomputed address failed pattern rule verification')
    }
    const charCountPats = patterns.filter((p) => p.mode === 'char-count' && ruleHit.matchedPatternIds.includes(p.id))
    for (const pat of charCountPats) {
      const targets = parseCharCountSpec(pat.cleanPrefix, pat.charCounts, Boolean(pat.caseSensitive))
      const directCheck = verifyAddressCharCounts(recomputed, targets, pat.charCountComparator ?? 'at-least', Boolean(pat.caseSensitive))
      if (!directCheck.matches) throw new Error('Direct character-count verification failed on recomputed address')
    }
    const palindromePats = patterns.filter((p) => p.mode === 'palindrome-anywhere' && ruleHit.matchedPatternIds.includes(p.id))
    for (const pat of palindromePats) {
      const oddLen = clampPalindromeOddLength(pat.length || Number(pat.cleanPrefix) || 7)
      const directPal = verifyAddressPalindrome(recomputed, oddLen, pat.palindromeLengthMode ?? 'exact', Boolean(pat.caseSensitive))
      if (!directPal) throw new Error('Direct palindrome verification failed on recomputed address')
    }
    const fixedPosPats = patterns.filter((p) => p.mode === 'fixed-positions' && ruleHit.matchedPatternIds.includes(p.id))
    for (const pat of fixedPosPats) {
      const posMap = pat.fixedPositions ?? parseFixedPositionsSpec(pat.cleanPrefix)
      const directPos = checkFixedPositionsMatch(recomputed, posMap, Boolean(pat.caseSensitive))
      if (!directPos.matches) throw new Error('Direct fixed-positions verification failed on recomputed address')
    }
    const multiAndPats = patterns.filter((p) => p.mode === 'multi-substring-and' && ruleHit.matchedPatternIds.includes(p.id))
    for (const pat of multiAndPats) {
      const parts = resolveMultiAndParts({
        prefix: pat.cleanPrefix,
        suffix: pat.cleanSuffix,
        substrings: pat.substrings,
        encoding: pat.encoding,
      })
      const directMulti = checkMultiSubstringAndMatch(recomputed, parts.substrings, Boolean(pat.caseSensitive), {
        prefix: parts.cleanPrefix,
        suffix: parts.cleanSuffix,
        encoding: parts.encoding,
      })
      if (!directMulti.matches) throw new Error('Direct multi-substring AND verification failed on recomputed address')
    }
  }
  return recomputed
}

export const createVanityStepper = (onCandidatePublicAddress?: (address: string) => void, initialBaseScalar?: bigint) => {
  let baseScalar = initialBaseScalar && initialBaseScalar > ZERO ? initialBaseScalar % CURVE_N : ZERO
  let anchorPoint: AffinePoint | null = baseScalar > ZERO ? computeAnchorPointForBase(baseScalar, 0) : null
  let stepsSinceReseed = initialBaseScalar && initialBaseScalar > ZERO ? 0 : VANITY_RESEED_INTERVAL
  let cumulativeNearMisses = 0
  let cumulativeBestMatch: VanityCandidateSample | null = null
  const patternCounters: VanityPerPatternCounters = {}
  let cachedPatternsRef: ActiveWorkerPattern[] | null = null
  let cachedCompiled: CompiledNibblePattern[] = []
  let cachedDigestIndex: DigestLengthIndex<CompiledNibblePattern> | null = null

  const denoms = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
  const batchX = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
  const batchY = new Array<bigint>(BATCH_INVERSION_SIZE).fill(ZERO)
  const baseKeyBuf32 = new Uint8Array(32)
  const keccakHasher = createReusableKeccak256Pub64Hasher()
  const pub64 = keccakHasher.inputBuffer64
  let bufIndex = BATCH_INVERSION_SIZE

  const reseed = (): void => {
    baseScalar = generateBaseScalar256()
    stepsSinceReseed = 0
    anchorPoint = computeAnchorPointForBase(baseScalar, 0)
    bufIndex = BATCH_INVERSION_SIZE
  }

  const cloneCounters = (): VanityPerPatternCounters => {
    const out: VanityPerPatternCounters = {}
    for (const [k, v] of Object.entries(patternCounters)) out[k] = { tested: v.tested, hits: v.hits }
    return out
  }

  return {
    getBaseKeyDigestHex: (): string => Array.from(keccak_256(scalarToBytes32(baseScalar, baseKeyBuf32)), (b) => HEX_TABLE[b]).join(''),
    stepBatch: (patterns: ActiveWorkerPattern[], count: number) => {
      if (cachedPatternsRef !== patterns) {
        cachedPatternsRef = patterns
        cachedCompiled = compileNibblePatterns(patterns)
        cachedDigestIndex = hasAnyTargetGroup(patterns) ? null : getCachedDigestLengthIndex(cachedCompiled)
      }
      const matches: Array<{
        address: string; privateKey: `0x${string}`; matchedPattern: string; matchedLabel?: string
        matchedPatternIds: string[]; matchedLabels: string[]; highlightRanges: Array<[number, number]>; stepIndex: number
        targetGroupId?: string; targetGroupLabel?: string; matchedRuleCount?: number; totalGroupRules?: number; targetQualified?: boolean
      }> = []
      let batchSample: VanityCandidateSample | null = null
      let stepsTaken = 0

      for (let i = 0; i < count; i += 1) {
        if (stepsSinceReseed >= VANITY_RESEED_INTERVAL) reseed()
        if (bufIndex >= BATCH_INVERSION_SIZE) {
          anchorPoint = stepAffineBatch256(anchorPoint, denoms, batchX, batchY)
          bufIndex = 0
        }
        const ptIdx = bufIndex++
        const offset = stepsSinceReseed++
        stepsTaken += 1

        writeFieldElementBytes32(pub64, 0, batchX[ptIdx])
        writeFieldElementBytes32(pub64, 32, batchY[ptIdx])
        const digest = keccakHasher.hashInputBufferView()

        if (onCandidatePublicAddress) onCandidatePublicAddress(getAddress(`0x${digestToAddressLowerBody(digest)}`))

        const score = scoreDigestNibblePrefix(digest, cachedCompiled)
        if (score.isNearMiss) cumulativeNearMisses += 1
        if (!cumulativeBestMatch || score.matchedPrefixLen > cumulativeBestMatch.matchedPrefixLen) {
          const bodyHex = digestToAddressLowerBody(digest)
          cumulativeBestMatch = { address: `0x${bodyHex}`, ...score, ...(score.matchedPrefixLen > 0 ? { highlightRange: [2, 2 + score.matchedPrefixLen] } : {}) }
        }
        if (!batchSample || score.matchedPrefixLen > batchSample.matchedPrefixLen) {
          const bodyHex = digestToAddressLowerBody(digest)
          batchSample = { address: `0x${bodyHex}`, ...score, ...(score.matchedPrefixLen > 0 ? { highlightRange: [2, 2 + score.matchedPrefixLen] } : {}) }
        }

        const matched = cachedDigestIndex !== null
          ? (checkDigestIndexed(digest, cachedDigestIndex) ? verifyDigestRulesMatch(digest, patterns, patternCounters) : null)
          : matchDigestAgainstCompiled(digest, cachedCompiled, patterns, patternCounters)
        if (matched) {
          const matchedScalar = (baseScalar + BigInt(offset)) % CURVE_N
          const privateKey = `0x${matchedScalar.toString(16).padStart(64, '0')}` as `0x${string}`
          const verifiedAddress = verifyAndFormatMatch(privateKey, `0x${matched.bodyLower}`, patterns)
          matches.push({
            address: verifiedAddress, privateKey, matchedPattern: matched.hit.label,
            ...(matched.hit.customLabel ? { matchedLabel: matched.hit.customLabel } : {}),
            matchedPatternIds: matched.hit.matchedPatternIds,
            matchedLabels: matched.hit.matchedLabels,
            highlightRanges: matched.hit.highlightRanges, stepIndex: stepsTaken,
            ...(matched.hit.targetGroupId ? { targetGroupId: matched.hit.targetGroupId } : {}),
            ...(matched.hit.targetGroupLabel ? { targetGroupLabel: matched.hit.targetGroupLabel } : {}),
            ...(matched.hit.matchedRuleCount !== undefined ? { matchedRuleCount: matched.hit.matchedRuleCount } : {}),
            ...(matched.hit.totalGroupRules !== undefined ? { totalGroupRules: matched.hit.totalGroupRules } : {}),
            ...(matched.hit.targetQualified !== undefined ? { targetQualified: matched.hit.targetQualified } : {}),
          })
          break
        }
      }

      if (cachedDigestIndex !== null && stepsTaken > 0) {
        for (let k = 0; k < cachedCompiled.length; k += 1) {
          const id = cachedCompiled[k].id
          const entry = patternCounters[id]
          if (entry) entry.tested += stepsTaken
          else patternCounters[id] = { tested: stepsTaken, hits: 0 }
        }
      }

      return { matches, bestSample: batchSample, bestMatchOverall: cumulativeBestMatch, nearMissCount: cumulativeNearMisses, attemptsDone: stepsTaken, patternStats: cloneCounters() }
    },
  }
}
