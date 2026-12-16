// scripts/test-address-type-filters.ts — Pure offline tests verifying unified address-type predicate parity between matchesAddressTypeFilter and filterAndSortWalletRows
import assert from 'node:assert/strict'
import { filterAndSortWalletRows, type WalletTypeFilter } from '../components/vault/wallet-balance-types'
import { clearAddressTypeCache, matchesAddressTypeFilter, setCachedAddressClassification } from '../lib/address-type'
import type { ChainFamily, StoredContractType, UnifiedWalletRow } from '../types/wallet'

const memoryStore = new Map<string, string>()
Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: {
      getItem: (k: string) => memoryStore.get(k) ?? null,
      setItem: (k: string, v: string) => memoryStore.set(k, v),
      removeItem: (k: string) => memoryStore.delete(k),
      key: (i: number) => Array.from(memoryStore.keys())[i] ?? null,
      get length() { return memoryStore.size },
    },
  },
  configurable: true,
})

const makeRow = (params: {
  idx: number
  address: string
  chain?: string
  chainFamily?: ChainFamily
  storedType?: StoredContractType
}): UnifiedWalletRow => {
  const { idx, address, chain = 'ethereum', chainFamily = 'evm', storedType } = params
  return {
    rowKey: `${chainFamily}:${address.toLowerCase()}`,
    walletId: `w-${idx}`,
    trackedId: null,
    label: `Addr-${idx}`,
    batchId: null,
    batchTag: 'FilterTest',
    address,
    chain,
    chains: [chain],
    chainFamily,
    ...(storedType ? { chainTypes: { [chain]: storedType } } : {}),
    derivationPath: 'watch:FilterTest',
    walletType: 'watch',
    secretState: 'watch-only',
    hasSecret: false,
    isSeedWallet: false,
    isTracked: false,
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    exportedAt: null,
    verifiedRestore: false,
    persistedBalance: null,
  }
}

const filterIds = (rows: readonly UnifiedWalletRow[], typeFilter: WalletTypeFilter): string[] =>
  filterAndSortWalletRows({
    rows: [...rows], searchQuery: '', chainFilter: 'all', typeFilter, batchFilter: 'all', statusFilter: 'all', sortBy: 'newest',
  }).map((r) => r.label)

function main(): void {
  clearAddressTypeCache()

  const aPending = '0x1000000000000000000000000000000000000001'
  const aUnchecked = '0x2000000000000000000000000000000000000002'
  const aNoType = '0x3000000000000000000000000000000000000003'
  const aUnknownCached = '0x4000000000000000000000000000000000000004'
  const aEoaCached = '0x5000000000000000000000000000000000000005'
  const aContractStored = '0x6000000000000000000000000000000000000006'
  const btcChecked = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
  const btcUnchecked = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'
  const solChecked = '11111111111111111111111111111111'

  setCachedAddressClassification({ kind: 'Unknown', subLabel: null, displayLabel: 'Unknown', chain: 'ethereum', address: aUnknownCached, checkedAt: '2026-12-15T00:00:00.000Z' })
  setCachedAddressClassification({ kind: 'EOA', subLabel: null, displayLabel: 'EOA', chain: 'ethereum', address: aEoaCached, checkedAt: '2026-12-15T00:00:00.000Z' })
  setCachedAddressClassification({ kind: 'Address', subLabel: null, displayLabel: 'Address', chain: 'bitcoin', address: btcChecked, checkedAt: '2026-12-15T00:00:00.000Z' })
  setCachedAddressClassification({ kind: 'Address', subLabel: null, displayLabel: 'Address', chain: 'solana', address: solChecked, checkedAt: '2026-12-15T00:00:00.000Z' })

  assert.equal(matchesAddressTypeFilter(aPending, 'ethereum', 'not-checked', { storedType: 'pending' }), true)
  assert.equal(matchesAddressTypeFilter(aPending, 'ethereum', 'unknown', { storedType: 'pending' }), false)
  assert.equal(matchesAddressTypeFilter(aUnchecked, 'ethereum', 'not-checked', { storedType: 'Unchecked' }), true)
  assert.equal(matchesAddressTypeFilter(aUnchecked, 'ethereum', 'unknown', { storedType: 'Unchecked' }), false)
  console.log('PASS: pending and Unchecked EVM rows match not-checked and never unknown')

  assert.equal(matchesAddressTypeFilter(aUnknownCached, 'ethereum', 'unknown'), true)
  assert.equal(matchesAddressTypeFilter(aUnknownCached, 'ethereum', 'not-checked'), false)
  assert.equal(matchesAddressTypeFilter(aNoType, 'ethereum', 'unknown', { storedType: 'Unknown' }), true)
  assert.equal(matchesAddressTypeFilter(aNoType, 'ethereum', 'not-checked', { storedType: 'Unknown' }), false)
  console.log('PASS: cached and stored Unknown classifications match unknown and never not-checked')

  assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'eoa'), true)
  assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'contract'), false)
  assert.equal(matchesAddressTypeFilter(aContractStored, 'ethereum', 'contract', { storedType: 'Contract' }), true)
  assert.equal(matchesAddressTypeFilter(aContractStored, 'ethereum', 'not-checked', { storedType: 'Contract' }), false)
  console.log('PASS: EOA and Contract classifications isolate eoa/contract filters accurately')

  assert.equal(matchesAddressTypeFilter(btcUnchecked, 'bitcoin', 'not-checked', { storedType: 'pending', chainFamily: 'bitcoin' }), true)
  assert.equal(matchesAddressTypeFilter(btcUnchecked, 'bitcoin', 'btc-address', { storedType: 'pending', chainFamily: 'bitcoin' }), false)
  assert.equal(matchesAddressTypeFilter(btcChecked, 'bitcoin', 'btc-address', { chainFamily: 'bitcoin' }), true)
  assert.equal(matchesAddressTypeFilter(btcChecked, 'bitcoin', 'not-checked', { chainFamily: 'bitcoin' }), false)
  assert.equal(matchesAddressTypeFilter(solChecked, 'solana', 'btc-address', { chainFamily: 'solana' }), false)
  assert.equal(matchesAddressTypeFilter('Coinbase', 'ethereum', 'not-checked'), false)
  console.log('PASS: BTC rule unified — unchecked BTC matches not-checked (never btc-address) and Solana Address never matches btc-address')

  const rows: UnifiedWalletRow[] = [
    makeRow({ idx: 1, address: aPending, storedType: 'pending' }),
    makeRow({ idx: 2, address: aUnchecked, storedType: 'Unchecked' }),
    makeRow({ idx: 3, address: aNoType }),
    makeRow({ idx: 4, address: aUnknownCached, storedType: 'pending' }),
    makeRow({ idx: 5, address: aEoaCached, storedType: 'EOA' }),
    makeRow({ idx: 6, address: aContractStored, storedType: 'Contract' }),
    makeRow({ idx: 7, address: btcChecked, chain: 'bitcoin', chainFamily: 'bitcoin', storedType: 'Address' }),
    makeRow({ idx: 8, address: btcUnchecked, chain: 'bitcoin', chainFamily: 'bitcoin', storedType: 'pending' }),
    makeRow({ idx: 9, address: solChecked, chain: 'solana', chainFamily: 'solana', storedType: 'Address' }),
  ]

  assert.deepEqual(filterIds(rows, 'not-checked'), ['Addr-1', 'Addr-2', 'Addr-3', 'Addr-8'])
  assert.deepEqual(filterIds(rows, 'unknown'), ['Addr-4', 'Addr-9'])
  assert.deepEqual(filterIds(rows, 'eoa'), ['Addr-5'])
  assert.deepEqual(filterIds(rows, 'contract'), ['Addr-6'])
  assert.deepEqual(filterIds(rows, 'btc-address'), ['Addr-7'])
  console.log('PASS: filterAndSortWalletRows matches exact unified parity across not-checked, unknown, eoa, contract, and btc-address')
}

main()

