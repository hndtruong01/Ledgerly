// lib/address-type-filter.ts — Pure address-type filter predicate shared by matchesAddressTypeFilter and filterAndSortWalletRows
import { isBitcoinChain } from '@/lib/btc-esplora'
import { normalizeChainSlug } from '@/lib/chains/registry'
import type { ChainFamily, StoredContractType } from '@/types/wallet'

export type AddressTypeKind = 'EOA' | 'Contract' | 'Address' | 'Unknown'
export type AddressTypeFilterOption = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown' | 'not-checked'

export interface AddressTypePredicateInput {
  filter: AddressTypeFilterOption
  chain: string
  chainFamily?: ChainFamily
  isActionable?: boolean
  cachedKind?: AddressTypeKind | null
  storedType?: StoredContractType | string | null
}

export const matchesClassifiedAddressType = (input: AddressTypePredicateInput): boolean => {
  const { filter, chain, chainFamily, isActionable = true, cachedKind = null, storedType = null } = input
  if (!filter || filter === 'all') return true
  if (!isActionable) return false

  const normChain = normalizeChainSlug(chain)
  const isBitcoin = chainFamily === 'bitcoin' || normChain === 'bitcoin' || isBitcoinChain(normChain)
  const hasStored = Boolean(storedType && storedType !== 'Unchecked' && storedType !== 'pending')
  const isClassified = cachedKind !== null || hasStored

  if (filter === 'not-checked') return !isClassified
  if (!isClassified) return false

  const isEoa = cachedKind ? cachedKind === 'EOA' : storedType === 'EOA'
  const isContract = cachedKind ? cachedKind === 'Contract' : storedType === 'Contract'
  const isBtc = isBitcoin && (cachedKind ? cachedKind === 'Address' : storedType === 'Address')

  if (filter === 'unknown') return !isEoa && !isContract && !isBtc
  if (filter === 'eoa') return isEoa
  if (filter === 'contract') return isContract
  if (filter === 'btc-address') return isBtc
  return false
}
