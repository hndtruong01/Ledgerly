// lib/wallet-analytics.ts — Cohort intersection engine (Shared by ALL vs 1-of-1 Unique), 40-slot heatmap, and character distribution
import { buildWalletAddressProfile } from '@/lib/wallet-analytics-traits'
import {
  HEX_ALPHABET,
  type AnalyzableWalletInput,
  type CharFrequencyItem,
  type CohortAnalyticsReport,
  type HighlightSpan,
  type NgramLength,
  type PositionalSlotStat,
  type TokenCohortStat,
  type TraitKind,
  type WalletAddressProfile,
} from '@/lib/wallet-analytics-types'

export * from '@/lib/wallet-analytics-types'
export * from '@/lib/wallet-analytics-traits'

const NGRAM_LENGTHS: readonly NgramLength[] = [1, 2, 3, 4]

const collectGlobalNgramsForLength = (
  profiles: WalletAddressProfile[],
  k: NgramLength
): { sharedByAll: TokenCohortStat[]; onlyOneHas: TokenCohortStat[]; topShared: TokenCohortStat[] } => {
  const n = profiles.length
  if (n === 0) return { sharedByAll: [], onlyOneHas: [], topShared: [] }

  const tokenMap = new Map<
    string,
    { ownerIds: string[]; ownerLabels: string[]; spansByWalletId: Record<string, HighlightSpan[]> }
  >()

  for (const p of profiles) {
    const body = p.normalizedBody
    if (body.length < k) continue
    const perWalletSpans = new Map<string, HighlightSpan[]>()
    for (let i = 0; i <= body.length - k; i += 1) {
      const sub = body.slice(i, i + k)
      const list = perWalletSpans.get(sub)
      if (list) {
        if (list.length < 6) list.push({ start: i, end: i + k })
      } else {
        perWalletSpans.set(sub, [{ start: i, end: i + k }])
      }
    }
    for (const [token, spans] of perWalletSpans.entries()) {
      const rec = tokenMap.get(token)
      if (rec) {
        rec.ownerIds.push(p.id)
        rec.ownerLabels.push(p.label)
        rec.spansByWalletId[p.id] = spans
      } else {
        tokenMap.set(token, {
          ownerIds: [p.id],
          ownerLabels: [p.label],
          spansByWalletId: { [p.id]: spans },
        })
      }
    }
  }

  const sharedByAll: TokenCohortStat[] = []
  const onlyOneHas: TokenCohortStat[] = []
  const topShared: TokenCohortStat[] = []

  for (const [token, rec] of tokenMap.entries()) {
    const walletCount = rec.ownerIds.length
    const stat: TokenCohortStat = {
      token,
      displayLabel: token.toUpperCase(),
      length: k,
      isPositional: false,
      positionIndex: null,
      walletCount,
      coverageRatio: walletCount / n,
      ownerWalletIds: rec.ownerIds,
      ownerLabels: rec.ownerLabels,
      spansByWalletId: rec.spansByWalletId,
    }
    if (walletCount === n) sharedByAll.push(stat)
    if (walletCount === 1 && n > 1) onlyOneHas.push(stat)
    if (walletCount >= 2) topShared.push(stat)
  }

  sharedByAll.sort((a, b) => a.token.localeCompare(b.token))
  onlyOneHas.sort((a, b) => a.token.localeCompare(b.token))
  topShared.sort((a, b) => b.walletCount - a.walletCount || a.token.localeCompare(b.token))

  return {
    sharedByAll: sharedByAll.slice(0, 120),
    onlyOneHas: onlyOneHas.slice(0, 160),
    topShared: topShared.slice(0, 60),
  }
}

export const analyzeWalletCohort = (inputs: AnalyzableWalletInput[]): CohortAnalyticsReport => {
  const profiles = inputs.map((item) => buildWalletAddressProfile(item))
  const scopedCount = profiles.length
  const evmProfiles = profiles.filter((p) => p.isEvmHex && p.normalizedBody.length === 40)
  const evmCount = evmProfiles.length
  const nonEvmCount = scopedCount - evmCount

  const sharedByAllByLength: Record<NgramLength, TokenCohortStat[]> = { 1: [], 2: [], 3: [], 4: [] }
  const onlyOneHasByLength: Record<NgramLength, TokenCohortStat[]> = { 1: [], 2: [], 3: [], 4: [] }
  const topSharedByLength: Record<NgramLength, TokenCohortStat[]> = { 1: [], 2: [], 3: [], 4: [] }

  for (const k of NGRAM_LENGTHS) {
    const res = collectGlobalNgramsForLength(profiles, k)
    sharedByAllByLength[k] = res.sharedByAll
    onlyOneHasByLength[k] = res.onlyOneHas
    topSharedByLength[k] = res.topShared
  }

  // Populate each wallet's 1-of-1 unique token badges (prioritizing shortest distinctive tokens 1..3)
  const uniqueTokensByWallet = new Map<string, string[]>()
  for (const k of [1, 2, 3] as const) {
    for (const stat of onlyOneHasByLength[k]) {
      const ownerId = stat.ownerWalletIds[0]
      if (!ownerId) continue
      const arr = uniqueTokensByWallet.get(ownerId) ?? []
      if (arr.length < 8) {
        arr.push(stat.displayLabel)
        uniqueTokensByWallet.set(ownerId, arr)
      }
    }
  }
  for (const p of profiles) {
    const uList = uniqueTokensByWallet.get(p.id) ?? []
    p.uniqueOneOfOneTokens = uList
    if (uList.length > 0) {
      p.specialnessScore = Math.min(100, p.specialnessScore + Math.min(15, uList.length * 3))
    }
  }

  // 40-position heatmap & positional intersection across EVM 40-hex addresses
  const positionalHeatmap: PositionalSlotStat[] = []
  const positionalSharedByAll: TokenCohortStat[] = []
  const positionalOnlyOneHas: TokenCohortStat[] = []

  if (evmCount > 0) {
    for (let pos = 0; pos < 40; pos += 1) {
      const countsByChar: Record<string, number> = {}
      const ownersByChar = new Map<string, { ids: string[]; labels: string[] }>()
      for (const hexCh of HEX_ALPHABET) countsByChar[hexCh] = 0

      for (const ep of evmProfiles) {
        const ch = ep.normalizedBody[pos]
        countsByChar[ch] = (countsByChar[ch] ?? 0) + 1
        const rec = ownersByChar.get(ch)
        if (rec) {
          rec.ids.push(ep.id)
          rec.labels.push(ep.label)
        } else {
          ownersByChar.set(ch, { ids: [ep.id], labels: [ep.label] })
        }
      }

      let dominantChar = '0'
      let dominantCount = -1
      let distinctCharsAtSlot = 0
      for (const hexCh of HEX_ALPHABET) {
        const c = countsByChar[hexCh] ?? 0
        if (c > 0) distinctCharsAtSlot += 1
        if (c > dominantCount) {
          dominantCount = c
          dominantChar = hexCh
        }
      }

      positionalHeatmap.push({
        position: pos,
        countsByChar,
        dominantChar,
        dominantCount,
        dominantRatio: dominantCount / evmCount,
        isUnanimous: dominantCount === evmCount,
        distinctCharsAtSlot,
      })

      for (const [ch, rec] of ownersByChar.entries()) {
        const spansByWalletId: Record<string, HighlightSpan[]> = {}
        for (const wid of rec.ids) spansByWalletId[wid] = [{ start: pos, end: pos + 1 }]
        const stat: TokenCohortStat = {
          token: `pos[${pos}]=${ch}`,
          displayLabel: `#${pos}:${ch.toUpperCase()}`,
          length: 1,
          isPositional: true,
          positionIndex: pos,
          walletCount: rec.ids.length,
          coverageRatio: rec.ids.length / evmCount,
          ownerWalletIds: rec.ids,
          ownerLabels: rec.labels,
          spansByWalletId,
        }
        if (rec.ids.length === evmCount) positionalSharedByAll.push(stat)
        else if (rec.ids.length === 1 && evmCount > 1) positionalOnlyOneHas.push(stat)
      }
    }
  }

  const highestCollisionSlots = [...positionalHeatmap]
    .sort((a, b) => b.dominantCount - a.dominantCount || a.position - b.position)
    .slice(0, 8)

  // Character distribution across hex alphabet (0-9, a-f)
  const totalCharsAnalyzed = profiles.reduce((acc, p) => acc + p.charLength, 0)
  const charDistribution: CharFrequencyItem[] = HEX_ALPHABET.map((ch) => {
    let totalOccurrences = 0
    let walletsContainingCount = 0
    for (const p of profiles) {
      let inWallet = 0
      for (let i = 0; i < p.normalizedBody.length; i += 1) {
        if (p.normalizedBody[i] === ch) inWallet += 1
      }
      totalOccurrences += inWallet
      if (inWallet > 0) walletsContainingCount += 1
    }
    return {
      char: ch,
      isDigit: ch >= '0' && ch <= '9',
      totalOccurrences,
      frequencyRatio: totalCharsAnalyzed > 0 ? totalOccurrences / totalCharsAnalyzed : 0,
      walletsContainingCount,
      walletCoverageRatio: scopedCount > 0 ? walletsContainingCount / scopedCount : 0,
    }
  })

  const missingFromAllHexChars = charDistribution
    .filter((item) => item.walletsContainingCount === 0)
    .map((item) => item.char.toUpperCase())

  const meanEntropy =
    scopedCount > 0
      ? Math.round((profiles.reduce((s, p) => s + p.shannonEntropy, 0) / scopedCount) * 1000) / 1000
      : 0
  const meanDigitRatio =
    scopedCount > 0 ? profiles.reduce((s, p) => s + p.digitRatio, 0) / scopedCount : 0
  const totalLeadingZeroAddresses = profiles.filter((p) => p.leadingZeroNibbles >= 1).length
  const totalCalldataZeroBytes = profiles.reduce((s, p) => s + p.calldataZeroBytes, 0)

  const traitCountsByKind: Record<TraitKind, number> = {
    repeat: 0,
    sequence_asc: 0,
    sequence_desc: 0,
    palindrome: 0,
    mirror_ends: 0,
    same_ends: 0,
    leet_word: 0,
    leading_zeros: 0,
    numeric_heavy: 0,
    alpha_heavy: 0,
  }
  for (const p of profiles) {
    const seenKinds = new Set<TraitKind>()
    for (const t of p.traits) seenKinds.add(t.kind)
    for (const k of seenKinds) traitCountsByKind[k] += 1
  }

  const topSpecialWallet =
    profiles.length > 0
      ? [...profiles].sort((a, b) => b.specialnessScore - a.specialnessScore)[0]
      : null

  return {
    scopedCount,
    evmCount,
    nonEvmCount,
    profiles,
    sharedByAllByLength,
    onlyOneHasByLength,
    topSharedByLength,
    positionalSharedByAll,
    positionalOnlyOneHas: positionalOnlyOneHas.slice(0, 120),
    missingFromAllHexChars,
    charDistribution,
    positionalHeatmap,
    highestCollisionSlots,
    meanEntropy,
    meanDigitRatio,
    totalLeadingZeroAddresses,
    totalCalldataZeroBytes,
    traitCountsByKind,
    topSpecialWallet,
  }
}
