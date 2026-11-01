// scripts/test-autosave.ts — Verification suite for Wordlist auto-save and default tracked=false invariant

import assert from 'node:assert/strict'
import { AutoSaveQueueManager } from '@/lib/autostart-manager'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { generate } from '@/lib/bip39'
import { DEFAULT_DERIVATION_PATH, previewDerivation } from '@/lib/derive'
import { parseUrlStateForPage } from '@/lib/url-state/parser'
import { useWalletStore } from '@/store/wallets'
import { saveWordlistWallets } from '@/store/wordlist-save'

function generateWordlistBatch(count: number): GeneratedWalletResult[] {
  const items: GeneratedWalletResult[] = []
  for (let i = 0; i < count; i++) {
    const phrase = generate(12)
    const derived = previewDerivation(phrase, DEFAULT_DERIVATION_PATH)
    items.push({
      index: i + 1,
      secretType: 'seed',
      phrase,
      address: derived.address,
      derivationPath: derived.derivationPath,
      chainFamily: 'evm',
    })
  }
  return items
}

async function runTests(): Promise<void> {
  console.log('=== Wordlist Auto-Save Verification Suite ===\n')

  useWalletStore.setState({ wallets: [], trackedAddresses: [], isUnlocked: true })

  const parsedUrl = parseUrlStateForPage(
    'wordlist',
    '?autostart=1&delay=2&save=1&autosave=1&qty=3',
    { allowLinkAutostart: true },
  )
  assert.equal(
    parsedUrl.state.autosave,
    false,
    'URL parameter save=1 / autosave=1 must NEVER enable autosave in state',
  )
  console.log('[PASS] URL parser test: ?autostart=1&save=1&autosave=1 keeps state.autosave === false')

  let autoSaveToggle = false
  const batchOff = generateWordlistBatch(4)
  const queueOff = new AutoSaveQueueManager(100)

  const resultOff = await saveWordlistWallets({
    items: batchOff,
    trigger: 'auto',
    getAutoSaveToggle: () => autoSaveToggle,
    autoSaveQueue: queueOff,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'Wordlist-Batch-',
    batchId: 'batch-off-001',
    skipRemoteBulk: true,
  })

  assert.equal(resultOff.savedNow, 0, 'Expected savedNow === 0 when Auto-Save toggle is OFF')
  assert.equal(resultOff.savedIndices.length, 0, 'Expected savedIndices to be empty when Auto-Save is OFF')
  assert.equal(
    useWalletStore.getState().wallets.length,
    0,
    'Expected 0 wallets in store when Auto-Save toggle is OFF',
  )
  console.log(
    `[PASS] Generation with Auto-Save OFF: generated=${batchOff.length}, savedNow=${resultOff.savedNow}, storeCount=${useWalletStore.getState().wallets.length}`,
  )

  autoSaveToggle = true
  const batchOn = generateWordlistBatch(3)
  const queueOn = new AutoSaveQueueManager(100)

  const resultOn = await saveWordlistWallets({
    items: batchOn,
    trigger: 'auto',
    getAutoSaveToggle: () => autoSaveToggle,
    autoSaveQueue: queueOn,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'Wordlist-Batch-',
    batchId: 'batch-on-002',
    runId: 'run-on-002',
    skipRemoteBulk: true,
  })

  const savedWallets = useWalletStore.getState().wallets
  const trackedList = useWalletStore.getState().trackedAddresses
  assert.equal(resultOn.savedNow, batchOn.length, 'Expected all generated wallets to be saved when Auto-Save is ON')
  assert.equal(savedWallets.length, batchOn.length, 'Expected store wallet count to match generated batch')
  assert.equal(trackedList.length, 0, 'Expected freshly generated wallets NOT to be added to trackedAddresses watchlist')

  for (const item of batchOn) {
    const match = savedWallets.find(
      (w) =>
        w.address.toLowerCase() === item.address.toLowerCase() &&
        w.batchId === 'batch-on-002',
    )
    assert.ok(match, `Expected generated wallet #${item.index} (${item.address}) to be present in store`)
    assert.equal(
      trackedList.some((t) => t.address.toLowerCase() === item.address.toLowerCase() && t.tracked),
      false,
      'Expected freshly generated wallet to have tracked === false',
    )
    assert.equal(match.runId, 'run-on-002', 'Expected freshly generated wallet to carry runId')
  }
  console.log(
    `[PASS] Generation with Auto-Save ON: generated=${batchOn.length}, savedNow=${resultOn.savedNow}, storeCount=${savedWallets.length}, trackedCount=${trackedList.length}`,
  )

  autoSaveToggle = false
  const batchAfterFlip = generateWordlistBatch(2)
  const resultAfterFlip = await saveWordlistWallets({
    items: batchAfterFlip,
    trigger: 'auto',
    getAutoSaveToggle: () => autoSaveToggle,
    autoSaveQueue: queueOn,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'Wordlist-Batch-',
    batchId: 'batch-flip-003',
    skipRemoteBulk: true,
  })

  assert.equal(resultAfterFlip.savedNow, 0, 'Expected 0 saves after flipping Auto-Save toggle back to OFF')
  assert.equal(
    useWalletStore.getState().wallets.length,
    batchOn.length,
    'Store wallet count must remain unchanged after Auto-Save is turned OFF',
  )
  console.log(
    `[PASS] Mid-flight toggle flip to OFF: generated=${batchAfterFlip.length}, savedNow=${resultAfterFlip.savedNow}, storeCount=${useWalletStore.getState().wallets.length}`,
  )

  console.log('\nALL AUTO-SAVE TESTS PASSED.')
}

runTests().catch((err) => {
  console.error('AUTO-SAVE TEST FAILED:', err)
  process.exit(1)
})
