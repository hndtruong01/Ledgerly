// lib/sheets/owner-balance-writer.ts — Owner-store balance router (Sheet updateBalances vs MongoDB PATCH) with failure-safe checkStatus handling
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { classifyRpcError } from '@/lib/rpc-queue'
import {
  sheetUpdateBalances,
  type SheetBalanceUpdateItem,
  type SheetCheckStatus,
} from '@/lib/sheets/client'
import { recordWalletOrigins, resolveWalletStorageOrigin } from '@/lib/sheets/wallet-origin'
import { getInMemorySheetWallets, updateWalletBalanceInSheetCache } from '@/lib/sheets/wallets-sync'
import { patchRemoteAddress, type UpdateRemoteAddressInput } from '@/lib/sync'
import { nowVietnamIsoString, toVietnamIsoString } from '@/lib/time-vn'
import type { PersistedBalanceSnapshot, RemoteAddressDto, WalletStorageOrigin } from '@/types/wallet'

export interface OwnerBalanceWriteInput extends UpdateRemoteAddressInput {
  storageOrigin?: WalletStorageOrigin
  errorText?: string | null
}

export const isFailedBalanceSnapshot = (snap?: PersistedBalanceSnapshot | null): boolean =>
  Boolean(snap && (snap.status === 'error' || snap.status === 'rate_limited'))

const isNonZeroPriorAmount = (fmt?: string): boolean => {
  const clean = (fmt ?? '').trim()
  if (!clean) return false
  const num = Number.parseFloat(clean)
  return Number.isFinite(num) && num > 0
}

export const sanitizeFailureBalanceSnapshot = (
  existing: PersistedBalanceSnapshot | null | undefined,
  incoming: PersistedBalanceSnapshot,
  chainSlug?: string,
): PersistedBalanceSnapshot => {
  const symbol = incoming.symbol ?? existing?.symbol ?? (chainSlug ? getChainRegistryEntry(chainSlug).symbol : undefined)
  if (!isFailedBalanceSnapshot(incoming)) {
    return { ...incoming, ...(chainSlug ? { chain: chainSlug } : {}), ...(symbol ? { symbol } : {}) }
  }
  const hasExisting = Boolean(existing && existing.eth.formatted.trim() !== '')
  const keepIncomingNonZero = !existing && isNonZeroPriorAmount(incoming.eth.formatted)
  const eth = hasExisting && existing ? { raw: existing.eth.raw, formatted: existing.eth.formatted } : keepIncomingNonZero ? { raw: incoming.eth.raw, formatted: incoming.eth.formatted } : { raw: '', formatted: '' }
  const usdt = hasExisting && existing ? { raw: existing.usdt.raw, formatted: existing.usdt.formatted } : keepIncomingNonZero ? { raw: incoming.usdt.raw, formatted: incoming.usdt.formatted } : { raw: '', formatted: '' }
  const usdc = hasExisting && existing ? { raw: existing.usdc.raw, formatted: existing.usdc.formatted } : keepIncomingNonZero ? { raw: incoming.usdc.raw, formatted: incoming.usdc.formatted } : { raw: '', formatted: '' }
  const nowIso = incoming.lastErrorAt ? toVietnamIsoString(incoming.lastErrorAt) : incoming.checkedAt ? toVietnamIsoString(incoming.checkedAt) : nowVietnamIsoString()
  return {
    eth, usdt, usdc,
    ...(chainSlug ? { chain: chainSlug } : existing?.chain ? { chain: existing.chain } : {}),
    ...(symbol ? { symbol } : {}),
    status: incoming.status,
    endpoint: existing?.endpoint || incoming.endpoint || '',
    blockNumber: existing?.blockNumber ?? incoming.blockNumber ?? null,
    checkedAt: existing?.checkedAt || incoming.checkedAt || nowIso,
    lastErrorAt: nowIso,
    ...(existing?.confirmedSats !== undefined ? { confirmedSats: existing.confirmedSats } : {}),
    ...(existing?.unconfirmedSats !== undefined ? { unconfirmedSats: existing.unconfirmedSats } : {}),
  }
}

export const resolveWalletOwnerForBalance = (params: {
  id?: string | null
  address?: string | null
  storageOrigin?: WalletStorageOrigin
}): { owner: WalletStorageOrigin; resolvedId: string; existingSheetDto: RemoteAddressDto | null } => {
  const cleanId = (params.id ?? '').trim(), cleanAddr = (params.address ?? '').trim()
  const idLower = cleanId.toLowerCase(), addrLower = cleanAddr.toLowerCase()
  const existingSheetDto =
    getInMemorySheetWallets().find(
      (w) =>
        (idLower.length > 0 && w.id.trim().toLowerCase() === idLower) ||
        (addrLower.length > 0 && w.address.trim().toLowerCase() === addrLower),
    ) ?? null

  const knownOrigin = resolveWalletStorageOrigin({
    walletId: cleanId || existingSheetDto?.id,
    address: cleanAddr || existingSheetDto?.address,
    storageOrigin: existingSheetDto ? 'sheet' : params.storageOrigin,
  })
  const owner: WalletStorageOrigin =
    existingSheetDto || params.storageOrigin === 'sheet' || knownOrigin === 'sheet' || idLower.startsWith('match-')
      ? 'sheet'
      : 'mongodb'
  const resolvedId = existingSheetDto?.id || cleanId || cleanAddr
  if (owner === 'sheet' && resolvedId) recordWalletOrigins([resolvedId, cleanAddr], 'sheet')
  return { owner, resolvedId, existingSheetDto }
}

export const toSheetCheckStatus = (
  snap: PersistedBalanceSnapshot | undefined,
  errorText?: string | null,
): SheetCheckStatus => {
  if (!snap || (snap.status !== 'error' && snap.status !== 'rate_limited')) return 'ok'
  if (snap.status === 'rate_limited') return 'rate_limited'
  const c = classifyRpcError(errorText || snap.endpoint || '')
  if (c.cause === 'rate_limited') return 'rate_limited'
  if (c.cause === 'timeout') return 'timeout'
  return 'bad_rpc'
}

export const buildSheetBalanceUpdatePayload = (params: {
  walletId: string
  address?: string
  chain?: string
  balance?: PersistedBalanceSnapshot
  errorText?: string | null
}): SheetBalanceUpdateItem => {
  const cleanChain = params.chain ? normalizeChainSlug(params.chain, undefined, params.address) : undefined
  const symbol = params.balance?.symbol ?? (cleanChain ? getChainRegistryEntry(cleanChain).symbol : undefined)
  const checkStatus = toSheetCheckStatus(params.balance, params.errorText)
  const lastCheckedAt = params.balance?.checkedAt ? toVietnamIsoString(params.balance.checkedAt) : nowVietnamIsoString()

  if (checkStatus !== 'ok' || !params.balance) {
    return {
      walletId: params.walletId,
      ...(params.address ? { address: params.address.trim() } : {}),
      ...(cleanChain ? { chain: cleanChain } : {}),
      ...(symbol ? { symbol } : {}),
      lastCheckedAt,
      checkStatus: checkStatus === 'ok' ? 'bad_rpc' : checkStatus,
      ...(params.errorText ? { error: params.errorText } : {}),
    }
  }

  return {
    walletId: params.walletId,
    ...(params.address ? { address: params.address.trim() } : {}),
    ...(cleanChain ? { chain: cleanChain } : {}),
    balance: params.balance.eth.formatted,
    ...(params.balance.usdt.formatted ? { usdt: params.balance.usdt.formatted } : {}),
    ...(params.balance.usdc.formatted ? { usdc: params.balance.usdc.formatted } : {}),
    ...(symbol ? { symbol } : {}),
    lastCheckedAt,
    checkStatus: 'ok',
  }
}

export const applySheetBalanceUpdateToCache = (params: {
  walletId: string
  address: string
  chain: string
  incoming: PersistedBalanceSnapshot
}): PersistedBalanceSnapshot => {
  const existing = getInMemorySheetWallets().find(
    (w) =>
      w.id.trim().toLowerCase() === params.walletId.trim().toLowerCase() ||
      w.address.trim().toLowerCase() === params.address.trim().toLowerCase(),
  )
  const nextSnap = sanitizeFailureBalanceSnapshot(existing?.balance, params.incoming, params.chain)
  updateWalletBalanceInSheetCache(params.walletId, params.address, nextSnap)
  return nextSnap
}

export const persistSheetWalletBalance = async (input: OwnerBalanceWriteInput): Promise<RemoteAddressDto> => {
  const { resolvedId, existingSheetDto } = resolveWalletOwnerForBalance({
    id: input.id,
    address: input.address,
    storageOrigin: 'sheet',
  })
  const cleanChain = normalizeChainSlug(input.chain ?? existingSheetDto?.chain ?? 'ethereum', undefined, input.address)
  const cleanAddress = (input.address ?? existingSheetDto?.address ?? '').trim()
  const item = buildSheetBalanceUpdatePayload({
    walletId: resolvedId,
    address: cleanAddress,
    chain: cleanChain,
    balance: input.balance,
    errorText: input.errorText,
  })
  const res = await sheetUpdateBalances([item])
  if (!res.ok || res.failedCount > 0) {
    throw new Error(res.error ?? res.failures[0]?.error ?? 'Failed to update balance in Sheet store')
  }
  const mergedBalance = input.balance
    ? applySheetBalanceUpdateToCache({ walletId: resolvedId, address: cleanAddress, chain: cleanChain, incoming: input.balance })
    : existingSheetDto?.balance
  const nowIso = nowVietnamIsoString()
  return {
    id: resolvedId, label: input.label ?? existingSheetDto?.label ?? resolvedId,
    chain: cleanChain, address: cleanAddress, type: input.type ?? existingSheetDto?.type ?? 'key',
    storageOrigin: 'sheet', tracked: Boolean(input.tracked ?? existingSheetDto?.tracked),
    ...(mergedBalance ? { balance: mergedBalance } : {}),
    createdAt: existingSheetDto?.createdAt ?? nowIso, updatedAt: nowIso,
  }
}

export const persistBalanceByWalletOwner = async (input: OwnerBalanceWriteInput): Promise<RemoteAddressDto> => {
  const { owner, resolvedId } = resolveWalletOwnerForBalance({
    id: input.id,
    address: input.address,
    storageOrigin: input.storageOrigin,
  })
  if (owner === 'sheet') return persistSheetWalletBalance({ ...input, id: resolvedId, storageOrigin: 'sheet' })
  const safeBalance = input.balance ? sanitizeFailureBalanceSnapshot(undefined, input.balance, input.chain) : undefined
  return patchRemoteAddress({ ...input, id: resolvedId || input.id, ...(safeBalance ? { balance: safeBalance } : {}) })
}
