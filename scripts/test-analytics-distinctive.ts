// scripts/test-analytics-distinctive.ts — Verification of distinctive traits, complete categories audit, and sortable balance
import { getProfileNumericBalance } from '@/components/vault/wallet-analytics-breakdown-table'
import {
  computeDistinctiveTraits,
  computeFullWalletCategoryAudit,
} from '@/lib/wallet-analytics-distinctive'
import { buildWalletAddressProfile } from '@/lib/wallet-analytics-profile'

console.log('=== Running Analytics Distinctive Traits & Categories Audit Tests ===')

// Profile 1: Address with 4 leading zeros, repeat '7777', palindrome
const p1 = buildWalletAddressProfile({
  id: 'w-1',
  label: 'Whale Alpha',
  address: '0x00007777abccba1234deadbeefcafe133711112222',
  chain: 'ethereum',
  chainFamily: 'evm',
  source: 'vault',
})
p1.uniqueOneOfOneTokens = ['000077', 'abccba']

// Profile 2: Random looking address
const p2 = buildWalletAddressProfile({
  id: 'w-2',
  label: 'Normal Beta',
  address: '0x12a4b5c6d7e8f90123456789abcdef0123456789',
  chain: 'ethereum',
  chainFamily: 'evm',
  source: 'vault',
})

// Profile 3: Address with same 'dead' word
const p3 = buildWalletAddressProfile({
  id: 'w-3',
  label: 'Charlie',
  address: '0xdead9876543210fedcba9876543210fedcba9876',
  chain: 'ethereum',
  chainFamily: 'evm',
  source: 'watchlist',
})

const cohort = [p1, p2, p3]

// Test 1: Distinctive traits
const distinctiveP1 = computeDistinctiveTraits(p1, cohort)
console.log(`[PASS] Test 1: Distinctive traits computed (${distinctiveP1.length} found for p1)`)
if (distinctiveP1.length === 0) {
  throw new Error('Expected distinctive traits for p1, got 0')
}
// Confirm rarest first ranking
for (let i = 1; i < distinctiveP1.length; i += 1) {
  if (distinctiveP1[i]!.probabilityOneIn > distinctiveP1[i - 1]!.probabilityOneIn) {
    throw new Error('Distinctive traits not sorted rarest first')
  }
}
console.log('  Rarest trait:', distinctiveP1[0]!.title, '1 in', distinctiveP1[0]!.probabilityOneIn)

// Test 2: Full Categories Audit
const auditP1 = computeFullWalletCategoryAudit(p1)
console.log(`[PASS] Test 2: Full category audit computed (${auditP1.length} categories)`)
if (auditP1.length < 10) {
  throw new Error(`Expected at least 10 categories, got ${auditP1.length}`)
}
const lzCat = auditP1.find((c) => c.id === 'cat-leading-zeros')
if (!lzCat || !lzCat.detected || lzCat.probabilityOneIn !== 65536) {
  throw new Error(`Expected 4 leading zeros with 1 in 65536 odds, got ${JSON.stringify(lzCat)}`)
}
console.log('  Leading zeros:', lzCat.valueDisplay, 'odds:', lzCat.probabilityOneIn)

// Test 3: Sortable balance helper
const numBalUnchecked = getProfileNumericBalance(p1)
if (numBalUnchecked !== -1) {
  throw new Error(`Expected -1 for unchecked balance, got ${numBalUnchecked}`)
}
const pFunded = buildWalletAddressProfile({
  id: 'w-1-funded',
  label: 'Whale Alpha Funded',
  address: '0x00007777abccba1234deadbeefcafe133711112222',
  chain: 'ethereum',
  chainFamily: 'evm',
  source: 'vault',
  balance: {
    eth: { raw: '1500000000000000000', formatted: '1.5' },
    usdt: { raw: '0', formatted: '0.0000' },
    usdc: { raw: '0', formatted: '0.0000' },
    status: 'ok',
    checkedAt: new Date().toISOString(),
    endpoint: 'https://eth.llamarpc.com',
    blockNumber: 1,
  },
})
const numBalFunded = getProfileNumericBalance(pFunded)
if (numBalFunded !== 1.5) {
  throw new Error(`Expected 1.5 for funded balance, got ${numBalFunded}`)
}
console.log('[PASS] Test 3: Sortable balance numeric evaluation verified (-1 vs 1.5)')

console.log('=== All Analytics Distinctive & Audit Tests PASSED ===')
