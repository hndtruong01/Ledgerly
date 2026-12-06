// lib/vanity-digest-index.ts — Length-keyed hash-set digest index for O(distinct lengths) prefix & suffix Keccak matching
export interface DigestPatternItem {
  id: string
  raw: { mode: string }
  prefixNibbles: Uint8Array
  suffixNibbles: Uint8Array
}

export interface DigestLengthIndex<T extends DigestPatternItem> {
  len: number
  maxPrefixLen: number
  prefixSets: Array<Set<number> | null>
  maxSuffixLen: number
  suffixSets: Array<Set<number> | null>
  otherCompiled: T[]
}

export const buildDigestLengthIndex = <T extends DigestPatternItem>(compiled: readonly T[]): DigestLengthIndex<T> => {
  const prefixSets: Array<Set<number> | null> = new Array<Set<number> | null>(13).fill(null)
  const suffixSets: Array<Set<number> | null> = new Array<Set<number> | null>(13).fill(null)
  const otherCompiled: T[] = []
  let maxPrefixLen = 0
  let maxSuffixLen = 0

  for (let i = 0; i < compiled.length; i += 1) {
    const cp = compiled[i]
    if (cp.raw.mode === 'prefix') {
      const len = cp.prefixNibbles.length
      if (len >= 1 && len <= 12) {
        let key = 0
        for (let k = 0; k < len; k += 1) key = key * 16 + cp.prefixNibbles[k]
        let set = prefixSets[len]
        if (!set) {
          set = new Set<number>()
          prefixSets[len] = set
        }
        set.add(key)
        if (len > maxPrefixLen) maxPrefixLen = len
      } else if (len > 12) {
        otherCompiled.push(cp)
      }
    } else if (cp.raw.mode === 'suffix') {
      const len = cp.suffixNibbles.length
      if (len >= 1 && len <= 12) {
        let revKey = 0
        for (let k = 0; k < len; k += 1) revKey = revKey * 16 + cp.suffixNibbles[len - 1 - k]
        let set = suffixSets[len]
        if (!set) {
          set = new Set<number>()
          suffixSets[len] = set
        }
        set.add(revKey)
        if (len > maxSuffixLen) maxSuffixLen = len
      } else if (len > 12) {
        otherCompiled.push(cp)
      }
    } else {
      otherCompiled.push(cp)
    }
  }

  return { len: compiled.length, maxPrefixLen, prefixSets, maxSuffixLen, suffixSets, otherCompiled }
}

export const checkDigestLengthIndex = <T extends DigestPatternItem>(
  digest: Uint8Array,
  index: DigestLengthIndex<T>,
  checkOther: (d: Uint8Array, cp: T) => boolean,
): boolean => {
  if (index.maxPrefixLen > 0) {
    let pVal = 0
    for (let len = 1; len <= index.maxPrefixLen; len += 1) {
      const b = digest[12 + ((len - 1) >> 1)]
      const nib = ((len - 1) & 1) === 0 ? (b >> 4) : (b & 0x0f)
      pVal = pVal * 16 + nib
      const set = index.prefixSets[len]
      if (set !== null && set.has(pVal)) return true
    }
  }
  if (index.maxSuffixLen > 0) {
    let sVal = 0
    for (let len = 1; len <= index.maxSuffixLen; len += 1) {
      const nibIdx = 40 - len
      const b = digest[12 + (nibIdx >> 1)]
      const nib = (nibIdx & 1) === 0 ? (b >> 4) : (b & 0x0f)
      sVal = sVal * 16 + nib
      const set = index.suffixSets[len]
      if (set !== null && set.has(sVal)) return true
    }
  }
  for (let i = 0; i < index.otherCompiled.length; i += 1) {
    if (checkOther(digest, index.otherCompiled[i])) return true
  }
  return false
}
