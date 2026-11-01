// scripts/test-navigation-cache.ts — Unit test verifying Wallets -> Generator -> Wallets navigation triggers 0 network fetches when clean and refetches when invalidated

import assert from 'node:assert/strict'
import { useWalletStore } from '@/store/wallets'

async function runNavigationCacheTests(): Promise<void> {
  console.log('=== Wallets Back-Navigation Cache Unit Test ===\n')

  let networkFetchCount = 0
  const originalFetch = globalThis.fetch

  globalThis.fetch = (async () => {
    networkFetchCount += 1
    return new Response(
      JSON.stringify({
        ok: true,
        addresses: [],
        settings: {
          key: 'global',
          customChains: [],
          rpcUrls: {},
          tokens: [],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }) as typeof fetch

  try {
    // 1. Initial load: store cache is not fresh (isRemoteCacheFresh: false)
    useWalletStore.setState({
      wallets: [],
      trackedAddresses: [],
      isRemoteCacheFresh: false,
      hasUploadedInitialLocal: true,
      syncStatus: 'offline',
    })

    await useWalletStore.getState().syncWithMongo({ force: false })
    const callsAfterInitialSync = networkFetchCount
    assert.ok(callsAfterInitialSync > 0, 'Initial sync must perform network fetch')
    assert.equal(
      useWalletStore.getState().isRemoteCacheFresh,
      true,
      'Store must mark isRemoteCacheFresh = true after clean sync'
    )

    // 2. Simulate navigating Wallets -> Generator -> Wallets without mutating wallet list
    networkFetchCount = 0
    await useWalletStore.getState().syncWithMongo({ force: false })
    assert.equal(
      networkFetchCount,
      0,
      'Expected 0 network calls on back-navigation when isRemoteCacheFresh === true'
    )
    console.log('[PASS] Clean back-navigation (Wallets -> Generator -> Wallets) made 0 network calls')

    // 3. Simulate invalidating cache (e.g. saving or deleting wallets) and navigating back
    useWalletStore.getState().markRemoteCacheDirty()
    assert.equal(
      useWalletStore.getState().isRemoteCacheFresh,
      false,
      'markRemoteCacheDirty() must set isRemoteCacheFresh = false'
    )

    await useWalletStore.getState().syncWithMongo({ force: false })
    assert.ok(
      networkFetchCount > 0,
      'Expected non-zero network calls after cache invalidation'
    )
    console.log(`[PASS] Invalidated cache triggered refetch (${networkFetchCount} network calls)`)
  } finally {
    globalThis.fetch = originalFetch
  }
}

runNavigationCacheTests().catch((err) => {
  console.error('NAVIGATION CACHE TEST FAILED:', err)
  process.exit(1)
})
