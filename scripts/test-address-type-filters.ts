// scripts/test-address-type-filters.ts — Pure offline tests ensuring "not-checked" and "unknown" are distinct in both matchesAddressTypeFilter and filterAndSortWalletRows
import assert from 'node:assert/strict'
import { filterAndSortWalletRows, type WalletTypeFilter } from '../components/vault/wallet-balance-types'
import { clearAddressTypeCache, matchesAddressTypeFilter, setCachedAddressClassification } from '../lib/address-type'
import type { UnifiedWalletRow } from '../types/wallet'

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

const makeRow = (idx: number, address: string, storedType?: 'EOA' | 'Contract' | 'Address' | 'Unchecked' | 'pending'): UnifiedWalletRow => ({
  rowKey: `evm:${address.toLowerCase()}`,
  walletId: `w-${idx}`,
  trackedId: null,
  label: `Addr-${idx}`,
  batchId: null,
  batchTag: 'FilterTest',
  address,
  chain: 'ethereum',
  chains: ['ethereum'],
  chainFamily: 'evm',
  ...(storedType ? { chainTypes: { ethereum: storedType } } : {}),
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
})

const filterIds = (rows: readonly UnifiedWalletRow[], typeFilter: WalletTypeFilter): string[] =>
  filterAndSortWalletRows({
    rows: [...rows], searchQuery: '', chainFilter: 'ethereum', typeFilter, batchFilter: 'all', statusFilter: 'all', sortBy: 'newest',
  }).map((r) => r.label)

function main(): void {
  clearAddressTypeCache()

  const aPending = '0x1000000000000000000000000000000000000001'
  const aUnchecked = '0x2000000000000000000000000000000000000002'
  const aNoType = '0x3000000000000000000000000000000000000003'
  const aUnknownCached = '0x4000000000000000000000000000000000000004'
  const aEoaCached = '0x5000000000000000000000000000000000000005'
  const aContractStored = '0x6000000000000000000000000000000000000006'

  setCachedAddressClassification({ kind: 'Unknown', subLabel: null, displayLabel: 'Unknown', chain: 'ethereum', address: aUnknownCached, checkedAt: '2026-12-15T00:00:00.000Z' })
  setCachedAddressClassification({ kind: 'EOA', subLabel: null, displayLabel: 'EOA', chain: 'ethereum', address: aEoaCached, checkedAt: '2026-12-15T00:00:00.000Z' })

  assert.equal(matchesAddressTypeFilter(aPending, 'ethereum', 'not-checked', { storedType: 'pending' }), true)
  assert.equal(matchesAddressTypeFilter(aPending, 'ethereum', 'unknown', { storedType: 'pending' }), false)
  assert.equal(matchesAddressTypeFilter(aUnchecked, 'ethereum', 'not-checked', { storedType: 'Unchecked' }), true)
  assert.equal(matchesAddressTypeFilter(aUnchecked, 'ethereum', 'unknown', { storedType: 'Unchecked' }), false)
  assert.equal(matchesAddressTypeFilter(aUnknownCached, 'ethereum', 'unknown'), true)
  assert.equal(matchesAddressTypeFilter(aUnknownCached, 'ethereum', 'not-checked'), false)
  assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'eoa'), true)
  assert.equal(matchesAddressTypeFilter(aEoaCached, 'ethereum', 'unknown'), false)
  assert.equal(matchesAddressTypeFilter(aContractStored, 'ethereum', 'contract', { storedType: 'Contract' }), true)
  assert.equal(matchesAddressTypeFilter(aContractStored, 'ethereum', 'not-checked', { storedType: 'Contract' }), false)
  console.log('PASS: matchesAddressTypeFilter separates not-checked (pending/Unchecked, uncached) from unknown (classified undetermined)')

  const rows: UnifiedWalletRow[] = [
    makeRow(1, aPending, 'pending'),
    makeRow(2, aUnchecked, 'Unchecked'),
    makeRow(3, aNoType, undefined),
    makeRow(4, aUnknownCached, 'pending'),
    makeRow(5, aEoaCached, 'EOA'),
    makeRow(6, aContractStored, 'Contract'),
  ]

  assert.deepEqual(filterIds(rows, 'not-checked'), ['Addr-1', 'Addr-2', 'Addr-3'])
  assert.deepEqual(filterIds(rows, 'unknown'), ['Addr-4'])
  assert.deepEqual(filterIds(rows, 'eoa'), ['Addr-5'])
  assert.deepEqual(filterIds(rows, 'contract'), ['Addr-6'])
  console.log('PASS: filterAndSortWalletRows matches only Addr-1..3 for not-checked and only Addr-4 for unknown')
}

main()
