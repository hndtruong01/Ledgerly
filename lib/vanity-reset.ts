// lib/vanity-reset.ts — Default Vanity selections and safe working-state clear helper (never touches results, presets, history, or Sheets)
import type { Base58PlacementMode, Base58VanityChain } from '@/lib/vanity-base58'
import { clearVanityDraftSync } from '@/lib/vanity-draft-store'
import { VANITY_BASE58_STATE_KEY, VANITY_WORKING_PATTERNS_KEY } from '@/lib/vanity-pattern-storage'
import type { VanityPlanRunMode } from '@/lib/vanity-plan'
import type { VanityPatternInput, VanityStopMode } from '@/lib/vanity-rules'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { VANITY_DEFAULT_SEED_WORD_COUNT, type VanitySeedWordCount } from '@/lib/vanity-seed-words'

export { VANITY_DEFAULT_SEED_WORD_COUNT, type VanitySeedWordCount }
export type VanityResetGenerationMode = 'raw-key' | 'seed-12'

export const VANITY_DEFAULT_CHAIN_MODE: 'evm' | 'base58' = 'evm'
export const VANITY_DEFAULT_PLAN_RUN_MODE: VanityPlanRunMode = 'together'
export const VANITY_DEFAULT_DROP_FULFILLED = true
export const VANITY_DEFAULT_GENERATION_MODE: VanityResetGenerationMode = 'raw-key'
export const VANITY_DEFAULT_SEED_SCAN_MODE: VanitySeedScanMode = 'main'
export const VANITY_DEFAULT_STOP_MODE: VanityStopMode = 'matches'
export const VANITY_DEFAULT_TARGET_MATCHES = 5
export const VANITY_DEFAULT_TARGET_SECONDS = 30
export const VANITY_DEFAULT_MAX_RUN_MINUTES = 10
export const VANITY_DEFAULT_MAX_ATTEMPTS_CAP = 50_000_000
export const VANITY_DEFAULT_SORT_PARAM = 'attempts:asc'
export const VANITY_DEFAULT_HIST_SORT_PARAM = 'time:desc'

export const DEFAULT_BASE58_WORKING_STATE: {
  chain: Base58VanityChain
  mode: Base58PlacementMode
  pattern: string
  caseSensitive: boolean
  secretMode: 'raw-key' | 'seed-12'
} = {
  chain: 'solana',
  mode: 'prefix',
  pattern: 'ace',
  caseSensitive: true,
  secretMode: 'raw-key',
}

export const createDefaultVanityPatterns = (): VanityPatternInput[] => [
  { id: 'pat-0', mode: 'prefix', prefix: 'dead', suffix: '' },
]

export const clearWorkingVanityState = (): void => {
  if (typeof window === 'undefined') return
  try {
    clearVanityDraftSync()
    window.localStorage.removeItem(VANITY_WORKING_PATTERNS_KEY)
    window.localStorage.removeItem(VANITY_BASE58_STATE_KEY)
  } catch { /* ignore */ }
  try {
    if (window.location.pathname === '/vanity' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  } catch { /* ignore */ }
}
