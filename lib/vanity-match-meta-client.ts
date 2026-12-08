// lib/vanity-match-meta-client.ts — Batched metadata-only write-through client for /api/vanity/matches (strips all secrets)
import { yieldToBrowserFrame } from '@/lib/bulk-save-controller'
import { readStorageBackendMode } from '@/lib/storage-backend'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

export const VANITY_META_BATCH_LIMIT = 200

export interface VanityMatchMetaPayloadItem {
  id: string
  address: string
  matchedPattern: string
  matchedLabel?: string
  matchedPatternIds?: string[]
  matchedLabels?: string[]
  wordCount?: 12 | 24
  runId?: string
  attempts: number
  elapsedMs: number
  targetGroupId?: string
  targetGroupLabel?: string
  matchedRuleCount?: number
  totalGroupRules?: number
  targetQualified?: boolean
}

export const toVanityMatchMetaPayload = (match: VanityMatchEntry): VanityMatchMetaPayloadItem => ({
  id: match.id,
  address: match.address,
  matchedPattern: match.matchedPattern,
  ...(match.matchedLabel ? { matchedLabel: match.matchedLabel } : {}),
  ...(match.matchedPatternIds?.length ? { matchedPatternIds: match.matchedPatternIds } : {}),
  ...(match.matchedLabels?.length ? { matchedLabels: match.matchedLabels } : {}),
  ...(match.wordCount ? { wordCount: match.wordCount } : {}),
  ...(match.runId ? { runId: match.runId } : {}),
  ...(match.targetGroupId ? { targetGroupId: match.targetGroupId } : {}),
  ...(match.targetGroupLabel ? { targetGroupLabel: match.targetGroupLabel } : {}),
  ...(match.matchedRuleCount !== undefined ? { matchedRuleCount: match.matchedRuleCount } : {}),
  ...(match.totalGroupRules !== undefined ? { totalGroupRules: match.totalGroupRules } : {}),
  ...(match.targetQualified !== undefined ? { targetQualified: match.targetQualified } : {}),
  attempts: match.attempts,
  elapsedMs: match.elapsedMs,
})

export interface WriteThroughMatchesBulkOptions {
  customFetch?: typeof fetch
  ignoreSheetRouting?: boolean
}

export const writeThroughSaveVanityMatchesBulk = async (
  matches: readonly VanityMatchEntry[],
  options: WriteThroughMatchesBulkOptions = {},
): Promise<boolean> => {
  if (matches.length === 0) return true
  if (!options.ignoreSheetRouting && readStorageBackendMode('vanity') === 'sheet') return true
  const fetchFn = options.customFetch ?? fetch

  let allOk = true
  for (let offset = 0; offset < matches.length; offset += VANITY_META_BATCH_LIMIT) {
    const chunk = matches.slice(offset, offset + VANITY_META_BATCH_LIMIT).map(toVanityMatchMetaPayload)
    try {
      const res = await fetchFn('/api/vanity/matches', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: chunk }),
      })
      if (!res.ok) allOk = false
    } catch {
      allOk = false
    }
    if (offset + VANITY_META_BATCH_LIMIT < matches.length) {
      await yieldToBrowserFrame()
    }
  }
  return allOk
}
