// store/wordlist-save.ts — Single canonical save path for Wordlist batch generator (manual & auto-save)
import type { MatchSyncStatus } from '@/lib/autostart-manager'
import { AutoSaveQueueManager } from '@/lib/autostart-manager'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { BITCOIN_DEFAULT_PATHS, isValidWif, type BitcoinAddressType } from '@/lib/btc'
import { saveWalletsChunkedBulk, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { SOLANA_DEFAULT_PATH } from '@/lib/chains/solana'
import { TRON_DEFAULT_PATH } from '@/lib/chains/tron'
import { applySourcePrefixToLabel } from '@/lib/wallet-naming'
import { useWalletStore } from '@/store/wallets'
import type { ChainFamily, PersistedBalanceSnapshot } from '@/types/wallet'

export interface SaveWordlistWalletsInput {
  items: readonly GeneratedWalletResult[]
  trigger: 'auto' | 'manual'
  /** Reads the live Auto-Save toggle value at call time (never a stale closure) */
  getAutoSaveToggle: () => boolean
  autoSaveQueue?: AutoSaveQueueManager
  chainFamily: ChainFamily
  selectedEvmChain?: string
  addressType?: BitcoinAddressType
  labelPrefix: string
  batchId: string
  runId?: string
  isAlreadySaved?: (item: GeneratedWalletResult) => boolean
  getBalanceSnapshot?: (item: GeneratedWalletResult) => PersistedBalanceSnapshot | null
  onBulkProgress?: (progress: BulkSaveProgress) => void
  skipRemoteBulk?: boolean
}

export interface SaveWordlistWalletsResult {
  savedNow: number
  skipped: number
  savedIndices: number[]
  capped: boolean
  syncStatus: MatchSyncStatus
}

export const resolveDefaultDerivationPath = (
  family: ChainFamily,
  isKey: boolean,
  addressType: BitcoinAddressType = 'p2wpkh',
): string => {
  if (family === 'bitcoin') {
    return isKey ? `wif/${addressType}` : BITCOIN_DEFAULT_PATHS[addressType].replace('{index}', '0')
  }
  if (family === 'solana') {
    return isKey ? 'key/ed25519' : SOLANA_DEFAULT_PATH
  }
  if (family === 'tron') {
    return isKey ? 'key/tron-secp256k1' : TRON_DEFAULT_PATH
  }
  return isKey ? 'key/secp256k1' : "m/44'/60'/0'/0/0"
}

export const saveWordlistWallets = async (
  input: SaveWordlistWalletsInput,
): Promise<SaveWordlistWalletsResult> => {
  const isAuto = input.trigger === 'auto'

  // 1. Strict call-time check: if this is an automatic save and the toggle is OFF right now, guarantee zero saves
  if (isAuto && !input.getAutoSaveToggle()) {
    return {
      savedNow: 0,
      skipped: input.items.length,
      savedIndices: [],
      capped: false,
      syncStatus: 'Pending',
    }
  }

  const cleanPrefix = applySourcePrefixToLabel(input.labelPrefix, input.labelPrefix, 'Wordlist').replace(/[-_\s]+$/, '') || 'Wordlist'
  const effectiveRunId = input.runId?.trim() || input.batchId
  const bulkItems: BulkWalletSaveItem[] = []
  const savedIndices: number[] = []
  let skipped = 0
  let capped = false

  for (const item of input.items) {
    // Re-check live toggle before every single wallet write during auto-save
    if (isAuto && !input.getAutoSaveToggle()) {
      skipped += 1
      continue
    }

    if (input.isAlreadySaved?.(item)) {
      skipped += 1
      continue
    }

    if (isAuto && input.autoSaveQueue) {
      if (input.autoSaveQueue.isRunCapped()) {
        capped = true
        break
      }
      const addrLower = item.address.toLowerCase()
      if (input.autoSaveQueue.isAddressSeen(addrLower)) {
        skipped += 1
        continue
      }
      input.autoSaveQueue.markSeen(addrLower)
    }

    const rawSecret = (item.phrase ?? '').trim()
    if (!rawSecret) {
      if (!isAuto) throw new Error(`Refusing to save #${item.index}: Secret is missing`)
      skipped += 1
      continue
    }

    const rowFamily = item.chainFamily ?? input.chainFamily
    const rowAddrType = rowFamily === 'bitcoin' ? (item.addressType ?? input.addressType ?? 'p2wpkh') : undefined
    const isKey = item.secretType === 'private-key'
    const dPath = item.derivationPath ?? resolveDefaultDerivationPath(rowFamily, isKey, rowAddrType)
    const canonicalLabel = formatCanonicalWalletLabel(cleanPrefix, input.batchId, item.index)
    const chainSlug = rowFamily === 'evm' ? (input.selectedEvmChain || 'ethereum') : rowFamily
    const snap = input.getBalanceSnapshot?.(item) ?? null

    // Live toggle read passed directly into store guard
    const liveToggleNow = isAuto ? input.getAutoSaveToggle() : true
    if (isAuto && !liveToggleNow) {
      skipped += 1
      continue
    }

    const created = await useWalletStore.getState().addWallet({
      id: `wlt-${Date.now()}-${item.index}`,
      label: canonicalLabel,
      labelPrefix: cleanPrefix,
      batchId: input.batchId,
      runId: effectiveRunId,
      index: item.index,
      batchTag: cleanPrefix,
      chain: chainSlug,
      chainFamily: rowFamily,
      ...(rowAddrType ? { addressType: rowAddrType } : {}),
      address: item.address,
      derivationPath: dPath,
      type: isKey ? 'key' : 'seed',
      ...(isKey
        ? rowFamily === 'bitcoin'
          ? { wif: rawSecret }
          : { privateKey: rawSecret }
        : { seedPhrase: rawSecret }),
      ...(snap ? { balance: snap } : {}),
      actionType: isAuto ? 'auto-save-on-match' : 'manual-save',
      isAutoSave: isAuto,
      autoSaveEnabled: liveToggleNow,
      getAutoSaveToggle: input.getAutoSaveToggle,
      skipRemoteSync: true,
    })

    savedIndices.push(item.index)
    bulkItems.push({
      id: created.id,
      label: created.label,
      chain: created.chain,
      family: rowFamily,
      address: created.address,
      batchId: input.batchId,
      runId: effectiveRunId,
      tracked: false,
      type: isKey ? 'key' : 'seed',
      secretType: isKey ? (rowFamily === 'bitcoin' && isValidWif(rawSecret) ? 'wif' : 'key') : 'seed',
      secret: rawSecret,
      ...(rowAddrType ? { addressType: rowAddrType } : {}),
      derivationPath: created.derivationPath,
    })
  }

  if (bulkItems.length === 0) {
    return { savedNow: 0, skipped, savedIndices: [], capped, syncStatus: 'Pending' }
  }

  if (input.skipRemoteBulk) {
    return { savedNow: bulkItems.length, skipped, savedIndices, capped, syncStatus: 'Saved' }
  }

  const prog = await saveWalletsChunkedBulk(bulkItems, input.onBulkProgress, {
    actionType: isAuto ? 'auto-save-on-match' : 'manual-save',
    autoSaveEnabled: isAuto ? input.getAutoSaveToggle() : true,
  })
  const syncStatus: MatchSyncStatus = prog.failed === 0 ? 'Saved' : 'Local only'

  return {
    savedNow: bulkItems.length,
    skipped,
    savedIndices,
    capped,
    syncStatus,
  }
}
