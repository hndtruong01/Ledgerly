// scripts/test-wallet-chain-badges.tsx — Unit test for Prompt 250: deduplicated, canonically sorted chain badges on Wallets rows
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildUnifiedRows } from '../components/vault/wallet-balance-types'
import { getUniqueSortedRowChains, WalletChainChips } from '../components/vault/wallet-chain-chips'
import { getEvmRegistryChains } from '../lib/chains/registry'
import type { PersistedBalanceSnapshot, Wallet } from '../types/wallet'

const assert = (condition: unknown, message: string): void => {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`)
  }
}

const makeSnapshot = (ethVal: string, checkedAt: string): PersistedBalanceSnapshot => ({
  eth: { raw: '0', formatted: ethVal },
  usdt: { raw: '0', formatted: '0.00' },
  usdc: { raw: '0', formatted: '0.00' },
  checkedAt,
  endpoint: 'https://ethereum-rpc.publicnode.com',
  blockNumber: null,
  status: 'ok',
})

function main(): void {
  const evmChains = getEvmRegistryChains()

  // Case 1: Wallet tracked on 3 chains with duplicate & inconsistently keyed chain ids
  const testWallet3Chains: Wallet = {
    id: 'w-test-3-chains',
    label: 'Treasury-MultiChain-1',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    derivationPath: "m/44'/60'/0'/0/0",
    chain: 'ethereum',
    chainFamily: 'evm',
    // Intentionally unsorted with duplicates and legacy aliases ('eth', '1', 'bsc', 'matic')
    chains: ['polygon', 'ethereum', 'eth', '1', 'bnb', 'bsc', 'polygon', 'matic'],
    balances: {
      '1': makeSnapshot('1.2500', '2026-10-29T01:00:00.000Z'),
      ethereum: makeSnapshot('1.5000', '2026-10-29T02:00:00.000Z'),
      bnb: makeSnapshot('0.5000', '2026-10-29T02:00:00.000Z'),
      matic: makeSnapshot('100.0000', '2026-10-29T02:00:00.000Z'),
    },
    createdAt: '2026-10-29T00:00:00.000Z',
    hasSecret: true,
    type: 'seed',
  }

  const unifiedRows = buildUnifiedRows([testWallet3Chains], [])
  assert(unifiedRows.length === 1, `Expected 1 unified row, got ${unifiedRows.length}`)

  const row = unifiedRows[0]
  const rowChains = getUniqueSortedRowChains(row)
  console.log('Test 1 — Input chains array :', JSON.stringify(testWallet3Chains.chains))
  console.log('Test 1 — Input balance keys :', JSON.stringify(Object.keys(testWallet3Chains.balances ?? {})))
  console.log('Test 1 — Deduplicated sorted:', JSON.stringify(rowChains))

  assert(rowChains.length === 3, `Expected exactly 3 unique chains, got ${rowChains.length}: ${rowChains.join(', ')}`)
  assert(
    rowChains[0] === 'ethereum' && rowChains[1] === 'bnb' && rowChains[2] === 'polygon',
    `Expected canonical order ['ethereum', 'bnb', 'polygon'], got ${JSON.stringify(rowChains)}`
  )

  const html = renderToStaticMarkup(
    <WalletChainChips
      row={row}
      activeChain="ethereum"
      evmChains={evmChains}
      isCheckingType={false}
      onSelectChain={() => {}}
      onCheckType={() => {}}
    />
  )

  const badgeMatches = Array.from(html.matchAll(/data-testid="wallet-chain-badge"\s+data-chain-id="([^"]+)"/g))
  const renderedChainIds = badgeMatches.map((m) => m[1])
  const labelMatches = Array.from(html.matchAll(/<span class="truncate max-w-\[55px\]">([^<]+)<\/span>/g)).map((m) => m[1])

  console.log('Test 1 — Rendered badge chain IDs :', JSON.stringify(renderedChainIds))
  console.log('Test 1 — Rendered badge labels    :', JSON.stringify(labelMatches))

  assert(renderedChainIds.length === 3, `Expected 3 rendered badge elements, got ${renderedChainIds.length}`)
  assert(new Set(renderedChainIds).size === 3, 'Expected all 3 rendered chain IDs to be unique')
  assert(
    JSON.stringify(labelMatches) === JSON.stringify(['ETH', 'BNB', 'POL']),
    `Expected badge labels ['ETH', 'BNB', 'POL'], got ${JSON.stringify(labelMatches)}`
  )

  // Case 2: Wallet tracked on 3 ETH-gas chains (Ethereum, Arbitrum, Base) -> distinct badges ['ETH', 'ARB', 'BASE']
  const l2Wallet: Wallet = {
    id: 'w-test-l2',
    label: 'L2-Wallet-1',
    address: '0x1111111111111111111111111111111111111111',
    derivationPath: "m/44'/60'/0'/0/0",
    chain: 'ethereum',
    chainFamily: 'evm',
    chains: ['base', 'ethereum', 'arbitrum', 'arb', '8453'],
    createdAt: '2026-10-29T00:00:00.000Z',
    hasSecret: false,
    type: 'seed',
  }
  const [l2Row] = buildUnifiedRows([l2Wallet], [])
  const l2Html = renderToStaticMarkup(
    <WalletChainChips
      row={l2Row}
      activeChain="ethereum"
      evmChains={evmChains}
      isCheckingType={false}
      onSelectChain={() => {}}
      onCheckType={() => {}}
    />
  )
  const l2Labels = Array.from(l2Html.matchAll(/<span class="truncate max-w-\[55px\]">([^<]+)<\/span>/g)).map((m) => m[1])
  console.log('Test 2 — ETH + Arbitrum + Base badge labels:', JSON.stringify(l2Labels))
  assert(
    JSON.stringify(l2Labels) === JSON.stringify(['ETH', 'ARB', 'BASE']),
    `Expected ['ETH', 'ARB', 'BASE'] (no duplicate ETH labels), got ${JSON.stringify(l2Labels)}`
  )

  console.log('PASS: Wallet tracked on 3 chains renders exactly 3 unique, canonically sorted badges.')
}

main()
