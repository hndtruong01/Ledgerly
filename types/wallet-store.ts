// types/wallet-store.ts — Backup, soft-delete, watchlist bulk input/result, and Zustand WalletStoreState types
import type { BitcoinAddressType } from '@/lib/btc'
import type {
  ChainConfig,
  ChainFamily,
  ChainRpcMap,
  CreateWalletInput,
  EncryptedSecretRecord,
  Erc20TokenConfig,
  PersistedBalanceSnapshot,
  RemoteAddressDto,
  SeenInEntry,
  StoredContractType,
  SyncStatus,
  TrackedAddress,
  Wallet,
  WalletBatchRecord,
  WalletSecretPayload,
} from '@/types/wallet'

export interface VaultBackupPayload {
  schemaVersion: 1
  exportedAt: string
  wallets: Wallet[]
  trackedAddresses: TrackedAddress[]
  customChains: ChainConfig[]
  rpcUrls: ChainRpcMap
  tokens: Erc20TokenConfig[]
  encryptedVault: {
    vaultVerifier: EncryptedSecretRecord | null
    encryptedSecrets: Record<string, EncryptedSecretRecord>
  }
}

export interface BackupPreviewSummary {
  walletCount: number
  seedWalletCount: number
  keyWalletCount: number
  trackedAddressCount: number
  customChainCount: number
  tokenCount: number
  encryptedSecretCount: number
  isVaultUnprotected: boolean
}

export interface SoftDeletedWalletBatch {
  wallets: Wallet[]
  trackedAddresses: TrackedAddress[]
  encryptedSecrets: Record<string, EncryptedSecretRecord>
  ramSecrets: Record<string, WalletSecretPayload>
}

export interface WatchlistBulkItemInput {
  label: string
  chain: string
  chainFamily?: ChainFamily
  addressType?: BitcoinAddressType
  address: string
  batchTag?: string
  runId?: string
  track?: boolean
  trackedAt?: string | null
  balance?: PersistedBalanceSnapshot | null
  tags?: string[]
  listIds?: string[]
  note?: string
  contractType?: StoredContractType
  chainTypes?: Record<string, StoredContractType>
  seenIn?: SeenInEntry[]
  sourceWalletId?: string
  isInternalBatch?: boolean
  isVaultRecovery?: boolean
}

export interface WatchlistBulkSaveResult {
  addedItems: TrackedAddress[]
  allowedCount: number
  excessCount: number
  warningMessage: string | null
  processed: number
  succeeded: number
  failed: number
}

export interface WalletStoreState {
  wallets: Wallet[]
  trackedAddresses: TrackedAddress[]
  batches: WalletBatchRecord[]
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
  encryptedSecrets: Record<string, EncryptedSecretRecord>
  vaultVerifier: EncryptedSecretRecord | null
  isUnlocked: boolean
  syncStatus: SyncStatus
  syncError: string | null
  hasUploadedInitialLocal: boolean
  isRemoteCacheFresh: boolean
  lastPostBodyLog: string | null
  rpcUrls: ChainRpcMap
  setupMasterPassword: (password: string) => Promise<void>
  unlockVault: (password: string) => Promise<boolean>
  lockVault: () => void
  markRemoteCacheDirty: () => void
  syncWithMongo: (options?: { force?: boolean }) => Promise<void>
  uploadLocalAddressesOnce: () => Promise<void>
  addWallet: (input: CreateWalletInput) => Promise<Wallet>
  addWatchAddress: (input: WatchlistBulkItemInput) => Promise<TrackedAddress>
  addWatchAddressesBulk: (
    items: readonly WatchlistBulkItemInput[],
    options?: {
      chunkSize?: number
      enforceCap?: boolean
      maxCap?: number
      customFetch?: typeof fetch
      onProgress?: (p: {
        processed: number
        total: number
        succeeded: number
        failed: number
        failures: Array<{ address?: string; error: string }>
      }) => void
    },
  ) => Promise<WatchlistBulkSaveResult>
  updateWalletLabel: (id: string, label: string) => Promise<void>
  updateWalletTags: (id: string, tags: string[]) => Promise<void>
  updateAddressBalance: (params: {
    id?: string | null
    chain: string
    address: string
    label?: string
    storageOrigin?: 'mongodb' | 'sheet'
    balance: PersistedBalanceSnapshot
  }) => Promise<RemoteAddressDto | null>
  setWalletChainType: (params: {
    address: string
    chainFamily: ChainFamily
    chain: string
    contractType: StoredContractType
  }) => void
  removeWallet: (id: string) => void
  softDeleteBulk: (walletIds: string[], trackedIds: string[], options?: { skipRemote?: boolean }) => SoftDeletedWalletBatch
  restoreSoftDeletedBulk: (snapshot: SoftDeletedWalletBatch) => Promise<void>
  toggleTrackedAddress: (input: {
    address: string
    chain: string
    label: string
    derivationPath?: string
    derivationIndex?: number
    sourceWalletId?: string
    runId?: string
    isInternalBatch?: boolean
    isVaultRecovery?: boolean
  }) => void
  removeTrackedAddress: (id: string) => void
  untrackWatchlistIds: (ids: readonly string[]) => Promise<number>
  markBackupExported: (batchId?: string) => string
  setWalletVerifiedRestore: (walletId: string, verified: boolean) => void
  addCustomChain: (chain: Omit<ChainConfig, 'isCustom'>) => void
  removeCustomChain: (chainIdKey: string) => void
  addToken: (token: Omit<Erc20TokenConfig, 'id'>) => void
  removeToken: (id: string) => void
  importBackup: (payload: VaultBackupPayload, mode: 'merge' | 'replace', masterPassword: string) => Promise<void>
  revealSecret: (id: string) => WalletSecretPayload | null
  clearSecrets: () => void
  removeLocalSecrets: (walletIds: string[]) => void
  setRpcUrl: (chain: string, url: string) => void
  resetRpcUrls: () => void
}
