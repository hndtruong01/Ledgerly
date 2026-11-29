// lib/vanity-auto-saver.ts — Shared builder and single-item helper for vanity match auto-save
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/storage-backend'
import { writeThroughSaveVanityMatchesBulk } from '@/lib/vanity-match-meta-client'
import { inferSeedWordCountFromSecret } from '@/lib/vanity-seed-words'
import type { VanityMatchEntry } from '@/lib/vanity-sync'

export interface AutoSaveMatchParams {
  matchEntry: VanityMatchEntry
  runId: string
  labelPrefix: string
  setBulkProgress: (prog: BulkSaveProgress | null) => void
}

export const buildVanityAutoSaveItem = (
  matchEntry: VanityMatchEntry,
  runId: string,
  labelPrefix: string,
): BulkWalletSaveItem | null => {
  const isSeed = matchEntry.secretType === 'seed'
  const secret = isSeed ? (matchEntry.seedPhrase?.trim() ?? '') : (matchEntry.privateKey?.trim() ?? '')
  if (!secret) return null

  const sourceSummary = matchEntry.sourceAddress
    ? `${matchEntry.sourceAddress.slice(0, 6)}…${matchEntry.sourceAddress.slice(-4)} · ${matchEntry.patternKind ?? 'vanity'}`
    : ''
  const walletLabel = matchEntry.matchedLabel?.trim()
    ? `${matchEntry.matchedLabel.trim()}`
    : sourceSummary
      ? `${labelPrefix}-${sourceSummary}`
      : `${labelPrefix}-${matchEntry.matchedPattern}`

  const resolvedBatchId = matchEntry.batchTag?.trim() || runId
  const derivationPath = isSeed
    ? (matchEntry.derivationPath ?? `m/44'/60'/0'/0/${matchEntry.accountIndex ?? 0}`)
    : 'vanity/secp256k1'

  const wordCount = isSeed ? (matchEntry.wordCount ?? inferSeedWordCountFromSecret(secret) ?? 12) : undefined

  return {
    id: matchEntry.id,
    label: walletLabel,
    chain: 'ethereum',
    family: 'evm',
    address: matchEntry.address,
    batchId: resolvedBatchId,
    runId,
    tracked: false,
    type: isSeed ? 'seed' : 'key',
    secretType: isSeed ? 'seed' : 'key',
    ...(wordCount ? { wordCount } : {}),
    secret,
    derivationPath,
  }
}

export const autoSaveSingleVanityMatch = async (
  params: AutoSaveMatchParams,
): Promise<boolean> => {
  const { matchEntry, runId, labelPrefix, setBulkProgress } = params
  const item = buildVanityAutoSaveItem(matchEntry, runId, labelPrefix)
  if (!item) return false

  try {
    const prog = await getStorageBackend('vanity').save([item], setBulkProgress, {
      source: 'vanity',
      actionType: 'auto-save-on-match',
      autoSaveEnabled: true,
    })
    const succeeded = prog.succeeded === 1 && prog.failed === 0
    if (succeeded) {
      await writeThroughSaveVanityMatchesBulk([{ ...matchEntry, syncStatus: 'Saved' }])
    }
    return succeeded
  } catch {
    return false
  }
}
