// lib/sync.ts — Client HTTP write-through adapter for /api/addresses (strictly public metadata only)

import { isPublicEvmAddress } from '@/lib/rpc'
import type { RemoteAddressDto } from '@/types/wallet'

export interface CreateRemoteAddressInput {
  id: string
  label: string
  chain: string
  address: string
  tracked: boolean
}

export interface UpdateRemoteAddressInput {
  id: string
  label?: string
  tracked?: boolean
}

// Builds a sanitized JSON body guaranteed to contain ONLY id, label, chain, address, tracked
export const buildSafeAddressPostBody = (
  input: CreateRemoteAddressInput
): string => {
  const cleanAddress: string = input.address.trim()
  if (!isPublicEvmAddress(cleanAddress)) {
    throw new Error('Cannot sync invalid public EVM address')
  }
  const safePayload: CreateRemoteAddressInput = {
    id: input.id.trim(),
    label: input.label.trim(),
    chain: input.chain.trim().toLowerCase(),
    address: cleanAddress,
    tracked: Boolean(input.tracked),
  }
  return JSON.stringify(safePayload)
}

export const fetchRemoteAddresses = async (): Promise<RemoteAddressDto[]> => {
  const response: Response = await fetch('/api/addresses', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as {
      error?: string
    }
    throw new Error(errBody.error || `HTTP ${response.status}`)
  }
  const data = (await response.json()) as { addresses?: RemoteAddressDto[] }
  return Array.isArray(data.addresses) ? data.addresses : []
}

export const postRemoteAddress = async (
  input: CreateRemoteAddressInput
): Promise<{ dto: RemoteAddressDto | null; requestBodyJson: string }> => {
  const requestBodyJson: string = buildSafeAddressPostBody(input)
  const response: Response = await fetch('/api/addresses', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: requestBodyJson,
  })
  if (response.status === 409) {
    return { dto: null, requestBodyJson }
  }
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as {
      error?: string
    }
    throw new Error(errBody.error || `HTTP ${response.status}`)
  }
  const data = (await response.json()) as { address: RemoteAddressDto }
  return { dto: data.address, requestBodyJson }
}

export const patchRemoteAddress = async (
  input: UpdateRemoteAddressInput
): Promise<RemoteAddressDto> => {
  const safePayload: UpdateRemoteAddressInput = {
    id: input.id.trim(),
    ...(input.label !== undefined ? { label: input.label.trim() } : {}),
    ...(input.tracked !== undefined ? { tracked: Boolean(input.tracked) } : {}),
  }
  const response: Response = await fetch('/api/addresses', {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(safePayload),
  })
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as {
      error?: string
    }
    throw new Error(errBody.error || `HTTP ${response.status}`)
  }
  const data = (await response.json()) as { address: RemoteAddressDto }
  return data.address
}

export const deleteRemoteAddress = async (id: string): Promise<void> => {
  const response: Response = await fetch(
    `/api/addresses?id=${encodeURIComponent(id.trim())}`,
    {
      method: 'DELETE',
      credentials: 'same-origin',
    }
  )
  if (response.status === 404) {
    return
  }
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as {
      error?: string
    }
    throw new Error(errBody.error || `HTTP ${response.status}`)
  }
}
