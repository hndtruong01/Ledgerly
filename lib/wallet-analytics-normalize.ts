// lib/wallet-analytics-normalize.ts — Address normalization, Shannon entropy computation, and token/trait highlight masking
import type { HighlightSpan, TokenCohortStat, TraitKind, WalletAddressProfile } from '@/lib/wallet-analytics-types'

export const normalizeAddressParts = (
  address: string,
  chainFamily?: string
): { prefix: string; rawBody: string; normalizedBody: string; isEvmHex: boolean } => {
  const trimmed = address.trim()
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
    const rawBody = trimmed.slice(2)
    return { prefix: '0x', rawBody, normalizedBody: rawBody.toLowerCase(), isEvmHex: true }
  }
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
    const rawBody = trimmed.slice(2)
    return {
      prefix: '0x',
      rawBody,
      normalizedBody: rawBody.toLowerCase(),
      isEvmHex: chainFamily === 'evm' && rawBody.length === 40,
    }
  }
  return { prefix: '', rawBody: trimmed, normalizedBody: trimmed.toLowerCase(), isEvmHex: false }
}

export const computeShannonEntropy = (body: string): number => {
  const len = body.length
  if (len === 0) return 0
  const counts = new Map<string, number>()
  for (let i = 0; i < len; i += 1) {
    const ch = body[i]
    counts.set(ch, (counts.get(ch) ?? 0) + 1)
  }
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / len
    entropy -= p * Math.log2(p)
  }
  return Math.round(entropy * 1000) / 1000
}

export const computeHighlightMask = (
  profile: WalletAddressProfile,
  activeTokenStat: TokenCohortStat | null,
  activeTraitKind: TraitKind | null,
  activePositionalSlot: { pos: number; char: string } | null
): boolean[] => {
  const len = profile.rawBody.length
  const mask = new Array<boolean>(len).fill(false)
  const spans: HighlightSpan[] = []
  if (activePositionalSlot && profile.normalizedBody[activePositionalSlot.pos] === activePositionalSlot.char) {
    spans.push({ start: activePositionalSlot.pos, end: activePositionalSlot.pos + 1 })
  }
  if (activeTokenStat) spans.push(...(activeTokenStat.spansByWalletId[profile.id] ?? []))
  if (activeTraitKind) {
    for (const t of profile.traits) {
      if (t.kind === activeTraitKind && t.endIndex > t.startIndex) spans.push({ start: t.startIndex, end: t.endIndex })
    }
  }
  if (!activePositionalSlot && !activeTokenStat && !activeTraitKind) {
    for (const t of profile.traits.slice(0, 2)) {
      if (t.endIndex > t.startIndex) spans.push({ start: t.startIndex, end: t.endIndex })
    }
  }
  for (const sp of spans) {
    for (let i = Math.max(0, sp.start); i < Math.min(len, sp.end); i += 1) mask[i] = true
  }
  return mask
}
