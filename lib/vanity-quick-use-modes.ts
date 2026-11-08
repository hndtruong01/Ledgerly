// lib/vanity-quick-use-modes.ts — Derives Quick-Use Vanity candidates across all 12 Vanity pattern modes for any wallet address
import { serializeFixedPositionsSpec, type FixedPositionMap } from '@/lib/vanity-fixed-positions'
import { findPalindromeSubstring } from '@/lib/vanity-palindrome'
import { computeAddressCharCounts, deriveCharCountPattern, deriveDefaultCharCountTargets, type DerivedTraitPattern } from '@/lib/vanity-quick-use'
import type { VanityPatternInput, VanityPatternMode } from '@/lib/vanity-rules'
import { detectSpecialTraits, normalizeAddressParts, type WalletSpecialTrait } from '@/lib/wallet-analytics'

export interface QuickUseModeMeta { value: VanityPatternMode; label: string; badge: string }

export const QUICK_USE_VANITY_MODES: ReadonlyArray<QuickUseModeMeta> = [
  { value: 'prefix', label: 'Prefix (0x…)', badge: 'PREFIX' },
  { value: 'suffix', label: 'Suffix (…end)', badge: 'SUFFIX' },
  { value: 'both', label: 'Prefix + Suffix', badge: 'PREFIX + SUFFIX' },
  { value: 'contains', label: 'Contains anywhere', badge: 'CONTAINS' },
  { value: 'multi-substring-and', label: 'Multi-substring AND (all present)', badge: 'MULTI-AND' },
  { value: 'fixed-positions', label: 'Fixed positions (specific slots)', badge: 'FIXED SLOTS' },
  { value: 'char-count', label: 'Character count (any position)', badge: 'CHAR COUNT' },
  { value: 'palindrome-anywhere', label: 'Palindrome substring (anywhere)', badge: 'PALINDROME' },
  { value: 'repeat-start', label: 'Repeated run (at start)', badge: 'REPEAT START' },
  { value: 'repeat-anywhere', label: 'Repeated run (anywhere)', badge: 'REPEAT ANY' },
  { value: 'mirror', label: 'Mirror (reversed prefix)', badge: 'MIRROR' },
  { value: 'same-ends', label: 'Same prefix & suffix', badge: 'SAME ENDS' },
]

export interface QuickUseVanityCandidate {
  id: string
  mode: VanityPatternMode
  modeLabel: string
  badge: string
  title: string
  description: string
  isAddressMatch: boolean
  isSpecialTrait: boolean
  rarityOneIn: number
  pattern: VanityPatternInput
}

const getModeMeta = (mode: VanityPatternMode): QuickUseModeMeta =>
  QUICK_USE_VANITY_MODES.find((m) => m.value === mode) ?? QUICK_USE_VANITY_MODES[0]

const traitToCandidate = (t: WalletSpecialTrait, idx: number): QuickUseVanityCandidate | null => {
  const hexText = t.matchedText.replace(/[^0-9a-fA-F]/g, '').toLowerCase()
  if (t.kind === 'leading_zeros' && t.startIndex === 0 && hexText.length >= 1) {
    const m = getModeMeta('prefix'), p = '0'.repeat(Math.min(12, hexText.length))
    return {
      id: `trait-${idx}-prefix`, mode: 'prefix', modeLabel: m.label, badge: m.badge,
      title: `${hexText.length} Leading Zero Nibble${hexText.length === 1 ? '' : 's'} (0x${p})`,
      description: t.description, isAddressMatch: true, isSpecialTrait: true, rarityOneIn: t.probabilityOneIn,
      pattern: { id: `quick-prefix-${idx}`, mode: 'prefix', prefix: p, suffix: '', label: `${p.length} leading zeros`, labelAuto: true },
    }
  }
  if (t.kind === 'leet_word' || t.kind === 'sequence_asc' || t.kind === 'sequence_desc' || t.kind === 'alternating') {
    if (!hexText) return null
    const mode: VanityPatternMode = t.startIndex === 0 ? 'prefix' : t.endIndex >= 38 ? 'suffix' : 'contains'
    const m = getModeMeta(mode), clip = hexText.slice(0, 12)
    return {
      id: `trait-${idx}-${mode}`, mode, modeLabel: m.label, badge: m.badge,
      title: t.kind === 'leet_word' ? `Hex Word: ${t.label}` : t.label,
      description: t.description, isAddressMatch: true, isSpecialTrait: true, rarityOneIn: t.probabilityOneIn,
      pattern: { id: `quick-${mode}-${idx}`, mode, prefix: mode === 'suffix' ? '' : clip, suffix: mode === 'suffix' ? clip : '', label: t.label.slice(0, 30), labelAuto: true },
    }
  }
  if (t.kind === 'palindrome') {
    const len = t.matchedText.length % 2 === 0 ? Math.max(3, t.matchedText.length - 1) : Math.max(3, t.matchedText.length)
    const m = getModeMeta('palindrome-anywhere')
    return {
      id: `trait-${idx}-pal`, mode: 'palindrome-anywhere', modeLabel: m.label, badge: m.badge,
      title: `Palindrome '${t.matchedText.toUpperCase()}' (${len} chars)`,
      description: t.description, isAddressMatch: true, isSpecialTrait: true, rarityOneIn: t.probabilityOneIn,
      pattern: { id: `quick-pal-${idx}`, mode: 'palindrome-anywhere', prefix: String(len), suffix: '', length: len, freeChars: true, palindromeLengthMode: 'min', label: `Palindrome (${len} chars)`, labelAuto: true },
    }
  }
  if (t.kind === 'mirror_ends' || t.kind === 'same_ends') {
    const mode: VanityPatternMode = t.kind === 'mirror_ends' ? 'mirror' : 'same-ends'
    const m = getModeMeta(mode), pre = hexText.slice(0, Math.max(2, Math.min(8, t.endIndex - t.startIndex)))
    return {
      id: `trait-${idx}-${mode}`, mode, modeLabel: m.label, badge: m.badge,
      title: t.label, description: t.description, isAddressMatch: true, isSpecialTrait: true, rarityOneIn: t.probabilityOneIn,
      pattern: { id: `quick-${mode}-${idx}`, mode, prefix: pre, suffix: '', length: pre.length, freeChars: false, label: t.label.slice(0, 30), labelAuto: true },
    }
  }
  if (t.kind === 'repeat' && hexText.length >= 3) {
    const mode: VanityPatternMode = t.startIndex === 0 ? 'repeat-start' : 'repeat-anywhere'
    const m = getModeMeta(mode), ch = hexText[0] ?? '0', runLen = Math.max(3, Math.min(8, hexText.length))
    return {
      id: `trait-${idx}-${mode}`, mode, modeLabel: m.label, badge: m.badge,
      title: `Repeating Run (${runLen}× '${ch.toUpperCase()}')`,
      description: t.description, isAddressMatch: true, isSpecialTrait: true, rarityOneIn: t.probabilityOneIn,
      pattern: { id: `quick-${mode}-${idx}`, mode, prefix: ch, suffix: '', length: runLen, label: `Repeat ${runLen}× '${ch}'`, labelAuto: true },
    }
  }
  return null
}

export const deriveAllVanityQuickUseCandidates = (address: string): QuickUseVanityCandidate[] => {
  const { normalizedBody, isEvmHex } = normalizeAddressParts(address, 'evm')
  const body = normalizedBody.replace(/[^0-9a-f]/gi, '').toLowerCase()
  if (body.length < 8) return []

  const traits = detectSpecialTraits(body, isEvmHex)
  const list: QuickUseVanityCandidate[] = []
  for (let i = 0; i < traits.length; i += 1) {
    const cand = traitToCandidate(traits[i], i)
    if (cand && !list.some((x) => x.mode === cand.mode && x.pattern.prefix === cand.pattern.prefix && x.pattern.suffix === cand.pattern.suffix)) {
      list.push(cand)
    }
  }
  list.sort((a, b) => b.rarityOneIn - a.rarityOneIn)

  const topHexTrait = traits.find((t) => /^[0-9a-f]{3,8}$/i.test(t.matchedText))
  if (topHexTrait) {
    const fpMap: FixedPositionMap = {}, slice = topHexTrait.matchedText.toLowerCase().slice(0, 6)
    for (let k = 0; k < slice.length; k += 1) fpMap[topHexTrait.startIndex + k] = slice[k]
    const spec = serializeFixedPositionsSpec(fpMap), m = getModeMeta('fixed-positions')
    list.push({
      id: 'trait-fixed-slots', mode: 'fixed-positions', modeLabel: m.label, badge: m.badge,
      title: `Fixed Slots [${topHexTrait.startIndex}..${topHexTrait.startIndex + slice.length - 1}] = '${slice.toUpperCase()}'`,
      description: `Pins exact positions ${topHexTrait.startIndex}..${topHexTrait.startIndex + slice.length - 1} from ${topHexTrait.label}`,
      isAddressMatch: true, isSpecialTrait: true, rarityOneIn: Math.pow(16, slice.length),
      pattern: { id: 'quick-fixed-trait', mode: 'fixed-positions', prefix: spec, suffix: '', fixedPositions: fpMap, label: `Slots ${topHexTrait.startIndex}..${topHexTrait.startIndex + slice.length - 1}`, labelAuto: true },
    })
  }

  const hexTraits = traits.map((t) => t.matchedText.toLowerCase()).filter((s) => /^[0-9a-f]{2,6}$/.test(s))
  const uniqueSubs = Array.from(new Set(hexTraits.length >= 2 ? hexTraits.slice(0, 2) : topHexTrait ? [body.slice(0, 3), topHexTrait.matchedText.toLowerCase().slice(0, 4)] : [body.slice(0, 3), body.slice(-3)]))
  if (uniqueSubs.length >= 2) {
    const m = getModeMeta('multi-substring-and'), joined = uniqueSubs.join('+')
    list.push({
      id: 'cand-multi-and', mode: 'multi-substring-and', modeLabel: m.label, badge: m.badge,
      title: `Multi-Substring AND (${uniqueSubs.map((s) => `'${s.toUpperCase()}'`).join(' & ')})`,
      description: `Matches addresses containing all ${uniqueSubs.length} substrings simultaneously`,
      isAddressMatch: true, isSpecialTrait: hexTraits.length >= 2, rarityOneIn: 4096,
      pattern: { id: 'quick-multi-and', mode: 'multi-substring-and', prefix: joined, suffix: '', substrings: uniqueSubs, label: `AND ${joined}`.slice(0, 30), labelAuto: true },
    })
  }

  const pre4 = body.slice(0, 4), suf4 = body.slice(-4), pre3 = body.slice(0, 3), suf3 = body.slice(-3), mid4 = body.slice(18, 22)
  if (!list.some((x) => x.mode === 'prefix')) {
    const m = getModeMeta('prefix')
    list.push({ id: 'cand-prefix', mode: 'prefix', modeLabel: m.label, badge: m.badge, title: `Prefix 0x${pre4.toUpperCase()}`, description: `First 4 hex characters at pos 0..3`, isAddressMatch: true, isSpecialTrait: false, rarityOneIn: 65536, pattern: { id: 'quick-prefix', mode: 'prefix', prefix: pre4, suffix: '', label: `Prefix 0x${pre4}`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'suffix')) {
    const m = getModeMeta('suffix')
    list.push({ id: 'cand-suffix', mode: 'suffix', modeLabel: m.label, badge: m.badge, title: `Suffix …${suf4.toUpperCase()}`, description: `Last 4 hex characters at pos ${body.length - 4}..${body.length - 1}`, isAddressMatch: true, isSpecialTrait: false, rarityOneIn: 65536, pattern: { id: 'quick-suffix', mode: 'suffix', prefix: '', suffix: suf4, label: `Suffix …${suf4}`, labelAuto: true } })
  }
  const mBoth = getModeMeta('both')
  list.push({ id: 'cand-both', mode: 'both', modeLabel: mBoth.label, badge: mBoth.badge, title: `Prefix + Suffix 0x${pre3.toUpperCase()}…${suf3.toUpperCase()}`, description: `Start '0x${pre3}' and end '…${suf3}' (6 total hex chars)`, isAddressMatch: true, isSpecialTrait: false, rarityOneIn: 16777216, pattern: { id: 'quick-both', mode: 'both', prefix: pre3, suffix: suf3, label: `0x${pre3}…${suf3}`, labelAuto: true } })
  if (!list.some((x) => x.mode === 'contains')) {
    const m = getModeMeta('contains')
    list.push({ id: 'cand-contains', mode: 'contains', modeLabel: m.label, badge: m.badge, title: `Contains '${mid4.toUpperCase()}'`, description: `Interior 4-char slice from pos 18..21`, isAddressMatch: true, isSpecialTrait: false, rarityOneIn: 1771, pattern: { id: 'quick-contains', mode: 'contains', prefix: mid4, suffix: '', label: `Contains ${mid4}`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'fixed-positions')) {
    const fp: FixedPositionMap = { 0: body[0], 1: body[1], [body.length - 2]: body[body.length - 2], [body.length - 1]: body[body.length - 1] }, spec = serializeFixedPositionsSpec(fp), m = getModeMeta('fixed-positions')
    list.push({ id: 'cand-fixed', mode: 'fixed-positions', modeLabel: m.label, badge: m.badge, title: `Fixed Bookend Slots (${spec})`, description: `Pins first 2 and last 2 slot positions of this address`, isAddressMatch: true, isSpecialTrait: false, rarityOneIn: 65536, pattern: { id: 'quick-fixed', mode: 'fixed-positions', prefix: spec, suffix: '', fixedPositions: fp, label: `Fixed 4 slots`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'palindrome-anywhere')) {
    const pal = findPalindromeSubstring(body, 3, 'min'), m = getModeMeta('palindrome-anywhere'), oddLen = Math.max(5, pal ? pal.length : 5)
    list.push({ id: 'cand-pal', mode: 'palindrome-anywhere', modeLabel: m.label, badge: m.badge, title: pal ? `Palindrome '${pal.substring.toUpperCase()}' (${pal.length} chars)` : `Palindrome Substring (≥5 chars)`, description: pal ? `Found '${pal.substring}' at pos ${pal.start}..${pal.end - 1} (searches ≥${oddLen} chars)` : `Search for symmetric odd-length ≥5 palindrome anywhere`, isAddressMatch: Boolean(pal), isSpecialTrait: Boolean(pal && pal.length >= 5), rarityOneIn: 256, pattern: { id: 'quick-pal', mode: 'palindrome-anywhere', prefix: String(oddLen), suffix: '', length: oddLen, freeChars: true, palindromeLengthMode: 'min', label: `Palindrome ≥${oddLen}`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'repeat-start')) {
    let lead = 1; while (lead < body.length && body[lead] === body[0]) lead += 1
    const len = Math.max(4, Math.min(8, lead)), m = getModeMeta('repeat-start')
    list.push({ id: 'cand-rep-start', mode: 'repeat-start', modeLabel: m.label, badge: m.badge, title: `Repeat ${len}× '${body[0].toUpperCase()}' at Start`, description: lead >= 3 ? `Address starts with ${lead}× '${body[0]}'` : `Repeats starting hex char '${body[0]}' ${len}× at pos 0`, isAddressMatch: lead >= 3, isSpecialTrait: lead >= 3, rarityOneIn: Math.pow(16, len), pattern: { id: 'quick-rep-start', mode: 'repeat-start', prefix: body[0], suffix: '', length: len, label: `Repeat ${len}× '${body[0]}' start`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'repeat-anywhere')) {
    let bestCh = body[0], bestRun = 1, i = 0
    while (i < body.length) { let e = i + 1; while (e < body.length && body[e] === body[i]) e += 1; if (e - i > bestRun) { bestRun = e - i; bestCh = body[i] }; i = e }
    const len = Math.max(4, Math.min(8, bestRun)), m = getModeMeta('repeat-anywhere')
    list.push({ id: 'cand-rep-any', mode: 'repeat-anywhere', modeLabel: m.label, badge: m.badge, title: `Repeat ${len}× '${bestCh.toUpperCase()}' Anywhere`, description: bestRun >= 3 ? `Address contains ${bestRun}× '${bestCh}' run` : `Searches for ${len}× '${bestCh}' anywhere in address`, isAddressMatch: bestRun >= 3, isSpecialTrait: bestRun >= 3, rarityOneIn: 1771, pattern: { id: 'quick-rep-any', mode: 'repeat-anywhere', prefix: bestCh, suffix: '', length: len, label: `Repeat ${len}× '${bestCh}'`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'mirror')) {
    const rev3 = pre3.split('').reverse().join(''), isMir1 = body[0] === body[body.length - 1], m = getModeMeta('mirror')
    list.push({ id: 'cand-mirror', mode: 'mirror', modeLabel: m.label, badge: m.badge, title: `Mirror 0x${pre3.toUpperCase()}…${rev3.toUpperCase()}`, description: isMir1 ? `Outer char '${body[0]}' mirrors end; full 3-char mirror preset` : `Prefix 0x${pre3} mirrored as suffix …${rev3}`, isAddressMatch: isMir1, isSpecialTrait: false, rarityOneIn: 16777216, pattern: { id: 'quick-mirror', mode: 'mirror', prefix: pre3, suffix: '', length: 3, freeChars: false, label: `Mirror 0x${pre3}…${rev3}`, labelAuto: true } })
  }
  if (!list.some((x) => x.mode === 'same-ends')) {
    const isSame1 = body[0] === body[body.length - 1], m = getModeMeta('same-ends')
    list.push({ id: 'cand-same-ends', mode: 'same-ends', modeLabel: m.label, badge: m.badge, title: `Same Ends 0x${pre3.toUpperCase()}…${pre3.toUpperCase()}`, description: isSame1 ? `Starts and ends with '${body[0]}'; 3-char identical bookends preset` : `Identical 3-char prefix and suffix '0x${pre3}…${pre3}'`, isAddressMatch: isSame1, isSpecialTrait: false, rarityOneIn: 16777216, pattern: { id: 'quick-same-ends', mode: 'same-ends', prefix: pre3, suffix: '', length: 3, freeChars: false, label: `Same ends 0x${pre3}`, labelAuto: true } })
  }
  const ccTargets = deriveDefaultCharCountTargets(computeAddressCharCounts(address)), ccPat = deriveCharCountPattern(ccTargets, 'at-least'), mCc = getModeMeta('char-count')
  list.push({ id: 'cand-char-count', mode: 'char-count', modeLabel: mCc.label, badge: mCc.badge, title: ccPat.label ?? 'Character Count Distribution', description: `Matches dominant hex character frequencies in this address`, isAddressMatch: true, isSpecialTrait: (ccTargets[0]?.count ?? 0) >= 6, rarityOneIn: 1024, pattern: ccPat })

  return list
}

export const deriveNotableTraitList = (address: string): DerivedTraitPattern[] => {
  const { normalizedBody, isEvmHex } = normalizeAddressParts(address, 'evm')
  if (!normalizedBody) return []
  const traits = detectSpecialTraits(normalizedBody, isEvmHex)
  return traits.flatMap((t, i) => {
    const c = traitToCandidate(t, i)
    return c ? [{ trait: t, pattern: c.pattern, label: c.title }] : []
  })
}
