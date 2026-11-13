// lib/wordlist-sequential/weak-patterns.ts — Known-weak BIP-39 cursors (2048 all-same-word + 2048 incrementing) deduplicated against Feistel stream
import { total } from './cursor'
import { feistelPermute, feistelUnpermute } from './feistel'
import type { SequentialWordCount, WordlistStreamPhase } from './types'

const ZERO = BigInt(0)
const BASE_2048 = BigInt(2048)
const WORDLIST_COUNT = 2048
const DEFAULT_SEED = 0x6c656467

interface WeakCatalog {
  cursors: readonly bigint[]
  indexByCursor: ReadonlyMap<bigint, number>
}

const catalogCache = new Map<SequentialWordCount, WeakCatalog>()

const computeAllSameWordCursor = (wordIndex: number, prefixLen: number): bigint => {
  let acc = ZERO
  const wBig = BigInt(wordIndex)
  for (let pos = 0; pos < prefixLen; pos += 1) {
    acc = acc * BASE_2048 + wBig
  }
  return acc
}

const computeIncrementingWordCursor = (startWordIndex: number, prefixLen: number): bigint => {
  let acc = ZERO
  for (let pos = 0; pos < prefixLen; pos += 1) {
    const nextIdx = (startWordIndex + pos) % WORDLIST_COUNT
    acc = acc * BASE_2048 + BigInt(nextIdx)
  }
  return acc
}

const buildCatalogForWordCount = (wordCount: SequentialWordCount): WeakCatalog => {
  const existing = catalogCache.get(wordCount)
  if (existing) return existing

  const prefixLen = wordCount - 1
  const list: bigint[] = []
  const indexByCursor = new Map<bigint, number>()

  const pushUnique = (cursor: bigint): void => {
    if (indexByCursor.has(cursor)) return
    indexByCursor.set(cursor, list.length)
    list.push(cursor)
  }

  for (let w = 0; w < WORDLIST_COUNT; w += 1) {
    pushUnique(computeAllSameWordCursor(w, prefixLen))
  }
  for (let w = 0; w < WORDLIST_COUNT; w += 1) {
    pushUnique(computeIncrementingWordCursor(w, prefixLen))
  }

  const built: WeakCatalog = { cursors: list, indexByCursor }
  catalogCache.set(wordCount, built)
  return built
}

export const getKnownWeakCursors = (wordCount: SequentialWordCount = 12): readonly bigint[] =>
  buildCatalogForWordCount(wordCount).cursors

export const getKnownWeakCount = (wordCount: SequentialWordCount = 12): number =>
  buildCatalogForWordCount(wordCount).cursors.length

export const isKnownWeakCursor = (cursor: bigint, wordCount: SequentialWordCount = 12): boolean =>
  buildCatalogForWordCount(wordCount).indexByCursor.has(cursor)

export interface PermutedStreamOptions {
  rangeStart?: bigint
  rangeEnd?: bigint
  seed?: number
  weakOffsetsOverride?: readonly bigint[]
}

interface ResolvedStreamContext {
  rangeStart: bigint
  rangeTotal: bigint
  seed: number
  weakOffsets: readonly bigint[]
  weakOffsetMap: ReadonlyMap<bigint, number>
}

const resolveStreamContext = (
  wordCount: SequentialWordCount,
  options?: PermutedStreamOptions,
): ResolvedStreamContext => {
  const fullTotal = total(wordCount)
  const rangeStart = options?.rangeStart ?? ZERO
  const rangeEnd = options?.rangeEnd ?? fullTotal
  if (rangeEnd <= rangeStart) {
    throw new RangeError('Invalid stream range: rangeEnd must be greater than rangeStart')
  }
  const rangeTotal = rangeEnd - rangeStart
  const seed = options?.seed ?? DEFAULT_SEED

  if (options?.weakOffsetsOverride) {
    const clean: bigint[] = []
    const map = new Map<bigint, number>()
    for (const off of options.weakOffsetsOverride) {
      if (off >= ZERO && off < rangeTotal && !map.has(off)) {
        map.set(off, clean.length)
        clean.push(off)
      }
    }
    return { rangeStart, rangeTotal, seed, weakOffsets: clean, weakOffsetMap: map }
  }

  const catalog = buildCatalogForWordCount(wordCount)
  if (rangeStart === ZERO && rangeEnd === fullTotal) {
    return {
      rangeStart,
      rangeTotal,
      seed,
      weakOffsets: catalog.cursors,
      weakOffsetMap: catalog.indexByCursor,
    }
  }

  const localOffsets: bigint[] = []
  const localMap = new Map<bigint, number>()
  for (const c of catalog.cursors) {
    if (c >= rangeStart && c < rangeEnd) {
      const off = c - rangeStart
      if (!localMap.has(off)) {
        localMap.set(off, localOffsets.length)
        localOffsets.push(off)
      }
    }
  }
  return { rangeStart, rangeTotal, seed, weakOffsets: localOffsets, weakOffsetMap: localMap }
}

/**
 * Bijective mapping from visitIndex in [0, rangeTotal) to cursor in [rangeStart, rangeEnd).
 * Visits known-weak mnemonics first (phase = 'weak'), then walks the Feistel permutation
 * deduplicated via cycle-replacement so known-weak cursors are never emitted twice.
 */
export const visitIndexToCursor = (
  visitIndex: bigint,
  wordCount: SequentialWordCount = 12,
  options?: PermutedStreamOptions,
): { cursor: bigint; phase: WordlistStreamPhase } => {
  const ctx = resolveStreamContext(wordCount, options)
  if (visitIndex < ZERO || visitIndex >= ctx.rangeTotal) {
    throw new RangeError('visitIndex out of range [0, rangeTotal)')
  }
  const weakCountBig = BigInt(ctx.weakOffsets.length)
  if (visitIndex < weakCountBig) {
    const offset = ctx.weakOffsets[Number(visitIndex)]
    return { cursor: ctx.rangeStart + offset, phase: 'weak' }
  }

  let candidateOffset = feistelPermute(visitIndex, ctx.rangeTotal, ctx.seed)
  while (ctx.weakOffsetMap.has(candidateOffset)) {
    const weakIdx = ctx.weakOffsetMap.get(candidateOffset)
    if (weakIdx === undefined) break
    candidateOffset = feistelPermute(BigInt(weakIdx), ctx.rangeTotal, ctx.seed)
  }
  return { cursor: ctx.rangeStart + candidateOffset, phase: 'main' }
}

/**
 * Exact inverse of visitIndexToCursor: maps any cursor in [rangeStart, rangeEnd) back to its visitIndex and phase.
 */
export const cursorToVisitIndex = (
  cursor: bigint,
  wordCount: SequentialWordCount = 12,
  options?: PermutedStreamOptions,
): { visitIndex: bigint; phase: WordlistStreamPhase } => {
  const ctx = resolveStreamContext(wordCount, options)
  const localOffset = cursor - ctx.rangeStart
  if (localOffset < ZERO || localOffset >= ctx.rangeTotal) {
    throw new RangeError('cursor out of range [rangeStart, rangeEnd)')
  }
  const directWeakIdx = ctx.weakOffsetMap.get(localOffset)
  if (directWeakIdx !== undefined) {
    return { visitIndex: BigInt(directWeakIdx), phase: 'weak' }
  }

  const weakCountBig = BigInt(ctx.weakOffsets.length)
  let visitIdx = feistelUnpermute(localOffset, ctx.rangeTotal, ctx.seed)
  while (visitIdx < weakCountBig) {
    const displacedWeakOffset = ctx.weakOffsets[Number(visitIdx)]
    visitIdx = feistelUnpermute(displacedWeakOffset, ctx.rangeTotal, ctx.seed)
  }
  return { visitIndex: visitIdx, phase: 'main' }
}
