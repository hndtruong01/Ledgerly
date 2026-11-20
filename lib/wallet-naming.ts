// lib/wallet-naming.ts — Standardized wallet source prefixes (W-, V-, R-, I-, A-), tag sanitization, colored chip styles, and Created date formatting
import { toVietnamDateKey, VIETNAM_TIME_ZONE } from '@/lib/vietnam-time'
export type WalletCreationSource = 'wordlist' | 'vanity' | 'recover' | 'import' | 'add'

export const SOURCE_PREFIX_STORAGE_KEY = 'ledgerly.source_prefixes.v1'

export const DEFAULT_SOURCE_PREFIXES: Record<WalletCreationSource, string> = {
  wordlist: 'W-',
  vanity: 'V-',
  recover: 'R-',
  import: 'I-',
  add: 'A-',
}

export const SOURCE_PREFIX_DESCRIPTIONS: Record<WalletCreationSource, string> = {
  wordlist: 'W- Wordlist',
  vanity: 'V- Vanity',
  recover: 'R- Recover',
  import: 'I- Import',
  add: 'A- Add/Watch',
}

export const readSourcePrefixes = (): Record<WalletCreationSource, string> => {
  if (typeof window === 'undefined') return { ...DEFAULT_SOURCE_PREFIXES }
  try {
    const raw = window.localStorage.getItem(SOURCE_PREFIX_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SOURCE_PREFIXES }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SOURCE_PREFIXES }
    const readStr = (key: WalletCreationSource): string => {
      const val = Reflect.get(parsed, key)
      return typeof val === 'string' ? val.slice(0, 16) : DEFAULT_SOURCE_PREFIXES[key]
    }
    return {
      wordlist: readStr('wordlist'),
      vanity: readStr('vanity'),
      recover: readStr('recover'),
      import: readStr('import'),
      add: readStr('add'),
    }
  } catch {
    return { ...DEFAULT_SOURCE_PREFIXES }
  }
}

export const readSourcePrefix = (source: WalletCreationSource): string =>
  readSourcePrefixes()[source]

export const writeSourcePrefix = (source: WalletCreationSource, prefix: string): string => {
  const clean = prefix.slice(0, 16)
  if (typeof window !== 'undefined') {
    try {
      const next = { ...readSourcePrefixes(), [source]: clean }
      window.localStorage.setItem(SOURCE_PREFIX_STORAGE_KEY, JSON.stringify(next))
    } catch {}
  }
  return clean
}

export const applySourcePrefixToLabel = (
  rawLabel: string,
  sourcePrefix: string,
  fallbackBase: string
): string => {
  const cleanPrefix = sourcePrefix.trim()
  const cleanLabel = rawLabel.trim()
  const base = cleanLabel || fallbackBase.trim() || 'Wallet'
  if (!cleanPrefix) return base
  if (base.toLowerCase().startsWith(cleanPrefix.toLowerCase())) {
    if (base.length === cleanPrefix.length) {
      return `${cleanPrefix}${fallbackBase.trim() || 'Wallet'}`
    }
    return base
  }
  const normalizedPrefix = cleanPrefix.endsWith('-') || cleanPrefix.endsWith('_')
    ? cleanPrefix
    : `${cleanPrefix}-`
  if (base.toLowerCase().startsWith(normalizedPrefix.toLowerCase())) {
    return base
  }
  return `${cleanPrefix}${base}`
}

export const sanitizeWalletTags = (input: readonly string[] | undefined): string[] => {
  if (!input || input.length === 0) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of input) {
    const clean = item.trim().replace(/\s+/g, '-').slice(0, 24)
    if (!clean) continue
    const lower = clean.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    out.push(clean)
    if (out.length >= 20) break
  }
  return out
}

export const parseTagsInput = (raw: string): string[] => {
  if (!raw.trim()) return []
  return sanitizeWalletTags(raw.split(/[,\n;]+/))
}

const TAG_CHIP_PALETTE: readonly string[] = [
  'bg-sky-500/15 text-sky-300 border-sky-500/40',
  'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  'bg-violet-500/15 text-violet-300 border-violet-500/40',
  'bg-amber-500/15 text-amber-300 border-amber-500/40',
  'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  'bg-rose-500/15 text-rose-300 border-rose-500/40',
  'bg-indigo-500/15 text-indigo-300 border-indigo-500/40',
  'bg-teal-500/15 text-teal-300 border-teal-500/40',
]

export const getTagChipColorClasses = (tag: string): string => {
  const clean = tag.trim().toLowerCase()
  let hash = 0
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0
  }
  return TAG_CHIP_PALETTE[hash % TAG_CHIP_PALETTE.length] ?? TAG_CHIP_PALETTE[0]
}

export const formatWalletCreatedDate = (iso: string | undefined): string => {
  if (!iso) return 'Unknown'
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso.slice(0, 10) || 'Unknown'
  try {
    return new Date(parsed).toLocaleDateString('en-US', {
      timeZone: VIETNAM_TIME_ZONE,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return toVietnamDateKey(parsed)
  }
}
