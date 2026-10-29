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
      secretType: 'mnemonic',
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

  // Reset store state and unlock ephemeral vault for testing
  useWalletStore.setState({ wallets: [], isUnlocked: true })

  // 1. Verify URL parser cannot force autosave=true even when save=1&autosave=1&autostart=1 is passed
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

  // 2. Run generation with Auto-Save toggle OFF (false)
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

  // 3. Run generation with Auto-Save toggle ON (true)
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
    skipRemoteBulk: true,
  })

  const savedWallets = useWalletStore.getState().wallets
  assert.equal(resultOn.savedNow, batchOn.length, 'Expected all generated wallets to be saved when Auto-Save is ON')
  assert.equal(savedWallets.length, batchOn.length, 'Expected store wallet count to match generated batch')

  for (const item of batchOn) {
    const match = savedWallets.find(
      (w) =>
        w.address.toLowerCase() === item.address.toLowerCase() &&
        w.batchId === 'batch-on-002',
    )
    assert.ok(match, `Expected generated wallet #${item.index} (${item.address}) to be present in store`)
  }
  console.log(
    `[PASS] Generation with Auto-Save ON: generated=${batchOn.length}, savedNow=${resultOn.savedNow}, storeCount=${savedWallets.length}`,
  )
  console.log(
    '       Saved EVM addresses:',
    savedWallets.map((w) => `${w.label} -> ${w.address}`).join(', '),
  )

  // 4. Verify mid-flight toggle flip (turning Auto-Save OFF immediately stops saving)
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
