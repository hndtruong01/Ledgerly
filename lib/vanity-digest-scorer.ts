// lib/vanity-digest-scorer.ts — Indexed Keccak digest near-miss & best-prefix scorer (O(1) byte/nibble buckets for prefix & suffix)
export interface CandidateScoreResult {
  matchedPrefixLen: number; targetLen: number; isNearMiss: boolean
  highlightRange: [number, number]; highlightRanges: Array<[number, number]>
  matchedPatternId?: string; matchedPatternLabel?: string; matchedPatternIndex?: number
}

export interface ScorableCompiledNibblePattern {
  id: string; patternIndex?: number
  raw: { id?: string; mode: string; label: string; customLabel?: string; freeChars?: boolean; caseSensitive?: boolean }
  prefixNibbles: Uint8Array; suffixNibbles: Uint8Array; length: number; fixedNibble: number
}

interface ScorerEntry {
  cp: ScorableCompiledNibblePattern; order: number; tLen: number; startNib: number; endNib: number; dualEnds: boolean
}

interface DigestScorerIndex {
  len: number; prefixByByte: Array<ScorerEntry[] | null>; suffixByByte: Array<ScorerEntry[] | null>
  prefixBestOne: Array<ScorerEntry | null>; suffixBestOne: Array<ScorerEntry | null>
  otherByFirstNib: ScorerEntry[][]; otherByLastNib: ScorerEntry[][]
  alwaysCheck: ScorerEntry[]; zeroFallback: ScorerEntry | null
}

const getNibble = (digest: Uint8Array, nibbleIdx: number): number => {
  const b = digest[12 + (nibbleIdx >> 1)]
  return (nibbleIdx & 1) === 0 ? b >> 4 : b & 0x0f
}

const pickBetterZero = (cur: ScorerEntry | null, cand: ScorerEntry): ScorerEntry =>
  !cur || cand.tLen < cur.tLen || (cand.tLen === cur.tLen && cand.order < cur.order) ? cand : cur

const pushByteEntry = (arr: Array<ScorerEntry[] | null>, key: number, entry: ScorerEntry): void => {
  let list = arr[key]
  if (!list) { list = []; arr[key] = list }
  list.push(entry)
}

const buildDigestScorerIndex = (compiled: ScorableCompiledNibblePattern[]): DigestScorerIndex => {
  const prefixByByte = new Array<ScorerEntry[] | null>(256).fill(null)
  const suffixByByte = new Array<ScorerEntry[] | null>(256).fill(null)
  const prefixBestOne = new Array<ScorerEntry | null>(16).fill(null)
  const suffixBestOne = new Array<ScorerEntry | null>(16).fill(null)
  const otherByFirstNib = Array.from({ length: 16 }, (): ScorerEntry[] => [])
  const otherByLastNib = Array.from({ length: 16 }, (): ScorerEntry[] => [])
  const alwaysCheck: ScorerEntry[] = []
  let zeroFallback: ScorerEntry | null = null

  for (let i = 0; i < compiled.length; i += 1) {
    const cp = compiled[i], mode = cp.raw.mode
    if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !cp.raw.freeChars)) {
      const tLen = cp.prefixNibbles.length + cp.suffixNibbles.length
      if (tLen === 0) continue
      const startNib = cp.prefixNibbles.length > 0 ? cp.prefixNibbles[0] : -1
      const endNib = cp.suffixNibbles.length > 0 ? cp.suffixNibbles[cp.suffixNibbles.length - 1] : -1
      const entry: ScorerEntry = { cp, order: i, tLen, startNib, endNib, dualEnds: true }
      if (startNib >= 0) otherByFirstNib[startNib].push(entry)
      if (endNib >= 0) otherByLastNib[endNib].push(entry)
      zeroFallback = pickBetterZero(zeroFallback, entry)
    } else if (mode === 'suffix') {
      const sNibs = cp.suffixNibbles, tLen = sNibs.length
      if (tLen === 0) continue
      const endNib = sNibs[tLen - 1]
      const entry: ScorerEntry = { cp, order: i, tLen, startNib: -1, endNib, dualEnds: false }
      if (tLen >= 2) pushByteEntry(suffixByByte, (sNibs[tLen - 2] << 4) | endNib, entry)
      suffixBestOne[endNib] = pickBetterZero(suffixBestOne[endNib], entry)
      zeroFallback = pickBetterZero(zeroFallback, entry)
    } else if (mode === 'contains' || ((mode === 'mirror' || mode === 'same-ends') && cp.raw.freeChars)) {
      const tLen = mode === 'contains' ? cp.prefixNibbles.length : (cp.length || 4)
      if (tLen === 0) continue
      const entry: ScorerEntry = { cp, order: i, tLen, startNib: -1, endNib: -1, dualEnds: false }
      alwaysCheck.push(entry)
      zeroFallback = pickBetterZero(zeroFallback, entry)
    } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
      const tLen = cp.length || 4
      const entry: ScorerEntry = { cp, order: i, tLen, startNib: cp.fixedNibble, endNib: -1, dualEnds: false }
      if (cp.fixedNibble >= 0) otherByFirstNib[cp.fixedNibble].push(entry)
      else alwaysCheck.push(entry)
      zeroFallback = pickBetterZero(zeroFallback, entry)
    } else {
      const nibs = cp.prefixNibbles.length > 0 ? cp.prefixNibbles : cp.suffixNibbles, tLen = nibs.length
      if (tLen === 0) continue
      const startNib = nibs[0]
      const entry: ScorerEntry = { cp, order: i, tLen, startNib, endNib: -1, dualEnds: false }
      if (tLen >= 2) pushByteEntry(prefixByByte, (startNib << 4) | nibs[1], entry)
      prefixBestOne[startNib] = pickBetterZero(prefixBestOne[startNib], entry)
      zeroFallback = pickBetterZero(zeroFallback, entry)
    }
  }
  return { len: compiled.length, prefixByByte, suffixByByte, prefixBestOne, suffixBestOne, otherByFirstNib, otherByLastNib, alwaysCheck, zeroFallback }
}

const SCORER_CACHE = new WeakMap<ScorableCompiledNibblePattern[], DigestScorerIndex>()

const evalEntry = (digest: Uint8Array, cp: ScorableCompiledNibblePattern) => {
  const mode = cp.raw.mode
  let m = 0, tLen = 0, rStart = 0, rEnd = 0, altStart = -1, altEnd = -1
  if (mode === 'both' || ((mode === 'mirror' || mode === 'same-ends') && !cp.raw.freeChars)) {
    const pNibs = cp.prefixNibbles, sNibs = cp.suffixNibbles
    tLen = pNibs.length + sNibs.length
    let mp = 0, ms = 0
    while (mp < pNibs.length && getNibble(digest, mp) === pNibs[mp]) mp += 1
    while (ms < sNibs.length && getNibble(digest, 39 - ms) === sNibs[sNibs.length - 1 - ms]) ms += 1
    m = mp + ms
    if (mp >= ms) { rStart = 0; rEnd = mp; if (ms > 0) { altStart = 40 - ms; altEnd = 40 } }
    else { rStart = 40 - ms; rEnd = 40; if (mp > 0) { altStart = 0; altEnd = mp } }
  } else if (mode === 'suffix') {
    const sNibs = cp.suffixNibbles; tLen = sNibs.length
    while (m < tLen && getNibble(digest, 39 - m) === sNibs[tLen - 1 - m]) m += 1
    rStart = 40 - m; rEnd = 40
  } else if (mode === 'contains') {
    const pNibs = cp.prefixNibbles; tLen = pNibs.length
    for (let st = 0; st <= 40 - tLen; st += 1) {
      let cur = 0
      while (cur < tLen && getNibble(digest, st + cur) === pNibs[cur]) cur += 1
      if (cur > m) { m = cur; rStart = st; rEnd = st + cur }
    }
  } else if (mode === 'repeat-start' || mode === 'repeat-anywhere') {
    tLen = cp.length || 4; const first = getNibble(digest, 0)
    if (cp.fixedNibble < 0 || first === cp.fixedNibble) { m = 1; while (m < tLen && getNibble(digest, m) === first) m += 1 }
    rStart = 0; rEnd = m
  } else if ((mode === 'mirror' || mode === 'same-ends') && cp.raw.freeChars) {
    tLen = cp.length || 4
    while (m < tLen && getNibble(digest, m) === getNibble(digest, mode === 'mirror' ? 39 - m : 40 - tLen + m)) m += 1
    rStart = 0; rEnd = m
    if (m > 0) { altStart = mode === 'mirror' ? 40 - m : 40 - tLen; altEnd = mode === 'mirror' ? 40 : 40 - tLen + m }
  } else {
    const nibs = cp.prefixNibbles.length > 0 ? cp.prefixNibbles : cp.suffixNibbles; tLen = nibs.length
    while (m < tLen && getNibble(digest, m) === nibs[m]) m += 1
    rStart = 0; rEnd = m
  }
  return { m, tLen, rStart, rEnd, altStart, altEnd }
}

const formatScorableLabel = (raw: { label: string; customLabel?: string }): string =>
  raw.customLabel?.trim() ? `${raw.customLabel.trim()} (${raw.label})` : raw.label

interface BestScoreState {
  len: number; target: number; start: number; end: number
  altStart: number; altEnd: number; cp: ScorableCompiledNibblePattern | null
  idx: number; order: number
}

export const scoreDigestNibblePrefix = (digest: Uint8Array, compiled: ScorableCompiledNibblePattern[]): CandidateScoreResult => {
  let index = SCORER_CACHE.get(compiled)
  if (!index || index.len !== compiled.length) {
    index = buildDigestScorerIndex(compiled)
    SCORER_CACHE.set(compiled, index)
  }

  const best: BestScoreState = {
    len: -1, target: 4, start: 0, end: 0, altStart: -1, altEnd: -1,
    cp: null, idx: -1, order: Number.MAX_SAFE_INTEGER,
  }
  const consider = (e: ScorerEntry): void => {
    const r = evalEntry(digest, e.cp)
    const better = best.cp === null || r.m > best.len
      || (r.m === best.len && (r.tLen < best.target || (r.tLen === best.target && e.order < best.order)))
    if (better) {
      best.len = r.m; best.target = r.tLen; best.start = r.rStart; best.end = r.rEnd
      best.altStart = r.altStart; best.altEnd = r.altEnd; best.cp = e.cp
      best.idx = e.cp.patternIndex ?? e.order; best.order = e.order
    }
  }

  const byte0 = digest[12], byteLast = digest[31], firstNib = byte0 >> 4, lastNib = byteLast & 0x0f
  const pByteList = index.prefixByByte[byte0], sByteList = index.suffixByByte[byteLast]
  if (pByteList) for (let i = 0; i < pByteList.length; i += 1) consider(pByteList[i])
  if (sByteList) for (let i = 0; i < sByteList.length; i += 1) consider(sByteList[i])
  const oFirst = index.otherByFirstNib[firstNib], oLast = index.otherByLastNib[lastNib]
  for (let i = 0; i < oFirst.length; i += 1) consider(oFirst[i])
  for (let i = 0; i < oLast.length; i += 1) if (!(oLast[i].dualEnds && oLast[i].startNib === firstNib)) consider(oLast[i])
  for (let i = 0; i < index.alwaysCheck.length; i += 1) consider(index.alwaysCheck[i])

  if (best.len < 2) {
    if (index.prefixBestOne[firstNib]) consider(index.prefixBestOne[firstNib])
    if (index.suffixBestOne[lastNib]) consider(index.suffixBestOne[lastNib])
  }
  if (best.cp === null && index.zeroFallback) consider(index.zeroFallback)

  const finalLen = best.len < 0 ? 0 : best.len, bestRange: [number, number] = [best.start, best.end]
  const bestRanges: Array<[number, number]> = []
  if (finalLen > 0) {
    if (best.end > best.start) bestRanges.push(bestRange)
    if (best.altEnd > best.altStart) bestRanges.push([best.altStart, best.altEnd])
  }
  return {
    matchedPrefixLen: finalLen, targetLen: best.target, isNearMiss: best.target >= 2 && finalLen >= best.target - 1,
    highlightRange: bestRange, highlightRanges: bestRanges,
    ...(best.cp ? { matchedPatternId: best.cp.id, matchedPatternLabel: formatScorableLabel(best.cp.raw), matchedPatternIndex: best.idx } : {}),
  }
}
