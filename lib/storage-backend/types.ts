// lib/storage-backend/types.ts — StorageBackend interface (save, updateBalance, list, revealSecret) and per-source storage mode types
import type {
  BulkSaveOptions,
  BulkSaveProgress,
  BulkWalletSaveItem,
} from '@/lib/bulk-sync-client'
import type { RemoteSecretResponse } from '@/lib/secret-client'
import type { UpdateRemoteAddressInput } from '@/lib/sync'
import type { RemoteAddressDto } from '@/types/wallet'

export type StorageBackendId = 'mongodb' | 'sheet' | 'both'

export type ConfigurableStorageSource = 'vanity' | 'wordlist' | 'wallets'

export type StorageSaveSource =
  | ConfigurableStorageSource
  | 'import'
  | 'recover'
  | 'manual'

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
