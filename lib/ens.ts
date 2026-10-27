// lib/ens.ts — ENS forward name resolution (.eth -> 0x) and reverse lookup (0x -> .eth) on Ethereum mainnet via viem

import { createPublicClient, http, isAddress } from 'viem'
import { mainnet } from 'viem/chains'
import { normalize } from 'viem/ens'
import { getChainRpcUrls } from '@/lib/rpc'
import type { ChainRpcMap } from '@/types/wallet'

const forwardCache = new Map<string, string | null>()
const reverseCache = new Map<string, string | null>()

const createMainnetClient = (rpcUrl: string) =>
  createPublicClient({
    chain: mainnet,
    transport: http(rpcUrl, { timeout: 6_000 }),
  })

export const isLikelyEnsName = (input: string): boolean => {
  const clean = input.trim().toLowerCase()
  return clean.endsWith('.eth') && clean.length >= 7 && !clean.includes(' ')
}

export const resolveEnsNameToAddress = async (
  ensName: string,
  userRpcMap?: ChainRpcMap
): Promise<string | null> => {
  const clean = ensName.trim().toLowerCase()
  if (!isLikelyEnsName(clean)) return null
  if (forwardCache.has(clean)) return forwardCache.get(clean) ?? null

  const urls = getChainRpcUrls('ethereum', userRpcMap)
  for (const url of urls.slice(0, 3)) {
    try {
      const client = createMainnetClient(url)
      const normalized = normalize(clean)
      const addr = await client.getEnsAddress({ name: normalized })
      if (addr && isAddress(addr)) {
        forwardCache.set(clean, addr)
        reverseCache.set(addr.toLowerCase(), clean)
        return addr
      }
    } catch {}
  }
  forwardCache.set(clean, null)
  return null
}

export const lookupEnsNameForAddress = async (
  address: string,
  userRpcMap?: ChainRpcMap
): Promise<string | null> => {
  const clean = address.trim()
  if (!/^0x[0-9a-fA-F]{40}$/.test(clean)) return null
  const key = clean.toLowerCase()
  if (reverseCache.has(key)) return reverseCache.get(key) ?? null

  const urls = getChainRpcUrls('ethereum', userRpcMap)
  for (const url of urls.slice(0, 3)) {
    try {
      const client = createMainnetClient(url)
      const name = await client.getEnsName({ address: clean as `0x${string}` })
      if (name) {
        reverseCache.set(key, name)
        forwardCache.set(name.toLowerCase(), clean)
        return name
      }
    } catch {}
  }
  reverseCache.set(key, null)
  return null
}
