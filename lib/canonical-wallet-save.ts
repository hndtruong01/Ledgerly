// lib/canonical-wallet-save.ts — Single canonical save function & runtime guard for all wallet writes (Seed, Key, Bitcoin, Tron, Vanity, Activity, Wordlist)
import { useWalletStore } from '@/store/wallets'
import type {
  BitcoinAddressType,
  ChainFamily,
  PersistedBalanceSnapshot,
  SeenInEntry,
  TrackedAddress,
  Wallet,
  WalletSaveActionType,
  WalletType,
} from '@/types/wallet'

export interface CanonicalWalletSaveInput {
  id?: string
  label: string
  labelPrefix?: string
  batchId?: string
  runId?: string
  index?: number
  batchTag?: string
  chain: string
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  address: string
  derivationPath?: string
  type: WalletType | 'watch'
  secret?: string
  seedPhrase?: string
  privateKey?: string
  wif?: string
  balance?: PersistedBalanceSnapshot | null
  balances?: Record<string, PersistedBalanceSnapshot>
  tags?: string[]
  notes?: string
  contractType?: 'EOA' | 'Contract'
  seenIn?: SeenInEntry[]
  sourceWalletId?: string
  actionType?: WalletSaveActionType
  isAutoSave?: boolean
  autoSaveEnabled?: boolean
  getAutoSaveToggle?: () => boolean
  skipRemoteSync?: boolean
  customFetch?: typeof fetch
}

export const extractCanonicalSecret = (input: CanonicalWalletSaveInput): string => {
  return (input.secret ?? input.privateKey ?? input.wif ?? input.seedPhrase ?? '').trim()
}

export const validateCanonicalWalletInput = (input: CanonicalWalletSaveInput): void => {
  const isAuto = input.actionType === 'auto-save-on-match' || Boolean(input.isAutoSave)
  const liveToggle = input.getAutoSaveToggle ? input.getAutoSaveToggle() : Boolean(input.autoSaveEnabled)

  if (isAuto && (!input.autoSaveEnabled || !liveToggle)) {
    throw new Error('Auto-save is OFF: refusing automatic wallet save.')
  }

  if (input.type !== 'watch') {
    const secret = extractCanonicalSecret(input)
    if (!secret) {
      throw new Error(
        `Refusing to save ${input.type} wallet: Secret (seed phrase, WIF, or private key) is required for non-watch wallet type. Never falling back to watch-only.`
      )
    }
  }
}

/**
 * Single canonical function capable of writing a wallet record across the entire application.
 * All modes (Seed, Key, Bitcoin, Tron, Palindrome, Character-count, Fixed-position,
 * Multi-substring, Vanity, Wordlist, Activity, Import, Recovery) route through this entrypoint.
 */
export const saveCanonicalWalletRecord = async (
  input: CanonicalWalletSaveInput
): Promise<Wallet | TrackedAddress> => {
  validateCanonicalWalletInput(input)

  if (input.type === 'watch') {
    return useWalletStore.getState().addWatchAddress({
      label: input.label,
      chain: input.chain,
      chainFamily: input.chainFamily,
      addressType: input.addressType,
      address: input.address,
      batchTag: input.batchTag,
      runId: input.runId,
      track: true,
      balance: input.balance,
      tags: input.tags,
      note: input.notes,
      contractType: input.contractType,
      seenIn: input.seenIn,
      sourceWalletId: input.sourceWalletId,
    })
  }

  const rawSecret = extractCanonicalSecret(input)
  return useWalletStore.getState().addWallet({
    id: input.id,
    label: input.label,
    labelPrefix: input.labelPrefix,
    batchId: input.batchId,
    runId: input.runId,
    index: input.index,
    batchTag: input.batchTag,
    chain: input.chain,
    chainFamily: input.chainFamily,
    addressType: input.addressType,
    address: input.address,
    derivationPath: input.derivationPath,
    type: input.type,
    secret: rawSecret,
    seedPhrase: input.type === 'seed' ? rawSecret : undefined,
    privateKey: input.type === 'key' && input.chainFamily !== 'bitcoin' ? rawSecret : undefined,
    wif: input.type === 'key' && input.chainFamily === 'bitcoin' ? rawSecret : undefined,
    balance: input.balance,
    balances: input.balances,
    tags: input.tags,
    notes: input.notes,
    actionType: input.actionType,
    isAutoSave: input.isAutoSave,
    autoSaveEnabled: input.autoSaveEnabled,
    getAutoSaveToggle: input.getAutoSaveToggle,
    skipRemoteSync: input.skipRemoteSync,
  })
}
