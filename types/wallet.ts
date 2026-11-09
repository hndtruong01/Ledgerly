// types/wallet.ts — Domain types for wallets, chainFamily, registry chains, batches, ERC-20 tokens, tags, createdAt/updatedAt, and MongoDB sync

import type { BitcoinAddressType } from '@/lib/btc'

export type { BitcoinAddressType }
export type ChainFamily = 'evm' | 'bitcoin' | 'solana' | 'tron' | 'ed25519' | 'cosmos' | 'xrp'
export type BuiltinChainId = 'ethereum' | 'bnb' | 'polygon' | 'arbitrum' | 'base' | 'optimism' | 'avalanche' | 'bitcoin' | 'litecoin' | 'dogecoin' | 'bitcoincash' | 'solana' | 'near' | 'aptos' | 'sui' | 'ton' | 'stellar' | 'tron' | 'cosmos' | 'xrp'
export type SupportedChain = BuiltinChainId | (string & {})
export type MnemonicWordCount = 12 | 24
export type ChainRpcMap = Record<string, string>
export type SyncStatus = 'online' | 'offline' | 'syncing'
export type PersistedBalanceStatus = 'ok' | 'zero' | 'error' | 'rate_limited'
export type WalletType = 'seed' | 'key'
export type WalletStorageOrigin = 'mongodb' | 'sheet'
export type SecretStorageState = 'stored' | 'missing' | 'watch-only'
export type WalletActivityState = 'Fresh' | 'Active'
export type StoredContractType = 'EOA' | 'Contract' | 'Address' | 'Unchecked'
export type NamedListColor = 'emerald' | 'sky' | 'amber' | 'violet' | 'rose' | 'indigo' | 'cyan'

export interface PersistedTokenAmount { raw: string; formatted: string }

export interface PersistedBalanceSnapshot {
  eth: PersistedTokenAmount; usdt: PersistedTokenAmount; usdc: PersistedTokenAmount
  chain?: string; symbol?: string; status: PersistedBalanceStatus
  endpoint: string; blockNumber: number | null; checkedAt: string
  lastErrorAt?: string; confirmedSats?: number; unconfirmedSats?: number
  nonce?: number; hasCode?: boolean; txCount?: number; activityState?: WalletActivityState
}

export interface ChainConfig {
  id: string; name: string; family?: ChainFamily; chainId: number; symbol: string
  decimals?: number; defaultRpcUrl: string; rpcUrls?: string[]; explorerUrl?: string
  color?: string; isCustom?: boolean
}

export interface ChainConnectivityResult {
  chainIdHex: string; chainIdNumber: number; blockNumber: number; latencyMs: number; ok: boolean; error: string | null
}

export interface EncryptedSecretRecord {
  version: 1; algorithm: 'AES-GCM'; kdf: 'PBKDF2-SHA256'; iterations: number; salt: string; iv: string; ciphertext: string
}

export interface WalletBatchRecord {
  id: string; name: string; createdAt: string; count: number; secretType: WalletType
  chainFamily: ChainFamily; addressType?: BitcoinAddressType
  backupStatus: 'not_backed_up' | 'exported'; exportedAt: string | null
}

export interface Wallet {
  id: string; label: string; batchId?: string; batchTag?: string; runId?: string; source?: string; specialScore?: number
  chain: string; chains?: string[]; chainFamily: ChainFamily; addressType?: BitcoinAddressType
  address: string; derivationPath: string; type: WalletType; storageOrigin?: WalletStorageOrigin
  createdAt: string; updatedAt?: string; hasSecret: boolean
  exportedAt?: string | null; verifiedRestore?: boolean; notes?: string; tags?: string[]; listIds?: string[]
  chainTypes?: Record<string, StoredContractType>
  balance?: PersistedBalanceSnapshot | null; balances?: Record<string, PersistedBalanceSnapshot>
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface PersistedWalletRecord extends Wallet { encryptedSecret: EncryptedSecretRecord | null }

export interface SeenInEntry {
  hash: string; block: number; time: string; value: string; symbol: string
  direction: 'In' | 'Out'; counterparty: string; gasPrice: string; source: 'Activity'
}

export interface TrackedAddress {
  id: string; label: string; batchId?: string; chain: string; chains?: string[]; chainFamily?: ChainFamily
  addressType?: BitcoinAddressType; address: string; type?: 'watch'; runId?: string; storageOrigin?: WalletStorageOrigin
  derivationPath?: string; derivationIndex?: number; sourceWalletId?: string
  tracked: boolean; trackedAt?: string | null; createdAt: string; updatedAt?: string; tags?: string[]; listIds?: string[]; note?: string
  contractType?: StoredContractType; chainTypes?: Record<string, StoredContractType>
  seenIn?: SeenInEntry[]; balance?: PersistedBalanceSnapshot | null; balances?: Record<string, PersistedBalanceSnapshot>
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface RemoteAddressDto {
  id: string; label: string; chain: string; chains?: string[]; chainFamily?: ChainFamily
  address: string; type?: 'watch' | 'seed' | 'key'; derivationPath?: string; storageOrigin?: WalletStorageOrigin
  runId?: string; source?: string; specialScore?: number; tracked: boolean; trackedAt?: string | null
  createdAt: string; updatedAt?: string; tags?: string[]; listIds?: string[]; note?: string
  contractType?: StoredContractType; chainTypes?: Record<string, StoredContractType>
  seenIn?: SeenInEntry[]; balance?: PersistedBalanceSnapshot | null; balances?: Record<string, PersistedBalanceSnapshot>
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface Erc20TokenConfig {
  id: string; chain: string; contractAddress: string; symbol: string; decimals: number; name?: string
}

export interface TokenBalanceEntry {
  tokenId: string; symbol: string; contractAddress: string; formatted: string | null; error: string | null
}

export interface WalletSecretPayload {
  id: string; type: WalletType; secret: string; seedPhrase?: string; privateKey?: string; wif?: string
}

export type WalletSaveActionType = 'manual-save' | 'auto-save-on-match'

export interface CreateWalletInput {
  id?: string; label: string; labelPrefix?: string; batchId?: string; runId?: string; index?: number; batchTag?: string
  chain: string; chains?: string[]; chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  address: string; derivationPath?: string; type?: WalletType; storageOrigin?: WalletStorageOrigin; secret?: string
  seedPhrase?: string; privateKey?: string; wif?: string
  actionType?: WalletSaveActionType; isAutoSave?: boolean; autoSaveEnabled?: boolean; getAutoSaveToggle?: () => boolean; skipRemoteSync?: boolean
  notes?: string; tags?: string[]; listIds?: string[]; chainTypes?: Record<string, StoredContractType>
  balance?: PersistedBalanceSnapshot | null; balances?: Record<string, PersistedBalanceSnapshot>
  createdAt?: string; updatedAt?: string; isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface DerivedWalletPreview {
  address: string; derivationPath: string; isValid: boolean; error: string | null
}

export type BalanceStatus = 'idle' | 'loading' | 'success' | 'error'
export type ShortBalanceStatus = 'Not checked' | 'OK' | 'Rate limited' | 'Offline'

export interface RowBalanceState {
  eth: string | null; usdt: string | null; usdc: string | null; symbol?: string
  status: ShortBalanceStatus; isRefreshing?: boolean; retryTime?: string | null
  errorTooltip: string | null; updatedAt: string | null; isStale: boolean
  endpointUsed: string | null; blockNumber: number | null; snapshot?: PersistedBalanceSnapshot
  nonce?: number | null; hasCode?: boolean; txCount?: number | null; activityState?: WalletActivityState
  syncFailed?: boolean
}

export interface UnifiedWalletRow {
  rowKey: string; walletId: string | null; trackedId: string | null; label: string
  batchId: string | null; batchTag: string; runId?: string | null; address: string; chain: string; chains?: string[]
  chainFamily: ChainFamily; addressType?: BitcoinAddressType; chainTypes?: Record<string, StoredContractType>
  notes?: string; tags?: string[]; listIds?: string[]; derivationPath: string; walletType: 'seed' | 'key' | 'watch'
  storageOrigin?: WalletStorageOrigin; secretState: SecretStorageState; hasSecret: boolean; isSeedWallet: boolean; isTracked: boolean; trackedAt?: string | null
  createdAt: string; updatedAt: string; exportedAt: string | null; verifiedRestore: boolean
  persistedBalance?: PersistedBalanceSnapshot | null; persistedBalances?: Record<string, PersistedBalanceSnapshot>
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export const hasPositiveBalance = (b?: RowBalanceState): boolean =>
  Boolean(b && ((parseFloat(b.eth || '0') || 0) > 0 || (parseFloat(b.usdt || '0') || 0) > 0 || (parseFloat(b.usdc || '0') || 0) > 0))

export interface AddressChainBalanceRow {
  rowKey: string; targetId: string; label: string; address: string; chain: string
  nativeSymbol: string; nativeFormatted: string | null; tokenBalances: TokenBalanceEntry[]
  status: BalanceStatus; error: string | null; updatedAt: string | null
  endpointUsed?: string | null; blockNumber?: number | null; latencyMs?: number | null
}

export interface FetchBalanceResult {
  rawWei: string; formatted: string; symbol: string; rpcUrl: string
  endpointUsed?: string; blockNumber?: number; latencyMs?: number; fetchedAt: string
  nonce?: number; hasCode?: boolean; txCount?: number; activityState?: WalletActivityState
}

export interface VaultBackupPayload {
  schemaVersion: 1; exportedAt: string; wallets: Wallet[]; trackedAddresses: TrackedAddress[]
  customChains: ChainConfig[]; rpcUrls: ChainRpcMap; tokens: Erc20TokenConfig[]
  encryptedVault: { vaultVerifier: EncryptedSecretRecord | null; encryptedSecrets: Record<string, EncryptedSecretRecord> }
}

export interface BackupPreviewSummary {
  walletCount: number; seedWalletCount: number; keyWalletCount: number; trackedAddressCount: number
  customChainCount: number; tokenCount: number; encryptedSecretCount: number; isVaultUnprotected: boolean
}

export interface SoftDeletedWalletBatch {
  wallets: Wallet[]; trackedAddresses: TrackedAddress[]
  encryptedSecrets: Record<string, EncryptedSecretRecord>; ramSecrets: Record<string, WalletSecretPayload>
}

export interface WatchlistBulkItemInput {
  label: string; chain: string; chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  address: string; batchTag?: string; runId?: string; track?: boolean; trackedAt?: string | null
  balance?: PersistedBalanceSnapshot | null; tags?: string[]; listIds?: string[]; note?: string
  contractType?: StoredContractType; chainTypes?: Record<string, StoredContractType>; seenIn?: SeenInEntry[]; sourceWalletId?: string
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface WatchlistBulkSaveResult {
  addedItems: TrackedAddress[]; allowedCount: number; excessCount: number
  warningMessage: string | null; processed: number; succeeded: number; failed: number
}

export interface WalletStoreState {
  wallets: Wallet[]; trackedAddresses: TrackedAddress[]; batches: WalletBatchRecord[]
  customChains: ChainConfig[]; tokens: Erc20TokenConfig[]
  encryptedSecrets: Record<string, EncryptedSecretRecord>; vaultVerifier: EncryptedSecretRecord | null
  isUnlocked: boolean; syncStatus: SyncStatus; syncError: string | null
  hasUploadedInitialLocal: boolean; isRemoteCacheFresh: boolean; lastPostBodyLog: string | null; rpcUrls: ChainRpcMap
  setupMasterPassword: (password: string) => Promise<void>
  unlockVault: (password: string) => Promise<boolean>
  lockVault: () => void
  markRemoteCacheDirty: () => void
  syncWithMongo: (options?: { force?: boolean }) => Promise<void>
  uploadLocalAddressesOnce: () => Promise<void>
  addWallet: (input: CreateWalletInput) => Promise<Wallet>
  addWatchAddress: (input: WatchlistBulkItemInput) => Promise<TrackedAddress>
  addWatchAddressesBulk: (items: readonly WatchlistBulkItemInput[], options?: { chunkSize?: number; enforceCap?: boolean; maxCap?: number; customFetch?: typeof fetch; onProgress?: (p: { processed: number; total: number; succeeded: number; failed: number; failures: Array<{ address?: string; error: string }> }) => void }) => Promise<WatchlistBulkSaveResult>
  updateWalletLabel: (id: string, label: string) => Promise<void>
  updateWalletTags: (id: string, tags: string[]) => Promise<void>
  updateAddressBalance: (params: {
    id?: string | null; chain: string; address: string; label?: string; balance: PersistedBalanceSnapshot
  }) => Promise<RemoteAddressDto | null>
  setWalletChainType: (params: {
    address: string; chainFamily: ChainFamily; chain: string; contractType: StoredContractType
  }) => void
  removeWallet: (id: string) => void
  softDeleteBulk: (walletIds: string[], trackedIds: string[], options?: { skipRemote?: boolean }) => SoftDeletedWalletBatch
  restoreSoftDeletedBulk: (snapshot: SoftDeletedWalletBatch) => Promise<void>
  toggleTrackedAddress: (input: {
    address: string; chain: string; label: string; derivationPath?: string; derivationIndex?: number; sourceWalletId?: string; runId?: string
    isInternalBatch?: boolean; isVaultRecovery?: boolean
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

