// types/wallet.ts — Domain types for wallets, chainFamily, registry chains, batches, ERC-20 tokens, tags, createdAt/updatedAt, and MongoDB sync
import type { BitcoinAddressType } from '@/lib/btc'

export type { BitcoinAddressType }
export type {
  BackupPreviewSummary,
  SoftDeletedWalletBatch,
  VaultBackupPayload,
  WalletStoreState,
  WatchlistBulkItemInput,
  WatchlistBulkSaveResult,
} from '@/types/wallet-store'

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
export type StoredContractType = 'EOA' | 'Contract' | 'Address' | 'Unchecked' | 'pending' | 'Unknown'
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
  address: string; derivationPath: string; type: WalletType; wordCount?: MnemonicWordCount; storageOrigin?: WalletStorageOrigin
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
  address: string; type?: 'watch' | 'seed' | 'key'; wordCount?: MnemonicWordCount; derivationPath?: string; storageOrigin?: WalletStorageOrigin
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
  address: string; derivationPath?: string; type?: WalletType; wordCount?: MnemonicWordCount; storageOrigin?: WalletStorageOrigin; secret?: string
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
  batchId: string | null; batchTag: string; runId?: string | null; source?: string; address: string; chain: string; chains?: string[]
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
