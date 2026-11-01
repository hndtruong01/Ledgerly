// lib/address-type-cache.ts — Backward-compatible adapter re-exporting shared lib/address-type classifier and localStorage cache
import {
  type AddressClassification,
  classify,
  classifyBatch,
  getCachedAddressClassification,
  setCachedAddressClassification,
} from '@/lib/address-type'

export type AddressTypeResult = 'eoa' | 'contract'
export type { AddressClassification }

export const getCachedAddressType = (chain: string, address: string): AddressTypeResult | null => {
  const cached = getCachedAddressClassification(address, chain)
  if (!cached) return null
  return cached.kind === 'Contract' ? 'contract' : 'eoa'
}

export const setCachedAddressType = (
  chain: string,
  address: string,
  type: AddressTypeResult
): void => {
  if (!address) return
  const kind = type === 'contract' ? 'Contract' : 'EOA'
  setCachedAddressClassification({
    kind,
    subLabel: null,
    displayLabel: kind,
    chain,
    address: address.trim(),
    checkedAt: new Date().toISOString(),
  })
}

export const fetchAddressType = async (
  chain: string,
  address: string
): Promise<AddressTypeResult> => {
  const res = await classify(address, chain)
  return res.kind === 'Contract' ? 'contract' : 'eoa'
}

export const fetchBatchAddressTypes = async (
  chain: string,
  addresses: string[],
  max = 50
): Promise<Record<string, AddressTypeResult>> => {
  const batch = await classifyBatch(addresses, chain, { max })
  const out: Record<string, AddressTypeResult> = {}
  for (const [k, v] of Object.entries(batch)) {
    out[k] = v.kind === 'Contract' ? 'contract' : 'eoa'
  }
  return out
}
