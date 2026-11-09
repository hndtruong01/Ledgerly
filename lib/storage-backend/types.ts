// lib/storage-backend/types.ts — StorageBackend interface (save, updateBalance, list, revealSecret) and source types
import type {
  BulkSaveOptions,
  BulkSaveProgress,
  BulkWalletSaveItem,
} from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import type { RemoteAddressDto } from '@/types/wallet'

export type StorageBackendId = 'mongodb' | 'sheet'

export type FixedStorageSource =
  | 'vanity'
  | 'wordlist'
  | 'import'
  | 'recover'
  | 'manual'
  | 'derive'
  | 'safe-wallet'
  | 'wallets'

export type StorageSaveSource = FixedStorageSource

export interface StorageSaveOptions extends BulkSaveOptions {
  source?: StorageSaveSource
}

export interface StorageBackend {
  readonly id: StorageBackendId
  save: (
    items: readonly BulkWalletSaveItem[],
    onProgress?: (progress: BulkSaveProgress) => void,
    options?: StorageSaveOptions,
  ) => Promise<BulkSaveProgress>
  updateBalance: (input: UpdateRemoteAddressInput) => Promise<RemoteAddressDto>
  list: () => Promise<RemoteAddressDto[]>
  revealSecret: (walletId: string) => Promise<RemoteSecretResponse | null>
}
