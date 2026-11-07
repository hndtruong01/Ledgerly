// store/wordlist-save.ts — Single canonical save path for Wordlist batch generator awaiting chosen storage backend ack before setting Saved
import type { MatchSyncStatus } from '@/lib/autostart-manager'
import { AutoSaveQueueManager } from '@/lib/autostart-manager'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { BITCOIN_DEFAULT_PATHS, isValidWif, type BitcoinAddressType } from '@/lib/btc'
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/storage-backend'
import { SOLANA_DEFAULT_PATH } from '@/lib/chains/solana'
import { TRON_DEFAULT_PATH } from '@/lib/chains/tron'
import { saveCanonicalWalletRecord } from '@/lib/canonical-wallet-save'
import { applySourcePrefixToLabel } from '@/lib/wallet-naming'
import type { ChainFamily, PersistedBalanceSnapshot } from '@/types/wallet'

export interface SaveWordlistWalletsInput {
  items: readonly GeneratedWalletResult[]; trigger: 'auto' | 'manual'
  getAutoSaveToggle: () => boolean; autoSaveQueue?: AutoSaveQueueManager
  chainFamily: ChainFamily; selectedEvmChain?: string; addressType?: BitcoinAddressType
  labelPrefix: string; batchId: string; runId?: string
  isAlreadySaved?: (item: GeneratedWalletResult) => boolean
  getBalanceSnapshot?: (item: GeneratedWalletResult) => PersistedBalanceSnapshot | null
  onBulkProgress?: (progress: BulkSaveProgress) => void; skipRemoteBulk?: boolean
}

export interface SaveWordlistWalletsResult {
  savedNow: number; skipped: number; savedIndices: number[]; failedIndices: number[]
  capped: boolean; syncStatus: MatchSyncStatus; error?: string
}

export const resolveDefaultDerivationPath = (
  family: ChainFamily,
  isKey: boolean,
  addressType: BitcoinAddressType = 'p2wpkh',
): string => {
  if (family === 'bitcoin') return isKey ? `wif/${addressType}` : BITCOIN_DEFAULT_PATHS[addressType].replace('{index}', '0')
  if (family === 'solana') return isKey ? 'key/ed25519' : SOLANA_DEFAULT_PATH
  if (family === 'tron') return isKey ? 'key/tron-secp256k1' : TRON_DEFAULT_PATH
  return isKey ? 'key/secp256k1' : "m/44'/60'/0'/0/0"
}

export const saveWordlistWallets = async (
  input: SaveWordlistWalletsInput,
): Promise<SaveWordlistWalletsResult> => {
  const isAuto = input.trigger === 'auto'
  if (isAuto && !input.getAutoSaveToggle()) {
    return { savedNow: 0, skipped: input.items.length, savedIndices: [], failedIndices: [], capped: false, syncStatus: 'Pending' }
  }

  const cleanPrefix = applySourcePrefixToLabel(input.labelPrefix, input.labelPrefix, 'Wordlist').replace(/[-_\s]+$/, '') || 'Wordlist'
  const effectiveRunId = input.runId?.trim() || input.batchId
  const bulkItems: BulkWalletSaveItem[] = []
  const candidates: Array<{
    item: GeneratedWalletResult; id: string; canonicalLabel: string; chainSlug: string
    rowFamily: ChainFamily; rowAddrType?: BitcoinAddressType; dPath: string; isKey: boolean; rawSecret: string; snap: PersistedBalanceSnapshot | null
  }> = []
  let skipped = 0, capped = false

  for (const item of input.items) {
    if ((isAuto && !input.getAutoSaveToggle()) || input.isAlreadySaved?.(item)) { skipped += 1; continue }
    if (isAuto && input.autoSaveQueue) {
      if (input.autoSaveQueue.isRunCapped()) { capped = true; break }
      const addrLower = item.address.toLowerCase()
      if (input.autoSaveQueue.isAddressSeen(addrLower)) { skipped += 1; continue }
      input.autoSaveQueue.markSeen(addrLower)
    }

    const rawSecret = (item.phrase ?? '').trim()
    if (!rawSecret) {
      if (!isAuto) throw new Error(`Refusing to save #${item.index}: Secret is missing`)
      skipped += 1; continue
    }

    const rowFamily = item.chainFamily ?? input.chainFamily
    const rowAddrType = rowFamily === 'bitcoin' ? (item.addressType ?? input.addressType ?? 'p2wpkh') : undefined
    const isKey = item.secretType === 'private-key'
    const dPath = item.derivationPath ?? resolveDefaultDerivationPath(rowFamily, isKey, rowAddrType)
    const canonicalLabel = formatCanonicalWalletLabel(cleanPrefix, input.batchId, item.index)
    const chainSlug = rowFamily === 'evm' ? (input.selectedEvmChain || 'ethereum') : rowFamily
    const snap = input.getBalanceSnapshot?.(item) ?? null
    const id = `wlt-${Date.now()}-${item.index}`

    candidates.push({ item, id, canonicalLabel, chainSlug, rowFamily, rowAddrType, dPath, isKey, rawSecret, snap })
    bulkItems.push({
      id, label: canonicalLabel, chain: chainSlug, family: rowFamily, address: item.address,
      batchId: input.batchId, runId: effectiveRunId, tracked: false, type: isKey ? 'key' : 'seed',
      secretType: isKey ? (rowFamily === 'bitcoin' && isValidWif(rawSecret) ? 'wif' : 'key') : 'seed',
      secret: rawSecret, ...(rowAddrType ? { addressType: rowAddrType } : {}), derivationPath: dPath,
    })
  }

  if (bulkItems.length === 0) {
    return { savedNow: 0, skipped, savedIndices: [], failedIndices: [], capped, syncStatus: 'Pending' }
  }

  let prog: BulkSaveProgress
  if (input.skipRemoteBulk) {
    prog = { processed: bulkItems.length, total: bulkItems.length, succeeded: bulkItems.length, failed: 0, failures: [] }
  } else {
    try {
      prog = await getStorageBackend('wordlist').save(bulkItems, input.onBulkProgress, {
        source: 'wordlist',
        actionType: isAuto ? 'auto-save-on-match' : 'manual-save',
        autoSaveEnabled: isAuto ? input.getAutoSaveToggle() : true,
      })
    } catch (err: unknown) {
      return {
        savedNow: 0, skipped, savedIndices: [], failedIndices: candidates.map((c) => c.item.index),
        capped, syncStatus: 'Not saved, retry', error: err instanceof Error ? err.message : 'Storage backend save failed',
      }
    }
  }

  const failedAddrs = new Set(prog.failures.map((f) => f.address?.toLowerCase()).filter((a): a is string => Boolean(a)))
  const allSucceeded = prog.failed === 0 && prog.succeeded === bulkItems.length
  const savedIndices: number[] = [], failedIndices: number[] = []

  for (const c of candidates) {
    const itemOk = allSucceeded || (prog.succeeded > 0 && failedAddrs.size > 0 && !failedAddrs.has(c.item.address.toLowerCase()))
    if (!itemOk) { failedIndices.push(c.item.index); continue }
    const liveToggleNow = isAuto ? input.getAutoSaveToggle() : true
    if (isAuto && !liveToggleNow) { skipped += 1; continue }
    await saveCanonicalWalletRecord({
      id: c.id, label: c.canonicalLabel, labelPrefix: cleanPrefix, batchId: input.batchId, runId: effectiveRunId,
      index: c.item.index, batchTag: cleanPrefix, chain: c.chainSlug, chainFamily: c.rowFamily,
      ...(c.rowAddrType ? { addressType: c.rowAddrType } : {}), address: c.item.address, derivationPath: c.dPath,
      type: c.isKey ? 'key' : 'seed', secret: c.rawSecret, ...(c.snap ? { balance: c.snap } : {}),
      actionType: isAuto ? 'auto-save-on-match' : 'manual-save', isAutoSave: isAuto,
      autoSaveEnabled: liveToggleNow, getAutoSaveToggle: input.getAutoSaveToggle, skipRemoteSync: true,
    })
    savedIndices.push(c.item.index)
  }

  const syncStatus: MatchSyncStatus = failedIndices.length === 0 ? 'Saved' : 'Not saved, retry'
  return {
    savedNow: savedIndices.length, skipped, savedIndices, failedIndices, capped, syncStatus,
    ...(prog.failures[0]?.error ? { error: prog.failures[0].error } : {}),
  }
}
