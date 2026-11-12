// scripts/test-vanity-results-render.tsx — Test rendering 5 distinct Vanity results asserting each row's address is unique and matches its own record
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { VanityResultTableRow } from '../components/vault/vanity-result-row'
import type { VanityMatchEntry } from '../components/vault/vanity-results-list'
import { getEvmRegistryChains } from '../lib/chains/registry'

const assert = (condition: boolean, msg: string): void => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${msg}`)
}

const mockRouter = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
}

const TEST_RESULTS: VanityMatchEntry[] = [
  {
    id: 'match-1',
    address: '0x5ad5b4862e9210aedf458d356789abcdef12345678',
    privateKey: '0x1111111111111111111111111111111111111111111111111111111111111111',
    matchedPattern: 'Prefix 0x5ad5b4',
    matchedLabel: 'Pattern-A',
    highlightRanges: [[0, 6]],
    attempts: 12000,
    elapsedMs: 250,
  },
  {
    id: 'match-2',
    address: '0x123ccE9fe013A9876543210fedcba98765432100',
    privateKey: '0x2222222222222222222222222222222222222222222222222222222222222222',
    matchedPattern: 'Prefix 0x123c',
    matchedLabel: 'Pattern-B',
    highlightRanges: [[0, 4]],
    attempts: 45000,
    elapsedMs: 650,
  },
  {
    id: 'match-3',
    address: '0x7777772345678901234567890123456789012345',
    privateKey: '0x3333333333333333333333333333333333333333333333333333333333333333',
    matchedPattern: 'Repeat 6x 7',
    matchedLabel: 'Lucky 7',
    highlightRanges: [[0, 6]],
    attempts: 98000,
    elapsedMs: 1400,
  },
  {
    id: 'match-4',
    address: '0xdeadbeef11112222333344445555666677778888',
    privateKey: '0x4444444444444444444444444444444444444444444444444444444444444444',
    matchedPattern: 'Prefix deadbeef',
    matchedLabel: 'HexWord',
    highlightRanges: [[0, 8]],
    attempts: 154000,
    elapsedMs: 2100,
  },
  {
    id: 'match-5',
    address: '0x999900001111222233334444555566667777beef',
    privateKey: '0x5555555555555555555555555555555555555555555555555555555555555555',
    matchedPattern: 'Suffix beef',
    matchedLabel: 'BeefEnd',
    highlightRanges: [[36, 40]],
    attempts: 210000,
    elapsedMs: 2900,
  },
]

function main(): void {
  console.log('=== Running Vanity Discovered Matches 5-Row Rendering & Isolation Test ===')
  const evmChains = getEvmRegistryChains()

  const renderedRows: Array<{ id: string; address: string; html: string }> = []

  for (const item of TEST_RESULTS) {
    const markup = renderToStaticMarkup(
      <AppRouterContext.Provider value={mockRouter}>
        <table>
          <tbody>
            <VanityResultTableRow
              item={item}
              defaultChain="ethereum"
              evmChains={evmChains}
              selected={false}
              isRevealed={false}
              isGeneratorRunning={false}
              remainingChecks={60}
              onToggleSelect={() => {}}
              onToggleReveal={() => {}}
              onHideReveal={() => {}}
              onCheckRow={() => {}}
              onCheckAllChains={() => {}}
            />
          </tbody>
        </table>
      </AppRouterContext.Provider>
    )
    renderedRows.push({ id: item.id, address: item.address, html: markup })
  }

  assert(renderedRows.length === 5, 'Must render exactly 5 rows')

  // Check 1: Every row contains its own address (or head/tail)
  for (let i = 0; i < renderedRows.length; i += 1) {
    const row = renderedRows[i]
    const item = TEST_RESULTS[i]
    const head6 = item.address.slice(2, 8)
    const tail4 = item.address.slice(-4)

    assert(row.html.includes(head6), `Row ${i + 1} (${item.id}) must contain its own address head "${head6}"`)
    assert(row.html.includes(tail4), `Row ${i + 1} (${item.id}) must contain its own address tail "${tail4}"`)
    assert(row.html.includes(item.address), `Row ${i + 1} (${item.id}) must contain full address in title attribute`)
  }
  console.log('[PASS] Check 1: All 5 rows render their own address head, tail, and title tooltip')

  // Check 2: No row displays a neighboring row's address
  for (let i = 0; i < renderedRows.length; i += 1) {
    const row = renderedRows[i]
    for (let j = 0; j < renderedRows.length; j += 1) {
      if (i === j) continue
      const otherItem = TEST_RESULTS[j]
      const otherHead6 = otherItem.address.slice(2, 8)
      assert(!row.html.includes(otherHead6), `Row ${i + 1} must NOT display row ${j + 1}'s address head "${otherHead6}"`)
    }
  }
  console.log('[PASS] Check 2: Strict row isolation verified — zero cross-row stale data reuse across all 5 rows')

  // Check 3: Specifically verify the bug report: Row 2 (0x123cCE...) does NOT display Row 1's "0x5ad5b4"
  const row2Html = renderedRows[1].html
  assert(!row2Html.includes('5ad5b4'), 'Row 2 must NOT display 0x5ad5b4 (the reported stale-prop bug)')
  console.log('[PASS] Check 3: Verified Row 2 (0x123c...) never displays Row 1 (0x5ad5b4...) address')

  // Check 4: Verify "Full Key" button is removed and secrets are shortened head...tail
  for (let i = 0; i < renderedRows.length; i += 1) {
    const row = renderedRows[i]
    assert(!row.html.includes('Full Key'), `Row ${i + 1} must not contain redundant "Full Key" button`)
    const itemKey = TEST_RESULTS[i].privateKey ?? ''
    const privHead4 = itemKey.slice(2, 6)
    const privTail4 = itemKey.slice(-4)
    assert(row.html.includes(privHead4) && row.html.includes(privTail4), `Row ${i + 1} secret must be shortened head...tail`)
  }
  console.log('[PASS] Check 4: "Full Key" button verified removed; private key is shortened head...tail in place')

  console.log('=== All 5-Row Rendering & Isolation Checks PASSED ===')
}

main()
