// lib/wallet-analytics-uniqueness.ts — Interactive arbitrary substring uniqueness lookup across scoped wallet cohort (any position vs exact position)
import type { WalletAddressProfile } from '@/lib/wallet-analytics-types'

export interface SubstringUniquenessMatch {
  walletId: string
  label: string
  address: string
  matchPositions: number[]
  matchesExactPosition: boolean
}

export interface SubstringUniquenessResult {
  sourceWalletId: string
  sourceLabel: string
  sourceAddress: string
  startPos: number
  length: number
  endPos: number
  substring: string
  rawSubstring: string
  scopedCohortCount: number
  otherWalletsCount: number
  anyPositionCount: number
  exactPositionCount: number
  anyPositionMatches: SubstringUniquenessMatch[]
  exactPositionMatches: SubstringUniquenessMatch[]
  isUniqueAnywhere: boolean
  isUniqueAtExactPosition: boolean
}

export const computeSubstringUniqueness = (
  sourceProfile: WalletAddressProfile,
  scopedProfiles: readonly WalletAddressProfile[],
  rawStartPos: number,
  rawLength: number
): SubstringUniquenessResult => {
  const body = sourceProfile.normalizedBody
  const rawBody = sourceProfile.rawBody
  const maxPos = Math.max(0, body.length - 1)
  const startPos = Math.max(0, Math.min(maxPos, Math.floor(rawStartPos)))
  const maxLen = Math.max(1, body.length - startPos)
  const length = Math.max(1, Math.min(maxLen, Math.floor(rawLength)))
  const endPos = startPos + length

  const substring = body.slice(startPos, endPos)
  const rawSubstring = rawBody.slice(startPos, endPos)

  const otherProfiles = scopedProfiles.filter((p) => p.id !== sourceProfile.id)
  const anyPositionMatches: SubstringUniquenessMatch[] = []
  const exactPositionMatches: SubstringUniquenessMatch[] = []

  if (substring.length > 0) {
    for (const candidate of otherProfiles) {
      const cBody = candidate.normalizedBody
      if (cBody.length < length) continue

      const matchPositions: number[] = []
      for (let i = 0; i <= cBody.length - length; i += 1) {
        if (cBody.slice(i, i + length) === substring) {
          matchPositions.push(i)
        }
      }

      if (matchPositions.length > 0) {
        const matchesExactPosition = matchPositions.includes(startPos)
        const item: SubstringUniquenessMatch = {
          walletId: candidate.id,
          label: candidate.label,
          address: candidate.address,
          matchPositions,
          matchesExactPosition,
        }
        anyPositionMatches.push(item)
        if (matchesExactPosition) {
          exactPositionMatches.push(item)
        }
      }
    }
  }

  return {
    sourceWalletId: sourceProfile.id,
    sourceLabel: sourceProfile.label,
    sourceAddress: sourceProfile.address,
    startPos,
    length,
    endPos,
    substring,
    rawSubstring,
    scopedCohortCount: scopedProfiles.length,
    otherWalletsCount: otherProfiles.length,
    anyPositionCount: anyPositionMatches.length,
    exactPositionCount: exactPositionMatches.length,
    anyPositionMatches,
    exactPositionMatches,
    isUniqueAnywhere: anyPositionMatches.length === 0,
    isUniqueAtExactPosition: exactPositionMatches.length === 0,
  }
}
