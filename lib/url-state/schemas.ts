// lib/url-state/schemas.ts — Typed Zod schemas and defaults for Vanity, Wordlist, Recover, Wallets, Activity, and Settings URL state
import { z } from 'zod'
import { MAX_VANITY_PATTERNS } from '@/lib/vanity-rules'

export const URL_STATE_VERSION = 1

export const SECRET_KEY_DENYLIST = [
  'seed', 'seeds', 'key', 'keys', 'phrase', 'words', 'passphrase', 'passphrases',
  'pass', 'mnemonic', 'secret', 'privatekey', 'private_key', 'poolwords',
  'knownwords', 'hints', 'showseeds', 'show-seeds', 'results', 'snapshot',
]

export type UrlPageId = 'home' | 'vanity' | 'wordlist' | 'recover' | 'wallets' | 'activity' | 'settings'
export type WalletsTabId = 'my-wallets' | 'create-import' | 'batches' | 'compatibility' | 'analytics'
export type HomeTabId = 'overview' | 'portfolio' | 'alerts' | 'address_book'

export const homeUrlSchema = z.object({
  v: z.literal(1).default(1),
  tab: z.enum(['overview', 'portfolio', 'alerts', 'address_book']).default('overview'),
  addr: z.string().max(128),
  label: z.string().max(64),
  chain: z.string().max(32),
  sort: z.string().max(40).default('createdAt:desc'),
})
export type HomeUrlState = z.infer<typeof homeUrlSchema>

export const DEFAULT_HOME_URL_STATE: HomeUrlState = {
  v: 1,
  tab: 'overview',
  addr: '',
  label: '',
  chain: 'ethereum',
  sort: 'createdAt:desc',
}

export const vanityPatternItemSchema = z.object({
  id: z.string(),
  mode: z.enum([
    'prefix', 'suffix', 'both', 'contains', 'repeat-start', 'repeat-anywhere',
    'mirror', 'same-ends', 'char-count', 'palindrome-anywhere',
    'multi-substring-and', 'fixed-positions',
  ]),
  prefix: z.string().max(64),
  suffix: z.string().regex(/^[0-9a-fA-F]{0,12}$/),
  length: z.number().int().min(1).max(40).optional(),
  freeChars: z.boolean().optional(),
  caseSensitive: z.boolean().optional(),
  label: z.string().max(30).optional(),
  palindromeLengthMode: z.enum(['exact', 'min']).optional(),
})

export const vanityUrlSchema = z.object({
  v: z.literal(1).default(1),
  plan: z.string().max(64).default(''),
  patterns: z.array(vanityPatternItemSchema).min(1).max(MAX_VANITY_PATTERNS),
  workers: z.number().int().min(1).max(16),
  stop: z.enum(['matches', 'duration', 'manual']),
  n: z.number().int().min(1).max(50),
  secs: z.number().int().min(1).max(86400),
  t: z.number().int().min(1).max(1440),
  max: z.number().int().min(0).max(1_000_000_000),
  preset: z.string().max(64),
  save: z.boolean(),
  autostart: z.boolean(),
  delay: z.number().int().min(1).max(3600),
  gen: z.enum(['raw-key', 'seed-12']).default('raw-key'),
  scan: z.enum(['main', 'fast', 'wide']).default('main'),
  wc: z.union([z.literal(12), z.literal(24)]).default(12),
  sort: z.string().max(40).default('attempts:asc'),
  histSort: z.string().max(40).default('time:desc'),
})
export type VanityUrlState = z.infer<typeof vanityUrlSchema>

export const DEFAULT_VANITY_URL_STATE: VanityUrlState = {
  v: 1,
  plan: '',
  patterns: [{ id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' }],
  workers: 4, stop: 'matches', n: 5, secs: 30, t: 10, max: 50_000_000,
  preset: '', save: false, autostart: false, delay: 30,
  gen: 'raw-key', scan: 'main', wc: 12,
  sort: 'attempts:asc', histSort: 'time:desc',
}

export const wordlistUrlSchema = z.object({
  v: z.literal(1).default(1),
  tab: z.enum(['generate', 'inspect', 'directory']).default('generate'),
  type: z.enum(['seed', 'key']).default('seed'),
  words: z.union([z.literal(12), z.literal(24)]).default(12),
  mode: z.enum(['qty', 'secs', 'until']).default('qty'),
  qty: z.number().int().min(1).max(1000).default(50),
  secs: z.number().int().min(1).max(60).default(10),
  prefix: z.string().max(30).default('W-'),
  throttle: z.enum(['low', 'medium', 'high']).default('medium'),
  source: z.enum(['full', 'pool']).default('full'),
  effects: z.boolean().default(true),
  history: z.boolean().default(true),
  autosave: z.boolean().default(false),
  autostart: z.boolean().default(false),
  delay: z.number().int().min(1).max(3600).default(30),
  sort: z.string().max(40).default('index:asc'),
})
export type WordlistUrlState = z.infer<typeof wordlistUrlSchema>

export const DEFAULT_WORDLIST_URL_STATE: WordlistUrlState = {
  v: 1, tab: 'generate', type: 'seed', words: 12, mode: 'qty', qty: 50, secs: 10,
  prefix: 'W-', throttle: 'medium', source: 'full', effects: true,
  history: true, autosave: false, autostart: false, delay: 30,
  sort: 'index:asc',
}

export const recoverUrlSchema = z.object({
  v: z.literal(1).default(1),
  target: z.string().max(128),
  mode: z.enum(['missing-words', 'passphrase', 'derivation-scan']),
  missing: z.number().int().min(1).max(2),
  preset: z.enum(['ethereum', 'ledger-live', 'legacy-mew', 'bitcoin-bip84', 'solana']),
  from: z.number().int().min(0).max(999),
  to: z.number().int().min(1).max(1000),
})
export type RecoverUrlState = z.infer<typeof recoverUrlSchema>

export const DEFAULT_RECOVER_URL_STATE: RecoverUrlState = {
  v: 1, target: '', mode: 'missing-words', missing: 1, preset: 'ethereum', from: 0, to: 20,
}

export const WALLETS_SORT_VALUES = [
  'newest', 'default', 'oldest', 'label', 'balance', 'eth_desc', 'eth_asc', 'usdt_desc', 'usdc_desc',
  'createdAt:desc', 'createdAt:asc', 'label:asc', 'label:desc', 'chain:asc', 'chain:desc',
  'batch:asc', 'batch:desc', 'address:asc', 'address:desc', 'balance:desc', 'balance:asc',
  'secret:asc', 'secret:desc',
] as const

export const walletsUrlSchema = z.object({
  v: z.literal(1).default(1),
  tab: z.enum(['my-wallets', 'create-import', 'batches', 'compatibility', 'analytics']).default('my-wallets'),
  q: z.string().max(80),
  batch: z.string().max(64),
  runId: z.string().max(80).default(''),
  compare: z.string().max(240).default(''),
  tag: z.string().max(40).default('all'),
  type: z.enum(['all', 'seed', 'key', 'watch', 'eoa', 'contract', 'btc-address', 'unknown', 'not-checked']),
  chain: z.string().max(32),
  filter: z.enum(['all', 'funded', 'dust', 'empty', 'zero', 'fresh', 'stale', 'active', 'unchecked', 'not-checked', 'errors', 'tracked']),
  sort: z.enum(WALLETS_SORT_VALUES),
  batchSort: z.string().max(40).default('createdAt:desc'),
  page: z.number().int().min(1).max(10_000),
  bal: z.boolean(),
})
export type WalletsUrlState = z.infer<typeof walletsUrlSchema>

export const DEFAULT_WALLETS_URL_STATE: WalletsUrlState = {
  v: 1, tab: 'my-wallets', q: '', batch: 'all', runId: '', compare: '', tag: 'all',
  type: 'all', chain: 'all', filter: 'all', sort: 'newest', batchSort: 'createdAt:desc', page: 1, bal: true,
}

export const activityUrlSchema = z.object({
  v: z.literal(1).default(1),
  chain: z.string().max(32),
  tab: z.enum(['feed', 'history', 'lookup']),
  blocks: z.number().int().min(1).max(25),
  dir: z.enum(['ALL', 'IN', 'OUT', 'SELF']),
  mine: z.boolean(),
  min: z.number().min(0).max(1_000_000_000),
  hideContract: z.boolean(),
  contains: z.string().max(64),
  addr: z.string().max(128),
  autostart: z.boolean(),
  delay: z.number().int().min(1).max(3600),
  sort: z.string().max(40).default('time:desc'),
})
export type ActivityUrlState = z.infer<typeof activityUrlSchema>

export const DEFAULT_ACTIVITY_URL_STATE: ActivityUrlState = {
  v: 1, chain: 'ethereum', tab: 'feed', blocks: 5, dir: 'ALL', mine: false,
  min: 0, hideContract: false, contains: '', addr: '', autostart: false, delay: 30,
  sort: 'time:desc',
}

export const settingsUrlSchema = z.object({
  v: z.literal(1).default(1),
  tab: z.enum(['chains', 'display', 'data', 'security']),
})
export type SettingsUrlState = z.infer<typeof settingsUrlSchema>

export const DEFAULT_SETTINGS_URL_STATE: SettingsUrlState = { v: 1, tab: 'chains' }

export const PAGE_URL_SCHEMAS = {
  home: homeUrlSchema,
  vanity: vanityUrlSchema,
  wordlist: wordlistUrlSchema,
  recover: recoverUrlSchema,
  wallets: walletsUrlSchema,
  activity: activityUrlSchema,
  settings: settingsUrlSchema,
}
