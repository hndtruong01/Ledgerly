// lib/wallet-analytics-traits.ts — Compatibility facade delegating trait detection to canonical @/lib/address-traits
import { detectFromBody } from '@/lib/address-traits/detect'
import type { WalletSpecialTrait } from '@/lib/wallet-analytics-types'

export { buildWalletAddressProfile, computeAddressCharCounts } from '@/lib/wallet-analytics-profile'
export { normalizeAddressParts, computeShannonEntropy, computeHighlightMask } from '@/lib/wallet-analytics-normalize'

export const detectSpecialTraits = (body: string, isHex: boolean): WalletSpecialTrait[] =>
  detectFromBody(body, isHex, { includeComposition: false })
