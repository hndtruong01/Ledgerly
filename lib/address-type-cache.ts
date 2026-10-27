// lib/address-type-cache.ts — In-memory and sessionStorage address type cache (EOA vs Contract via eth_getCode)
import { executeHardenedRpcCall, isPublicEvmAddress } from '@/lib/rpc'

export type AddressTypeResult = 'eoa' | 'contract'

const memoryCache = new Map<string, AddressTypeResult>()

const makeKey = (chain: string, address: string): string =>
  `addr_type:${chain.toLowerCase()}:${address.toLowerCase()}`

export const getCachedAddressType = (chain: string, address: string): AddressTypeResult | null => {
  if (!address || !isPublicEvmAddress(address)) return null
  const key = makeKey(chain, address)
  if (memoryCache.has(key)) return memoryCache.get(key)!
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(key)
      if (stored === 'contract' || stored === 'eoa') {
        memoryCache.set(key, stored)
        return stored
      }
    } catch {}
  }
  return null
}

export const setCachedAddressType = (
  chain: string,
  address: string,
  type: AddressTypeResult
): void => {
  if (!address) return
  const key = makeKey(chain, address)
  memoryCache.set(key, type)
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(key, type)
    } catch {}
  }
}

export const fetchAddressType = async (
  chain: string,
  address: string
): Promise<AddressTypeResult> => {
  const cached = getCachedAddressType(chain, address)
  if (cached) return cached

  if (!isPublicEvmAddress(address)) {
    setCachedAddressType(chain, address, 'eoa')
    return 'eoa'
  }

  try {
    const res = await executeHardenedRpcCall({
      chain,
      method: 'eth_getCode',
      rpcParams: [address, 'latest'],
    })
    const hex = (res.resultHex ?? '').replace(/^0x/, '')
    const isContract = hex.length > 0 && !/^0+$/.test(hex)
    const result: AddressTypeResult = isContract ? 'contract' : 'eoa'
    setCachedAddressType(chain, address, result)
    return result
  } catch {
    return 'eoa'
  }
}

export const fetchBatchAddressTypes = async (
  chain: string,
  addresses: string[],
  max = 25
): Promise<Record<string, AddressTypeResult>> => {
  const unique = Array.from(new Set(addresses.map((a) => a.trim()))).slice(0, max)
  const results: Record<string, AddressTypeResult> = {}
  const toFetch: string[] = []

  for (const addr of unique) {
    const cached = getCachedAddressType(chain, addr)
    if (cached) {
      results[addr.toLowerCase()] = cached
    } else {
      toFetch.push(addr)
    }
  }

  if (toFetch.length === 0) return results

  await Promise.all(
    toFetch.map(async (addr) => {
      const type = await fetchAddressType(chain, addr)
      results[addr.toLowerCase()] = type
    })
  )

  return results
}
