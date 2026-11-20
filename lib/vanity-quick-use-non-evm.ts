// lib/vanity-quick-use-non-evm.ts — Chain-aware non-EVM (Bitcoin bc1q/bc1p/1/3, Solana, Tron) Quick Use → Vanity detector, candidate generator, and deep-link helper
import {
  BASE58_CHAIN_SPECS,
  validateBase58Pattern,
  type Base58PlacementMode,
  type Base58VanityChain,
  type NonEvmEncoding,
} from '@/lib/vanity-base58'

export interface NonEvmAddressInfo {
  chainLabel: string
  chainBadge: string
  vanityChain: Base58VanityChain | null
  encoding: NonEvmEncoding | 'other'
  fixedPrefix: string
  variableBody: string
  alphabetHint: string
  defaultCaseSensitive: boolean
  unsupportedReason?: string
}

export interface NonEvmQuickUseCandidate {
  id: string
  chain: Base58VanityChain
  mode: Base58PlacementMode
  badge: string
  title: string
  description: string
  pattern: string
  caseSensitive: boolean
  oddsOneIn: number
  expectedSeconds: number
  isSpecialTrait: boolean
}

export interface NonEvmVanityQueryState {
  chain: Base58VanityChain
  mode: Base58PlacementMode
  pattern: string
  caseSensitive: boolean
}

const ALL_NON_EVM_CHAINS: ReadonlyArray<Base58VanityChain> = [
  'bitcoin-p2wpkh', 'bitcoin-p2tr', 'bitcoin-p2pkh', 'bitcoin-p2sh', 'solana', 'tron',
]
const ALL_MODES: ReadonlyArray<Base58PlacementMode> = ['prefix', 'suffix', 'contains']

export const detectNonEvmVanityAddress = (address: string): NonEvmAddressInfo | null => {
  const trimmed = address.trim()
  if (!trimmed || /^0x[0-9a-fA-F]{40}$/.test(trimmed)) return null

  const lower = trimmed.toLowerCase()
  if (/^bc1q[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{20,}$/.test(lower)) {
    return {
      chainLabel: 'Bitcoin Native SegWit (bc1q…)', chainBadge: 'BTC BECH32', vanityChain: 'bitcoin-p2wpkh',
      encoding: 'bech32', fixedPrefix: 'bc1q', variableBody: lower.slice(4),
      alphabetHint: 'Bech32 lowercase (0, 2-9, a-z except 1, b, i, o)', defaultCaseSensitive: false,
    }
  }
  if (/^bc1p[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{20,}$/.test(lower)) {
    return {
      chainLabel: 'Bitcoin Taproot (bc1p…)', chainBadge: 'BTC TAPROOT', vanityChain: 'bitcoin-p2tr',
      encoding: 'bech32', fixedPrefix: 'bc1p', variableBody: lower.slice(4),
      alphabetHint: 'Bech32m lowercase (0, 2-9, a-z except 1, b, i, o)', defaultCaseSensitive: false,
    }
  }
  if (/^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(trimmed)) {
    return {
      chainLabel: 'Bitcoin Legacy P2PKH (1…)', chainBadge: 'BTC LEGACY', vanityChain: 'bitcoin-p2pkh',
      encoding: 'base58', fixedPrefix: '1', variableBody: trimmed.slice(1),
      alphabetHint: 'Base58 (excludes 0, O, I, l)', defaultCaseSensitive: true,
    }
  }
  if (/^3[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(trimmed)) {
    return {
      chainLabel: 'Bitcoin Nested SegWit P2SH (3…)', chainBadge: 'BTC P2SH', vanityChain: 'bitcoin-p2sh',
      encoding: 'base58', fixedPrefix: '3', variableBody: trimmed.slice(1),
      alphabetHint: 'Base58 (excludes 0, O, I, l)', defaultCaseSensitive: true,
    }
  }
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed)) {
    return {
      chainLabel: 'Tron Mainnet (T…)', chainBadge: 'TRON', vanityChain: 'tron',
      encoding: 'base58', fixedPrefix: 'T', variableBody: trimmed.slice(1),
      alphabetHint: 'Base58 (excludes 0, O, I, l)', defaultCaseSensitive: true,
    }
  }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed) && !/^[LMDr]/.test(trimmed)) {
    return {
      chainLabel: 'Solana Ed25519 (Base58)', chainBadge: 'SOLANA', vanityChain: 'solana',
      encoding: 'base58', fixedPrefix: '', variableBody: trimmed,
      alphabetHint: 'Base58 (excludes 0, O, I, l)', defaultCaseSensitive: true,
    }
  }
  return {
    chainLabel: 'Non-EVM Address', chainBadge: 'OTHER CHAIN', vanityChain: null,
    encoding: 'other', fixedPrefix: '', variableBody: trimmed, alphabetHint: '',
    defaultCaseSensitive: true,
    unsupportedReason: 'Vanity keygen currently supports EVM (0x), Bitcoin (bc1q / bc1p / 1… / 3…), Solana, and Tron addresses.',
  }
}

export const deriveNonEvmQuickUseCandidates = (
  info: NonEvmAddressInfo,
  caseSensitive?: boolean
): NonEvmQuickUseCandidate[] => {
  if (!info.vanityChain || info.variableBody.length < 4) return []
  const chain = info.vanityChain
  const spec = BASE58_CHAIN_SPECS[chain]
  const body = info.variableBody
  const useCs = info.encoding === 'bech32' ? false : (caseSensitive ?? info.defaultCaseSensitive)
  const out: NonEvmQuickUseCandidate[] = []
  const seen = new Set<string>()

  const pushCandidate = (
    id: string, mode: Base58PlacementMode, rawPat: string, title: string, description: string, isSpecialTrait: boolean
  ): void => {
    const key = `${mode}:${useCs ? rawPat : rawPat.toLowerCase()}`
    if (!rawPat || seen.has(key)) return
    const val = validateBase58Pattern({
      rawPattern: rawPat, chain, mode, caseSensitive: useCs, effectiveSpeed: spec.defaultBaselineSpeed,
    })
    if (!val.valid) return
    seen.add(key)
    out.push({
      id, chain, mode, badge: mode.toUpperCase(), title, description,
      pattern: val.effectiveVariablePattern, caseSensitive: useCs,
      oddsOneIn: val.oddsOneIn, expectedSeconds: val.expectedSeconds, isSpecialTrait,
    })
  }

  let i = 0
  while (i < body.length) {
    let end = i + 1
    while (end < body.length && (useCs ? body[end] === body[i] : body[end].toLowerCase() === body[i].toLowerCase())) end += 1
    if (end - i >= 3) {
      const run = body.slice(i, Math.min(end, i + 6))
      const runMode: Base58PlacementMode = i === 0 ? 'prefix' : end === body.length ? 'suffix' : 'contains'
      pushCandidate(`repeat-${i}`, runMode, run, `Repeated '${run}' (${run.length}×)`, `Detected ${run.length}-char repeat in this ${info.chainBadge} address`, true)
    }
    i = end
  }

  const pre = info.fixedPrefix
  for (const len of [2, 3, 4]) {
    const pSlice = body.slice(0, len)
    pushCandidate(`prefix-${len}`, 'prefix', pSlice, `Prefix ${pre}${pSlice}`, `First ${len} variable chars after '${pre || 'start'}'`, false)
  }
  for (const len of [2, 3, 4]) {
    const sSlice = body.slice(-len)
    pushCandidate(`suffix-${len}`, 'suffix', sSlice, `Suffix …${sSlice}`, `Last ${len} chars of this ${info.chainBadge} address`, false)
  }
  const midStart = Math.max(0, Math.floor((body.length - 4) / 2))
  const mid3 = body.slice(midStart, midStart + 3)
  const mid4 = body.slice(midStart, midStart + 4)
  pushCandidate('contains-3', 'contains', mid3, `Contains '${mid3}'`, `Interior 3-char slice anywhere in variable positions`, false)
  pushCandidate('contains-4', 'contains', mid4, `Contains '${mid4}'`, `Interior 4-char slice anywhere in variable positions`, false)

  return out
}

export const buildNonEvmVanityQuickUseUrl = (params: NonEvmVanityQueryState): string => {
  const qs = new URLSearchParams({
    chainMode: 'base58',
    b58Chain: params.chain,
    b58Mode: params.mode,
    b58Pat: params.pattern.trim().slice(0, 16),
    b58Cs: params.caseSensitive ? '1' : '0',
  })
  return `/vanity?${qs.toString()}`
}

export const parseNonEvmVanityQueryParams = (
  search: string | URLSearchParams
): NonEvmVanityQueryState | null => {
  const params = typeof search === 'string'
    ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    : search
  const rawChain = params.get('b58Chain')?.trim() ?? ''
  const chain = ALL_NON_EVM_CHAINS.find((c) => c === rawChain) ?? null
  if (!chain) return null
  const rawMode = params.get('b58Mode')?.trim() ?? ''
  const mode: Base58PlacementMode = ALL_MODES.find((m) => m === rawMode) ?? 'prefix'
  const pattern = (params.get('b58Pat') ?? '').trim().slice(0, 16)
  const isBech32 = BASE58_CHAIN_SPECS[chain].encoding === 'bech32'
  const rawCs = params.get('b58Cs')
  const caseSensitive = isBech32 ? false : rawCs !== '0' && rawCs !== 'false'
  return { chain, mode, pattern, caseSensitive }
}
