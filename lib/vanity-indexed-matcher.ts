// lib/vanity-indexed-matcher.ts — Length-keyed hash-set matcher for O(distinct lengths) prefix & suffix matching on addresses and digests
import type { CompiledVanityPattern, VanityPatternMatchResult, VanityPerPatternCounters } from '@/lib/vanity-rules'

export type MatchablePattern = Pick<
  CompiledVanityPattern,
  | 'id' | 'mode' | 'encoding' | 'label' | 'customLabel' | 'cleanPrefix' | 'cleanSuffix' | 'length'
  | 'freeChars' | 'caseSensitive' | 'charCounts' | 'charCountComparator' | 'palindromeLengthMode'
  | 'fixedPositions' | 'substrings' | 'sourceAddress' | 'patternKind' | 'batchTag'
  | 'targetGroupId' | 'targetGroupLabel' | 'targetGroupMode' | 'targetGroupMinRules' | 'targetGroupEnforcement' | 'targetGroupTargetMatches'
>

export interface SinglePatternHit {
  label: string
  highlightRanges: Array<[number, number]>
}

export interface IndexedPatternEntry {
  pat: MatchablePattern
  index: number
  id: string
}

export interface LengthBucket {
  length: number
  hexSet: Set<string>
  byHex: Map<string, IndexedPatternEntry[]>
}

export interface IndexedPatternLookup {
  len: number
  allEntries: IndexedPatternEntry[]
  prefixBuckets: LengthBucket[]
  suffixBuckets: LengthBucket[]
  otherEntries: IndexedPatternEntry[]
}

const insertBucketEntry = (map: Map<number, LengthBucket>, hexLower: string, entry: IndexedPatternEntry): void => {
  const len = hexLower.length
  let bucket = map.get(len)
  if (!bucket) {
    bucket = { length: len, hexSet: new Set<string>(), byHex: new Map<string, IndexedPatternEntry[]>() }
    map.set(len, bucket)
  }
  bucket.hexSet.add(hexLower)
  const list = bucket.byHex.get(hexLower)
  if (list) list.push(entry)
  else bucket.byHex.set(hexLower, [entry])
}

export const buildIndexedPatternLookup = (patterns: readonly MatchablePattern[]): IndexedPatternLookup => {
  const prefixMap = new Map<number, LengthBucket>()
  const suffixMap = new Map<number, LengthBucket>()
  const allEntries: IndexedPatternEntry[] = []
  const otherEntries: IndexedPatternEntry[] = []

  for (let i = 0; i < patterns.length; i += 1) {
    const pat = patterns[i]
    const entry: IndexedPatternEntry = { pat, index: i, id: pat.id || `pat-${i}` }
    allEntries.push(entry)

    if (pat.mode === 'prefix') {
      const low = pat.cleanPrefix.toLowerCase()
      if (low.length >= 1 && low.length <= 40) insertBucketEntry(prefixMap, low, entry)
    } else if (pat.mode === 'suffix') {
      const low = pat.cleanSuffix.toLowerCase()
      if (low.length >= 1 && low.length <= 40) insertBucketEntry(suffixMap, low, entry)
    } else {
      otherEntries.push(entry)
    }
  }

  return {
    len: patterns.length,
    allEntries,
    prefixBuckets: Array.from(prefixMap.values()).sort((a, b) => a.length - b.length),
    suffixBuckets: Array.from(suffixMap.values()).sort((a, b) => a.length - b.length),
    otherEntries,
  }
}

const ADDRESS_LOOKUP_CACHE = new WeakMap<readonly MatchablePattern[], IndexedPatternLookup>()

export const getCachedIndexedPatternLookup = (patterns: readonly MatchablePattern[]): IndexedPatternLookup => {
  const cached = ADDRESS_LOOKUP_CACHE.get(patterns)
  if (cached && cached.len === patterns.length) return cached
  const built = buildIndexedPatternLookup(patterns)
  ADDRESS_LOOKUP_CACHE.set(patterns, built)
  return built
}

export const matchIndexedAddressPatterns = (
  addrBodyLower: string,
  lookup: IndexedPatternLookup,
  checkOther: (body: string, pat: MatchablePattern, useLower: boolean) => SinglePatternHit | null,
  getEip55Body?: () => string,
  counters?: VanityPerPatternCounters,
  rawOriginal?: string,
): VanityPatternMatchResult | null => {
  if (counters) {
    for (let i = 0; i < lookup.allEntries.length; i += 1) {
      const id = lookup.allEntries[i].id
      if (!counters[id]) counters[id] = { tested: 0, hits: 0 }
      counters[id].tested += 1
    }
  }

  let cachedEip55: string | null = null
  const fallbackRaw = rawOriginal ?? addrBodyLower
  const readEip55 = (): string => {
    if (cachedEip55 === null) cachedEip55 = getEip55Body ? getEip55Body() : fallbackRaw
    return cachedEip55
  }

  let hits: Array<{ entry: IndexedPatternEntry; hit: SinglePatternHit }> | null = null

  for (let i = 0; i < lookup.prefixBuckets.length; i += 1) {
    const b = lookup.prefixBuckets[i]
    if (addrBodyLower.length < b.length) continue
    const sub = addrBodyLower.slice(0, b.length)
    if (!b.hexSet.has(sub)) continue
    const list = b.byHex.get(sub)
    if (!list) continue
    for (let j = 0; j < list.length; j += 1) {
      const entry = list[j]
      if (entry.pat.caseSensitive && !readEip55().startsWith(entry.pat.cleanPrefix)) continue
      if (!hits) hits = []
      hits.push({ entry, hit: { label: entry.pat.label, highlightRanges: [[0, b.length]] } })
    }
  }

  for (let i = 0; i < lookup.suffixBuckets.length; i += 1) {
    const b = lookup.suffixBuckets[i]
    if (addrBodyLower.length < b.length) continue
    const sub = addrBodyLower.slice(addrBodyLower.length - b.length)
    if (!b.hexSet.has(sub)) continue
    const list = b.byHex.get(sub)
    if (!list) continue
    const rangeStart = Math.max(0, 40 - b.length)
    for (let j = 0; j < list.length; j += 1) {
      const entry = list[j]
      if (entry.pat.caseSensitive && !readEip55().endsWith(entry.pat.cleanSuffix)) continue
      if (!hits) hits = []
      hits.push({ entry, hit: { label: entry.pat.label, highlightRanges: [[rangeStart, 40]] } })
    }
  }

  for (let i = 0; i < lookup.otherEntries.length; i += 1) {
    const entry = lookup.otherEntries[i]
    const pat = entry.pat
    if (pat.encoding === 'base58') {
      const b58Input = rawOriginal ?? addrBodyLower
      const useLower = pat.caseSensitive === false
      const b58Hit = checkOther(b58Input, pat, useLower)
      if (!b58Hit) continue
      if (!hits) hits = []
      hits.push({ entry, hit: b58Hit })
      continue
    }
    const lowerHit = checkOther(addrBodyLower, pat, true)
    if (!lowerHit) continue
    let confirmed = lowerHit
    if (pat.caseSensitive) {
      const caseHit = checkOther(readEip55(), pat, false)
      if (!caseHit) continue
      confirmed = caseHit
    }
    if (!hits) hits = []
    hits.push({ entry, hit: confirmed })
  }

  if (!hits || hits.length === 0) return null
  if (hits.length > 1) hits.sort((a, b) => a.entry.index - b.entry.index)

  let hasCustomLabel = false
  let firstSourceAddress: string | undefined
  let firstPatternKind: string | undefined
  let firstBatchTag: string | undefined
  const matchedPatternIds: string[] = []
  const matchedLabels: string[] = []
  const matchedCustomLabels: string[] = []
  const highlightRanges: Array<[number, number]> = []

  for (let i = 0; i < hits.length; i += 1) {
    const { entry, hit } = hits[i]
    const pat = entry.pat
    if (counters && counters[entry.id]) counters[entry.id].hits += 1
    matchedPatternIds.push(entry.id)
    matchedLabels.push(hit.label)
    if (!firstSourceAddress && pat.sourceAddress) firstSourceAddress = pat.sourceAddress
    if (!firstPatternKind) firstPatternKind = pat.patternKind ?? pat.mode
    if (!firstBatchTag && pat.batchTag) firstBatchTag = pat.batchTag
    const cleanCustom = pat.customLabel?.trim()
    if (cleanCustom) {
      hasCustomLabel = true
      matchedCustomLabels.push(cleanCustom)
    } else {
      matchedCustomLabels.push(hit.label)
    }
    for (const r of hit.highlightRanges) highlightRanges.push(r)
  }

  return {
    label: matchedLabels.join(' + '),
    ...(hasCustomLabel ? { customLabel: matchedCustomLabels.join(' + ') } : {}),
    matchedPatternIds,
    matchedLabels,
    matchedCustomLabels,
    highlightRanges,
    ...(firstSourceAddress ? { sourceAddress: firstSourceAddress } : {}),
    ...(firstPatternKind ? { patternKind: firstPatternKind } : {}),
    ...(firstBatchTag ? { batchTag: firstBatchTag } : {}),
  }
}
