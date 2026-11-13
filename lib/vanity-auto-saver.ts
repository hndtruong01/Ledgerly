// lib/vanity-auto-saver.ts — Helper to auto-save single found vanity match to storage backend and MongoDB write-through
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/storage-backend'
import { writeThroughSaveVanityMatch, type VanityMatchEntry } from '@/lib/vanity-sync'

export interface AutoSaveMatchParams {
  matchEntry: VanityMatchEntry
  runId: string
  labelPrefix: string
  setBulkProgress: (prog: BulkSaveProgress | null) => void
}

export const autoSaveSingleVanityMatch = async (
  params: AutoSaveMatchParams
): Promise<boolean> => {
  const { matchEntry, runId, labelPrefix, setBulkProgress } = params
  const isSeed = matchEntry.secretType === 'seed'
  const secret = isSeed ? (matchEntry.seedPhrase?.trim() ?? '') : (matchEntry.privateKey?.trim() ?? '')
  if (!secret) return false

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

  const item: BulkWalletSaveItem = {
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
    secret,
    derivationPath,
  }

  try {
    const prog = await getStorageBackend('vanity').save([item], setBulkProgress, {
      source: 'vanity',
      actionType: 'auto-save-on-match',
      autoSaveEnabled: true,
    })
    const succeeded = prog.succeeded === 1 && prog.failed === 0
    if (succeeded) {
      await writeThroughSaveVanityMatch({ ...matchEntry, syncStatus: 'Saved' })
    }
    return succeeded
  } catch {
    return false
  }
}
