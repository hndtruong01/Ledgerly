// scripts/test-analytics-balance-sort.tsx — Unit test for Analytics Per-Wallet Breakdown sortable Balance column
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { getProfileNumericBalance, WalletAnalyticsBreakdownTable } from '../components/vault/wallet-analytics-breakdown-table'
import { buildWalletAddressProfile } from '../lib/wallet-analytics-profile'
import type { RowBalanceState } from '../components/vault/wallet-balance-types'

const assert = (condition: boolean, msg: string): void => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${msg}`)
}

function main(): void {
  console.log('=== Running Analytics Sortable Balance Column Unit Tests ===')

  // Setup 4 distinct profiles
  const profileUnchecked = buildWalletAddressProfile({
    id: 'w-unchecked',
    label: 'Unchecked Wallet',
    address: '0x1111111111111111111111111111111111111111',
    chain: 'ethereum',
    chainFamily: 'evm',
    source: 'vault',
    balance: null,
  })

  const profileZero = buildWalletAddressProfile({
    id: 'w-zero',
    label: 'Zero Balance Wallet',
    address: '0x2222222222222222222222222222222222222222',
    chain: 'ethereum',
    chainFamily: 'evm',
    source: 'vault',
    balance: {
      eth: { raw: '0', formatted: '0.0000' },
      usdt: { raw: '0', formatted: '0.00' },
      usdc: { raw: '0', formatted: '0.00' },
      checkedAt: '2026-11-03T01:00:00.000Z',
      endpoint: 'https://rpc.example.com',
      blockNumber: 12345,
      status: 'ok',
    },
  })

  const profileFundedEth = buildWalletAddressProfile({
    id: 'w-funded-eth',
    label: 'Funded ETH Wallet',
    address: '0x3333333333333333333333333333333333333333',
    chain: 'ethereum',
    chainFamily: 'evm',
    source: 'vault',
    balance: {
      eth: { raw: '1500000000000000000', formatted: '1.5000' },
      usdt: { raw: '0', formatted: '0.00' },
      usdc: { raw: '0', formatted: '0.00' },
      checkedAt: '2026-11-03T01:00:00.000Z',
      endpoint: 'https://rpc.example.com',
      blockNumber: 12346,
      status: 'ok',
    },
  })

  const profileFundedBtc = buildWalletAddressProfile({
    id: 'w-funded-btc',
    label: 'Funded BTC Wallet',
    address: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
    chain: 'bitcoin',
    chainFamily: 'bitcoin',
    source: 'vault',
    balance: {
      eth: { raw: '5000000', formatted: '0.05000000' },
      usdt: { raw: '0', formatted: '0.00' },
      usdc: { raw: '0', formatted: '0.00' },
      checkedAt: '2026-11-03T01:00:00.000Z',
      endpoint: 'https://mempool.space',
      blockNumber: 800000,
      status: 'ok',
    },
  })

  // Test 1: getProfileNumericBalance assigns -1 to unchecked, 0 to zero, and positive float to funded
  const valUnchecked = getProfileNumericBalance(profileUnchecked)
  const valZero = getProfileNumericBalance(profileZero)
  const valEth = getProfileNumericBalance(profileFundedEth)
  const valBtc = getProfileNumericBalance(profileFundedBtc)

  assert(valUnchecked === -1, `Unchecked must evaluate to -1 (got ${valUnchecked})`)
  assert(valZero === 0, `Zero balance must evaluate to 0 (got ${valZero})`)
  assert(valEth === 1.5, `Funded ETH balance must evaluate to 1.5 (got ${valEth})`)
  assert(valBtc === 0.05, `Funded BTC balance must evaluate to 0.05 (got ${valBtc})`)
  assert(valUnchecked < valZero && valZero < valBtc && valBtc < valEth, 'Ordering: unchecked < zero < 0.05 BTC < 1.5 ETH')
  console.log('[PASS] Test 1: Numeric balance values and precedence verified (unchecked < zero < funded)')

  // Test 2: Sorting verification
  const profiles = [profileZero, profileFundedEth, profileUnchecked, profileFundedBtc]

  // Descending sort (highest first, unchecked at bottom)
  const sortedDesc = [...profiles].sort((a, b) => (getProfileNumericBalance(a) - getProfileNumericBalance(b)) * -1)
  assert(sortedDesc[0].id === 'w-funded-eth', 'Highest balance must be first in desc sort')
  assert(sortedDesc[1].id === 'w-funded-btc', 'Second highest balance must be second in desc sort')
  assert(sortedDesc[2].id === 'w-zero', 'Zero balance must precede unchecked in desc sort')
  assert(sortedDesc[3].id === 'w-unchecked', 'Unchecked balance must be lowest (last) in desc sort')
  console.log('[PASS] Test 2: Descending numeric sort puts unchecked at lowest position')

  // Ascending sort (unchecked at top, then zero, then increasing)
  const sortedAsc = [...profiles].sort((a, b) => (getProfileNumericBalance(a) - getProfileNumericBalance(b)) * 1)
  assert(sortedAsc[0].id === 'w-unchecked', 'Unchecked must be first in asc sort')
  assert(sortedAsc[1].id === 'w-zero', 'Zero must follow unchecked in asc sort')
  assert(sortedAsc[2].id === 'w-funded-btc', 'Lower funded must follow zero in asc sort')
  assert(sortedAsc[3].id === 'w-funded-eth', 'Highest funded must be last in asc sort')
  console.log('[PASS] Test 3: Ascending numeric sort puts unchecked at top (-1), then ascending')

  // Test 4: Resolved balances map takes precedence if present
  const resolvedMap: Record<string, RowBalanceState> = {
    'evm:0x1111111111111111111111111111111111111111': {
      eth: '9.99',
      usdt: null,
      usdc: null,
      status: 'OK',
      isRefreshing: false,
      errorTooltip: null,
      updatedAt: '2026-11-03T02:00:00.000Z',
      isStale: false,
      endpointUsed: 'https://rpc.example.com',
      blockNumber: 12347,
    },
  }
  const valWithResolved = getProfileNumericBalance(profileUnchecked, resolvedMap)
  assert(valWithResolved === 9.99, `Resolved balance map overrides snapshot (got ${valWithResolved})`)
  console.log('[PASS] Test 4: Resolved balance state map correctly overrides snapshot without RPC calls')

  // Test 5: Static markup rendering includes Balance column header and cells
  const markup = renderToStaticMarkup(
    <WalletAnalyticsBreakdownTable
      profiles={profiles}
      selectedIds={[]}
      onToggleSelectId={() => {}}
      onSelectManyIds={() => {}}
      onScopeToSelected={() => {}}
      activeTokenStat={null}
      activeTraitKind={null}
      activePositionalSlot={null}
      searchQuery=""
      onSearchQueryChange={() => {}}
    />
  )

  assert(markup.includes('Balance'), 'Markup must include Balance column header')
  assert(markup.includes('1.5000 ETH') || markup.includes('1.5000'), 'Markup must render ETH balance amount')
  assert(markup.includes('0.05000000 BTC') || markup.includes('0.05000000'), 'Markup must render BTC balance amount')
  assert(markup.includes('ETH') && markup.includes('BTC'), 'Markup must render chain native symbols')
  assert(markup.includes('overflow-x-auto'), 'Markup must contain horizontal scroll container')
  console.log('[PASS] Test 5: Table rendered with Balance header, native symbols, and scroll containment')

  console.log('=== All Analytics Balance Column Tests PASSED ===')
}

main()
