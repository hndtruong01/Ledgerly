// lib/sync.ts — Client HTTP write-through adapter for /api/addresses and /api/settings (strictly public metadata)

import { isValidBitcoinAddress } from '@/lib/btc'
import { isValidSolanaAddress } from '@/lib/chains/solana'
import { isValidTronAddress } from '@/lib/chains/tron'
import { isPublicEvmAddress } from '@/lib/rpc'
import { refreshSecretsStatusCache } from '@/lib/secret-status-client'
import { hydrateDeletedWalletIdsFromServer, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import type {
  ChainConfig, ChainRpcMap, Erc20TokenConfig, PersistedBalanceSnapshot, RemoteAddressDto, SeenInEntry, StoredContractType, WalletSaveActionType, WalletStorageOrigin,
} from '@/types/wallet'

export interface CreateRemoteAddressInput {
  id: string; label: string; runId?: string; chain: string; address: string
  type?: 'watch' | 'seed' | 'key'; tracked: boolean; trackedAt?: string | null
  tags?: string[]; listIds?: string[]; note?: string; contractType?: StoredContractType
  chainTypes?: Record<string, StoredContractType>; seenIn?: SeenInEntry[]
  balance?: PersistedBalanceSnapshot | null; actionType?: WalletSaveActionType; autoSaveEnabled?: boolean
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface UpdateRemoteAddressInput {
  id: string; runId?: string; chain?: string; address?: string; label?: string
  type?: 'watch' | 'seed' | 'key'; storageOrigin?: WalletStorageOrigin; tracked?: boolean; trackedAt?: string | null
  tags?: string[]; replaceTags?: boolean; listIds?: string[]; replaceListIds?: boolean
  note?: string; contractType?: StoredContractType; chainTypes?: Record<string, StoredContractType>
  seenIn?: SeenInEntry[]; balance?: PersistedBalanceSnapshot
  isInternalBatch?: boolean; isVaultRecovery?: boolean
}

export interface RemoteAppSettingsPayload {
  key: 'global'
  customChains: ChainConfig[]
  rpcUrls: ChainRpcMap
  tokens: Erc20TokenConfig[]
  allowLinkAutostart?: boolean
  autostartDelaySeconds?: number
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}

const sanitizeBalanceSnapshot = (b: PersistedBalanceSnapshot): PersistedBalanceSnapshot => ({
  eth: { raw: String(b.eth.raw), formatted: String(b.eth.formatted) },
  usdt: { raw: String(b.usdt.raw), formatted: String(b.usdt.formatted) },
  usdc: { raw: String(b.usdc.raw), formatted: String(b.usdc.formatted) },
  ...(b.symbol ? { symbol: String(b.symbol) } : {}),
  status: b.status,
  endpoint: String(b.endpoint || ''),
  blockNumber: typeof b.blockNumber === 'number' ? b.blockNumber : null,
  checkedAt: String(b.checkedAt),
  ...(typeof b.confirmedSats === 'number' ? { confirmedSats: b.confirmedSats } : {}),
  ...(typeof b.unconfirmedSats === 'number' ? { unconfirmedSats: b.unconfirmedSats } : {}),
  ...(b.lastErrorAt ? { lastErrorAt: String(b.lastErrorAt) } : {}),
})

const extractErrorText = (raw: unknown, status: number): string => {
  if (typeof raw === 'object' && raw !== null && 'error' in raw && typeof raw.error === 'string' && raw.error) {
    return raw.error
  }
  return `HTTP ${status}`
}

export const buildSafeAddressPostBody = (input: CreateRemoteAddressInput): string => {
  const cleanAddress: string = input.address.trim()
  if (
    !isPublicEvmAddress(cleanAddress) &&
    !isValidBitcoinAddress(cleanAddress) &&
    !isValidTronAddress(cleanAddress) &&
    !isValidSolanaAddress(cleanAddress) &&
    cleanAddress.length < 16
  ) {
    throw new Error('Cannot sync invalid public address')
  }
  const safePayload: CreateRemoteAddressInput = {
    id: input.id.trim(),
    label: input.label.trim(),
    ...(input.runId ? { runId: input.runId.trim() } : {}),
    chain: input.chain.trim().toLowerCase(),
    address: cleanAddress,
    ...(input.type ? { type: input.type } : {}),
    tracked: Boolean(input.tracked),
    ...(input.trackedAt !== undefined ? { trackedAt: input.trackedAt } : {}),
    ...(input.tags && input.tags.length > 0 ? { tags: input.tags.slice(0, 20) } : {}),
    ...(input.listIds && input.listIds.length > 0 ? { listIds: input.listIds } : {}),
    ...(input.note !== undefined ? { note: input.note.trim() } : {}),
    ...(input.contractType ? { contractType: input.contractType } : {}),
    ...(input.chainTypes && Object.keys(input.chainTypes).length > 0 ? { chainTypes: input.chainTypes } : {}),
    ...(input.seenIn && input.seenIn.length > 0 ? { seenIn: input.seenIn.slice(0, 20) } : {}),
    ...(input.balance ? { balance: sanitizeBalanceSnapshot(input.balance) } : {}),
    ...(input.actionType ? { actionType: input.actionType } : {}),
    ...(input.autoSaveEnabled !== undefined ? { autoSaveEnabled: Boolean(input.autoSaveEnabled) } : {}),
    ...(input.isInternalBatch !== undefined ? { isInternalBatch: input.isInternalBatch } : {}),
    ...(input.isVaultRecovery !== undefined ? { isVaultRecovery: input.isVaultRecovery } : {}),
  }
  return JSON.stringify(safePayload)
}

export const buildSafeSettingsPutBody = (input: {
  customChains: ChainConfig[]
  rpcUrls: ChainRpcMap
  tokens: Erc20TokenConfig[]
  allowLinkAutostart?: boolean
  autostartDelaySeconds?: number
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}): string => {
  const safePayload: RemoteAppSettingsPayload = {
    key: 'global',
    customChains: input.customChains.map((c) => ({
      id: c.id, name: c.name, chainId: c.chainId, symbol: c.symbol, defaultRpcUrl: c.defaultRpcUrl, isCustom: Boolean(c.isCustom),
    })),
    rpcUrls: { ...input.rpcUrls },
    tokens: input.tokens.map((t) => ({
      id: t.id, chain: t.chain, contractAddress: t.contractAddress, symbol: t.symbol, decimals: t.decimals, ...(t.name ? { name: t.name } : {}),
    })),
    ...(input.allowLinkAutostart !== undefined ? { allowLinkAutostart: input.allowLinkAutostart } : {}),
    ...(input.autostartDelaySeconds !== undefined ? { autostartDelaySeconds: input.autostartDelaySeconds } : {}),
    ...(input.rollingBufferCap !== undefined ? { rollingBufferCap: input.rollingBufferCap } : {}),
    ...(input.saveResultsToSheet !== undefined ? { saveResultsToSheet: input.saveResultsToSheet } : {}),
  }
  return JSON.stringify(safePayload)
}

export const fetchRemoteAddresses = async (): Promise<RemoteAddressDto[]> => {
  const [response] = await Promise.all([
    fetch('/api/addresses', {
      method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' },
    }),
    refreshSecretsStatusCache({ force: true }),
  ])
  if (!response.ok) {
    const errBody: unknown = await response.json().catch(() => null)
    throw new Error(extractErrorText(errBody, response.status))
  }
  const data: { addresses?: RemoteAddressDto[]; deletedIds?: string[]; migratedIds?: string[] } = await response.json()
  if (Array.isArray(data.deletedIds)) hydrateDeletedWalletIdsFromServer(data.deletedIds)
  if (Array.isArray(data.migratedIds) && data.migratedIds.length > 0) recordWalletOrigins(data.migratedIds, 'sheet')
  const list = Array.isArray(data.addresses) ? data.addresses : []
  for (const dto of list) recordWalletOrigins([dto.id, dto.address], 'mongodb')
  return list
}

export const postRemoteAddress = async (
  input: CreateRemoteAddressInput
): Promise<{ dto: RemoteAddressDto | null; requestBodyJson: string }> => {
  const requestBodyJson: string = buildSafeAddressPostBody(input)
  const response: Response = await fetch('/api/addresses', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: requestBodyJson,
  })
  if (response.status === 409) return { dto: null, requestBodyJson }
  if (!response.ok) {
    const errBody: unknown = await response.json().catch(() => null)
    throw new Error(extractErrorText(errBody, response.status))
  }
  const data: { address?: RemoteAddressDto | null } = await response.json()
  return { dto: data.address ?? null, requestBodyJson }
}

export const patchRemoteAddress = async (input: UpdateRemoteAddressInput): Promise<RemoteAddressDto> => {
  const safePayload: UpdateRemoteAddressInput = {
    id: input.id.trim(),
    ...(input.runId ? { runId: input.runId.trim() } : {}),
    ...(input.chain ? { chain: input.chain.trim().toLowerCase() } : {}),
    ...(input.address ? { address: input.address.trim() } : {}),
    ...(input.label !== undefined ? { label: input.label.trim() } : {}),
    ...(input.type ? { type: input.type } : {}),
    ...(input.tracked !== undefined ? { tracked: Boolean(input.tracked) } : {}),
    ...(input.trackedAt !== undefined ? { trackedAt: input.trackedAt } : {}),
    ...(input.tags !== undefined ? { tags: input.tags.slice(0, 20) } : {}),
    ...(input.replaceTags !== undefined ? { replaceTags: Boolean(input.replaceTags) } : {}),
    ...(input.listIds !== undefined ? { listIds: input.listIds } : {}),
    ...(input.replaceListIds !== undefined ? { replaceListIds: Boolean(input.replaceListIds) } : {}),
    ...(input.note !== undefined ? { note: input.note.trim() } : {}),
    ...(input.contractType ? { contractType: input.contractType } : {}),
    ...(input.chainTypes && Object.keys(input.chainTypes).length > 0 ? { chainTypes: input.chainTypes } : {}),
    ...(input.seenIn !== undefined ? { seenIn: input.seenIn.slice(0, 20) } : {}),
    ...(input.balance !== undefined ? { balance: sanitizeBalanceSnapshot(input.balance) } : {}),
    ...(input.isInternalBatch !== undefined ? { isInternalBatch: input.isInternalBatch } : {}),
    ...(input.isVaultRecovery !== undefined ? { isVaultRecovery: input.isVaultRecovery } : {}),
  }
  const response: Response = await fetch('/api/addresses', {
    method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(safePayload),
  })
  if (!response.ok) {
    const errBody: unknown = await response.json().catch(() => null)
    throw new Error(extractErrorText(errBody, response.status))
  }
  const data: { address: RemoteAddressDto } = await response.json()
  return data.address
}

export const deleteRemoteAddress = async (id: string, address?: string): Promise<void> => {
  const qs = new URLSearchParams({ id: id.trim() })
  if (address?.trim()) qs.set('address', address.trim())
  const response: Response = await fetch(`/api/addresses?${qs.toString()}`, {
    method: 'DELETE', credentials: 'same-origin',
  })
  if (response.status === 404) return
  if (!response.ok) {
    const errBody: unknown = await response.json().catch(() => null)
    throw new Error(extractErrorText(errBody, response.status))
  }
}

export const fetchRemoteSettings = async (): Promise<RemoteAppSettingsPayload> => {
  const response: Response = await fetch('/api/settings', {
    method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const errBody: unknown = await response.json().catch(() => null)
    throw new Error(extractErrorText(errBody, response.status))
  }
  const data: { settings: RemoteAppSettingsPayload } = await response.json()
  if (typeof window !== 'undefined' && data.settings) {
    if (typeof data.settings.allowLinkAutostart === 'boolean') {
      try { window.localStorage.setItem('ledgerly.allow_link_autostart', data.settings.allowLinkAutostart ? 'true' : 'false') } catch {}
    }
    if (typeof data.settings.autostartDelaySeconds === 'number') {
      try { window.localStorage.setItem('ledgerly.autostart_delay_seconds', String(data.settings.autostartDelaySeconds)) } catch {}
    }
    if (typeof data.settings.rollingBufferCap === 'number') {
      try { window.localStorage.setItem('ledgerly.rolling_buffer_cap.v1', String(data.settings.rollingBufferCap)) } catch {}
    }
    if (typeof data.settings.saveResultsToSheet === 'boolean') {
      try { window.localStorage.setItem('ledgerly.save_results_to_sheet', data.settings.saveResultsToSheet ? 'true' : 'false') } catch {}
    }
  }
  return data.settings
}

export const putRemoteSettings = async (input: {
  customChains: ChainConfig[]
  rpcUrls: ChainRpcMap
  tokens: Erc20TokenConfig[]
  allowLinkAutostart?: boolean
  autostartDelaySeconds?: number
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}): Promise<{ settings: RemoteAppSettingsPayload; requestBodyJson: string }> => {
  const requestBodyJson: string = buildSafeSettingsPutBody(input)
  const response: Response = await fetch('/api/settings', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: requestBodyJson,
  })
  if (!response.ok) {
    const errBody: unknown = await response.json().catch(() => null)
    throw new Error(extractErrorText(errBody, response.status))
  }
  const data: { settings: RemoteAppSettingsPayload } = await response.json()
  return { settings: data.settings, requestBodyJson }
}


