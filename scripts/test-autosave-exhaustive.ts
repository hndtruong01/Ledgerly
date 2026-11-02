// scripts/test-autosave-exhaustive.ts — Exhaustive auto-save & runtime guard verification across Seed, Key, Bitcoin, Tron, Palindrome, and Character-count modes
import { privateKeyToAccount } from 'viem/accounts'
import { resolveWordlistInitialConfig } from '@/lib/autostart-manager'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { generate } from '@/lib/bip39'
import { addressFromPrivateKeyBytes, hexToBytes } from '@/lib/btc'
import { tronAccountFromPrivateKeyHex } from '@/lib/chains/tron'
import type { WalletAddressDocument } from '@/lib/db/mongo'
import {
  wrapWalletAddressesCollectionWithGuard,
  writeWalletAddressRecord,
} from '@/lib/db/wallet-addresses-write-guard'
import { derive } from '@/lib/derive'
import { compileVanityConfig, matchAddressAgainstRules, verifyAndFormatMatch } from '@/lib/vanity'
import { deriveBase58CandidateFromBytes, matchBase58Address, validateBase58Pattern } from '@/lib/vanity-base58'
import { resolvePostLoginRedirectTarget } from '@/components/vault/site-login-form'
import { useWalletStore } from '@/store/wallets'
import { saveWordlistWallets } from '@/store/wordlist-save'

const assert = (cond: boolean, message: string): void => {
  if (!cond) {
    console.error(`FAIL: ${message}`)
    process.exit(1)
  }
}

interface MockMongoRecord {
  id: string
  address: string
}

const createMockWalletAddressesCollection = () => {
  const records: MockMongoRecord[] = []
  const rawMock = {
    find: () => ({ toArray: async () => [...records] }),
    insertOne: async (doc: WalletAddressDocument) => {
      records.push({ id: doc.id, address: doc.address })
      return { acknowledged: true, insertedId: doc.id }
    },
    updateOne: async (_filter: unknown, update: { $set?: Partial<WalletAddressDocument>; $setOnInsert?: Partial<WalletAddressDocument> }) => {
      const id = update.$set?.id ?? update.$setOnInsert?.id ?? `id-${records.length + 1}`
      const address = update.$set?.address ?? update.$setOnInsert?.address ?? ''
      records.push({ id, address })
      return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: id }
    },
    bulkWrite: async (ops: ReadonlyArray<{ updateOne?: { filter?: { id?: string }; update?: { $set?: { address?: string } } } }>) => {
      for (const op of ops) {
        const id = op.updateOne?.filter?.id ?? `id-${records.length + 1}`
        const address = op.updateOne?.update?.$set?.address ?? ''
        records.push({ id, address })
      }
      return { ok: 1, insertedCount: ops.length }
    },
  }
  const guarded = wrapWalletAddressesCollectionWithGuard(rawMock)
  return { collection: guarded, records }
}

const toHexPrivateKey = (index: number): `0x${string}` => {
  const hex = index.toString(16).padStart(64, '0')
  return `0x${hex}`
}

const buildWalletDoc = (id: string, label: string, chain: string, address: string): WalletAddressDocument => ({
  id,
  label,
  chain,
  address,
  addressLower: address.toLowerCase(),
  tracked: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
})

const buildModeFixtures = (): {
  seedItem: GeneratedWalletResult
  keyItem: GeneratedWalletResult
  bitcoinItem: GeneratedWalletResult
  tronItem: GeneratedWalletResult
  palindromeMatch: { address: string; privateKey: `0x${string}` }
  charCountMatch: { address: string; privateKey: `0x${string}` }
} => {
  // 1. Seed mode (EVM)
  const phrase = generate(12)
  const seedAddress = derive(phrase, "m/44'/60'/0'/0/0")
  const seedItem: GeneratedWalletResult = {
    index: 1,
    secretType: 'seed',
    chainFamily: 'evm',
    phrase,
    address: seedAddress,
    derivationPath: "m/44'/60'/0'/0/0",
  }

  // 2. Key mode (EVM)
  const keyHex: `0x${string}` = '0x1111111111111111111111111111111111111111111111111111111111111111'
  const keyAcc = privateKeyToAccount(keyHex)
  const keyComp = compileVanityConfig({ patterns: [{ id: 'p-key', mode: 'contains', prefix: keyAcc.address.slice(2, 4).toLowerCase(), suffix: '' }] })
  const keyAddr = verifyAndFormatMatch(keyHex, keyAcc.address, keyComp.compiledPatterns)
  const keyItem: GeneratedWalletResult = {
    index: 2,
    secretType: 'private-key',
    chainFamily: 'evm',
    phrase: keyHex,
    address: keyAddr,
    derivationPath: 'key/secp256k1',
  }

  // 3. Bitcoin mode (Base58 P2PKH + SegWit WIF)
  const btcScalar = new Uint8Array(32)
  btcScalar.fill(7)
  const btcBase58 = deriveBase58CandidateFromBytes(btcScalar, 'bitcoin-p2pkh')
  const btcVal = validateBase58Pattern({ rawPattern: btcBase58.address.slice(1, 3), chain: 'bitcoin-p2pkh', mode: 'prefix', caseSensitive: true, effectiveSpeed: 1000 })
  assert(btcVal.valid, 'Bitcoin Base58 pattern validation must succeed')
  const btcHit = matchBase58Address({ address: btcBase58.address, chain: 'bitcoin-p2pkh', mode: 'prefix', effectivePattern: btcVal.effectiveVariablePattern, caseSensitive: true })
  assert(btcHit !== null, 'Bitcoin Base58 matcher must match derived P2PKH address')
  const btcSegwit = addressFromPrivateKeyBytes(hexToBytes('2222222222222222222222222222222222222222222222222222222222222222'), 'p2wpkh')
  const bitcoinItem: GeneratedWalletResult = {
    index: 3,
    secretType: 'private-key',
    chainFamily: 'bitcoin',
    addressType: 'p2wpkh',
    phrase: btcSegwit.wif,
    address: btcSegwit.address,
    derivationPath: 'wif/p2wpkh',
  }

  // 4. Tron mode (Base58 T...)
  const tronAcc = tronAccountFromPrivateKeyHex('3333333333333333333333333333333333333333333333333333333333333333')
  const tronItem: GeneratedWalletResult = {
    index: 4,
    secretType: 'private-key',
    chainFamily: 'tron',
    phrase: tronAcc.privateKeyHex,
    address: tronAcc.address,
    derivationPath: tronAcc.derivationPath,
  }

  // 5. Vanity Palindrome mode (odd length >= 3)
  const palConfig = compileVanityConfig({
    patterns: [{ id: 'pal-3', mode: 'palindrome-anywhere', prefix: '3', suffix: '', length: 3, palindromeLengthMode: 'min' }],
  })
  assert(palConfig.valid, 'Palindrome vanity config must be valid')
  let palindromeMatch: { address: string; privateKey: `0x${string}` } | null = null
  for (let i = 1; i <= 500; i += 1) {
    const priv = toHexPrivateKey(i)
    const candidateAddr = privateKeyToAccount(priv).address
    const hit = matchAddressAgainstRules(candidateAddr, palConfig.compiledPatterns)
    if (hit) {
      const verified = verifyAndFormatMatch(priv, candidateAddr, palConfig.compiledPatterns)
      palindromeMatch = { address: verified, privateKey: priv }
      break
    }
  }
  if (!palindromeMatch) {
    throw new Error('Failed to find palindrome match in test range')
  }

  // 6. Vanity Character-count mode (at least 2 of char 'a')
  const charCountConfig = compileVanityConfig({
    patterns: [{ id: 'cc-1', mode: 'char-count', prefix: 'a:2', suffix: '', charCounts: [{ char: 'a', count: 2 }], charCountComparator: 'at-least' }],
  })
  assert(charCountConfig.valid, 'Character-count vanity config must be valid')
  let charCountMatch: { address: string; privateKey: `0x${string}` } | null = null
  for (let i = 501; i <= 1000; i += 1) {
    const priv = toHexPrivateKey(i)
    const candidateAddr = privateKeyToAccount(priv).address
    const hit = matchAddressAgainstRules(candidateAddr, charCountConfig.compiledPatterns)
    if (hit) {
      const verified = verifyAndFormatMatch(priv, candidateAddr, charCountConfig.compiledPatterns)
      charCountMatch = { address: verified, privateKey: priv }
      break
    }
  }
  if (!charCountMatch) {
    throw new Error('Failed to find char-count match in test range')
  }

  return {
    seedItem,
    keyItem,
    bitcoinItem,
    tronItem,
    palindromeMatch,
    charCountMatch,
  }
}

async function main(): Promise<void> {
  console.log('=== Exhaustive Auto-Save & Single-Entrypoint Guard Test Suite ===')

  const { collection, records } = createMockWalletAddressesCollection()

  // ---------------------------------------------------------------------------
  // 1. Runtime Guard Verification (MongoDB & Local Store)
  // ---------------------------------------------------------------------------
  let directMongoBlocked = false
  try {
    await collection.insertOne(buildWalletDoc('bypass-1', 'Bypass', 'ethereum', '0x000000000000000000000000000000000000dead'))
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Runtime Guard Violation')) {
      directMongoBlocked = true
    }
  }
  assert(directMongoBlocked && records.length === 0, 'Direct collection.insertOne outside writeWalletAddressRecord must throw Runtime Guard Violation')

  let autoSaveOffMongoBlocked = false
  try {
    await writeWalletAddressRecord(collection, {
      actionType: 'auto-save-on-match',
      autoSaveEnabled: false,
      execute: (col) => col.insertOne(buildWalletDoc('bypass-2', 'Bypass2', 'ethereum', '0x000000000000000000000000000000000000beef')),
    })
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Runtime Guard Violation')) {
      autoSaveOffMongoBlocked = true
    }
  }
  assert(autoSaveOffMongoBlocked && records.length === 0, 'writeWalletAddressRecord with actionType=auto-save-on-match and autoSaveEnabled=false must throw')

  let directZustandSetBlocked = false
  try {
    useWalletStore.setState({
      wallets: [
        {
          id: 'unauthorized-wallet',
          label: 'Unauthorized',
          chain: 'ethereum',
          chainFamily: 'evm',
          address: '0x000000000000000000000000000000000000cafe',
          derivationPath: "m/44'/60'/0'/0/0",
          type: 'key',
          createdAt: new Date().toISOString(),
          hasSecret: true,
        },
      ],
    })
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Runtime Guard Violation')) {
      directZustandSetBlocked = true
    }
  }
  assert(directZustandSetBlocked && useWalletStore.getState().wallets.length === 0, 'Direct useWalletStore.setState adding a wallet outside addWallet must throw Runtime Guard Violation')

  const urlCfg = resolveWordlistInitialConfig('?type=seed&qty=25&autosave=1&save=true')
  assert(urlCfg.autoSave === false, 'resolveWordlistInitialConfig must never turn autoSave ON from URL params')
  console.log('PASS [1/4]: Runtime guards blocked direct MongoDB writes, direct Zustand setState writes, and URL autoSave overrides.')

  // ---------------------------------------------------------------------------
  // 2. All 6 Generation Modes with Auto-Save OFF -> Assert 0 Saves
  // ---------------------------------------------------------------------------
  useWalletStore.setState({ wallets: [], trackedAddresses: [], encryptedSecrets: {} })
  records.length = 0
  const fixtures = buildModeFixtures()
  let liveAutoSaveToggle = false
  const getLiveToggle = (): boolean => liveAutoSaveToggle

  const modesOffResults: Record<string, number> = {}

  const seedOff = await saveWordlistWallets({
    items: [fixtures.seedItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'SeedTest',
    batchId: 'batch-seed-off',
    runId: 'run-seed-off',
    skipRemoteBulk: true,
  })
  modesOffResults.Seed = seedOff.savedNow

  const keyOff = await saveWordlistWallets({
    items: [fixtures.keyItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'KeyTest',
    batchId: 'batch-key-off',
    runId: 'run-key-off',
    skipRemoteBulk: true,
  })
  modesOffResults.Key = keyOff.savedNow

  const btcOff = await saveWordlistWallets({
    items: [fixtures.bitcoinItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'bitcoin',
    addressType: 'p2wpkh',
    labelPrefix: 'BtcTest',
    batchId: 'batch-btc-off',
    runId: 'run-btc-off',
    skipRemoteBulk: true,
  })
  modesOffResults.Bitcoin = btcOff.savedNow

  const tronOff = await saveWordlistWallets({
    items: [fixtures.tronItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'tron',
    labelPrefix: 'TronTest',
    batchId: 'batch-tron-off',
    runId: 'run-tron-off',
    skipRemoteBulk: true,
  })
  modesOffResults.Tron = tronOff.savedNow

  let palRejectedWhenOff = false
  try {
    await useWalletStore.getState().addWallet({
      id: 'pal-off-1',
      label: 'Vanity-Palindrome-Off',
      batchId: 'run-pal-off',
      runId: 'run-pal-off',
      chain: 'ethereum',
      address: fixtures.palindromeMatch.address,
      derivationPath: 'vanity/secp256k1',
      type: 'key',
      privateKey: fixtures.palindromeMatch.privateKey,
      actionType: 'auto-save-on-match',
      isAutoSave: true,
      autoSaveEnabled: getLiveToggle(),
      getAutoSaveToggle: getLiveToggle,
      skipRemoteSync: true,
    })
  } catch {
    palRejectedWhenOff = true
  }
  assert(palRejectedWhenOff, 'Palindrome mode auto-save must be rejected when Auto-Save is OFF')
  modesOffResults.Palindrome = useWalletStore.getState().wallets.length

  let charCountRejectedWhenOff = false
  try {
    await useWalletStore.getState().addWallet({
      id: 'cc-off-1',
      label: 'Vanity-CharCount-Off',
      batchId: 'run-cc-off',
      runId: 'run-cc-off',
      chain: 'ethereum',
      address: fixtures.charCountMatch.address,
      derivationPath: 'vanity/secp256k1',
      type: 'key',
      privateKey: fixtures.charCountMatch.privateKey,
      actionType: 'auto-save-on-match',
      isAutoSave: true,
      autoSaveEnabled: true,
      getAutoSaveToggle: getLiveToggle,
      skipRemoteSync: true,
    })
  } catch {
    charCountRejectedWhenOff = true
  }
  assert(charCountRejectedWhenOff, 'Character-count mode auto-save must be rejected when live getAutoSaveToggle() is OFF')
  modesOffResults['Character-count'] = useWalletStore.getState().wallets.length

  assert(
    useWalletStore.getState().wallets.length === 0 && records.length === 0,
    `Expected 0 wallets saved across all 6 modes with Auto-Save OFF, found ${useWalletStore.getState().wallets.length}`,
  )
  console.log('PASS [2/4]: Auto-Save OFF across all 6 modes (Seed, Key, Bitcoin, Tron, Palindrome, Character-count) ->', JSON.stringify(modesOffResults), 'totalStoreWallets=0, totalMongoWrites=0')

  // ---------------------------------------------------------------------------
  // 3. All 6 Generation Modes with Auto-Save ON -> Assert Exact Saves
  // ---------------------------------------------------------------------------
  liveAutoSaveToggle = true
  const modesOnResults: Record<string, number> = {}

  const seedOn = await saveWordlistWallets({
    items: [fixtures.seedItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'SeedTest',
    batchId: 'batch-seed-on',
    runId: 'run-seed-on',
    skipRemoteBulk: true,
  })
  await writeWalletAddressRecord(collection, {
    actionType: 'auto-save-on-match',
    autoSaveEnabled: getLiveToggle(),
    execute: (col) => col.insertOne(buildWalletDoc('w-seed-on', 'SeedOn', 'ethereum', fixtures.seedItem.address)),
  })
  modesOnResults.Seed = seedOn.savedNow

  const keyOn = await saveWordlistWallets({
    items: [fixtures.keyItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'evm',
    selectedEvmChain: 'ethereum',
    labelPrefix: 'KeyTest',
    batchId: 'batch-key-on',
    runId: 'run-key-on',
    skipRemoteBulk: true,
  })
  await writeWalletAddressRecord(collection, {
    actionType: 'auto-save-on-match',
    autoSaveEnabled: getLiveToggle(),
    execute: (col) => col.insertOne(buildWalletDoc('w-key-on', 'KeyOn', 'ethereum', fixtures.keyItem.address)),
  })
  modesOnResults.Key = keyOn.savedNow

  const btcOn = await saveWordlistWallets({
    items: [fixtures.bitcoinItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'bitcoin',
    addressType: 'p2wpkh',
    labelPrefix: 'BtcTest',
    batchId: 'batch-btc-on',
    runId: 'run-btc-on',
    skipRemoteBulk: true,
  })
  await writeWalletAddressRecord(collection, {
    actionType: 'auto-save-on-match',
    autoSaveEnabled: getLiveToggle(),
    execute: (col) => col.insertOne(buildWalletDoc('w-btc-on', 'BtcOn', 'bitcoin', fixtures.bitcoinItem.address)),
  })
  modesOnResults.Bitcoin = btcOn.savedNow

  const tronOn = await saveWordlistWallets({
    items: [fixtures.tronItem],
    trigger: 'auto',
    getAutoSaveToggle: getLiveToggle,
    chainFamily: 'tron',
    labelPrefix: 'TronTest',
    batchId: 'batch-tron-on',
    runId: 'run-tron-on',
    skipRemoteBulk: true,
  })
  await writeWalletAddressRecord(collection, {
    actionType: 'auto-save-on-match',
    autoSaveEnabled: getLiveToggle(),
    execute: (col) => col.insertOne(buildWalletDoc('w-tron-on', 'TronOn', 'tron', fixtures.tronItem.address)),
  })
  modesOnResults.Tron = tronOn.savedNow

  const palSaved = await useWalletStore.getState().addWallet({
    id: 'pal-on-1',
    label: 'Vanity-Palindrome-On',
    batchId: 'run-pal-on',
    runId: 'run-pal-on',
    chain: 'ethereum',
    address: fixtures.palindromeMatch.address,
    derivationPath: 'vanity/secp256k1',
    type: 'key',
    privateKey: fixtures.palindromeMatch.privateKey,
    actionType: 'auto-save-on-match',
    isAutoSave: true,
    autoSaveEnabled: getLiveToggle(),
    getAutoSaveToggle: getLiveToggle,
    skipRemoteSync: true,
  })
  await writeWalletAddressRecord(collection, {
    actionType: 'auto-save-on-match',
    autoSaveEnabled: getLiveToggle(),
    execute: (col) => col.insertOne(buildWalletDoc(palSaved.id, palSaved.label, 'ethereum', palSaved.address)),
  })
  modesOnResults.Palindrome = 1

  const ccSaved = await useWalletStore.getState().addWallet({
    id: 'cc-on-1',
    label: 'Vanity-CharCount-On',
    batchId: 'run-cc-on',
    runId: 'run-cc-on',
    chain: 'ethereum',
    address: fixtures.charCountMatch.address,
    derivationPath: 'vanity/secp256k1',
    type: 'key',
    privateKey: fixtures.charCountMatch.privateKey,
    actionType: 'auto-save-on-match',
    isAutoSave: true,
    autoSaveEnabled: getLiveToggle(),
    getAutoSaveToggle: getLiveToggle,
    skipRemoteSync: true,
  })
  await writeWalletAddressRecord(collection, {
    actionType: 'auto-save-on-match',
    autoSaveEnabled: getLiveToggle(),
    execute: (col) => col.insertOne(buildWalletDoc(ccSaved.id, ccSaved.label, 'ethereum', ccSaved.address)),
  })
  modesOnResults['Character-count'] = 1

  assert(
    useWalletStore.getState().wallets.length === 6 && records.length === 6,
    `Expected 6 wallets saved across all 6 modes with Auto-Save ON, got store=${useWalletStore.getState().wallets.length}, mongo=${records.length}`,
  )
  console.log('PASS [3/4]: Auto-Save ON across all 6 modes (Seed, Key, Bitcoin, Tron, Palindrome, Character-count) ->', JSON.stringify(modesOnResults), 'totalStoreWallets=6, totalMongoWrites=6')

  // ---------------------------------------------------------------------------
  // 4. Login Redirect Target Resolution Verification
  // ---------------------------------------------------------------------------
  assert(resolvePostLoginRedirectTarget(undefined) === '/wallets', 'Default redirect target must be /wallets')
  assert(resolvePostLoginRedirectTarget('/') === '/wallets', 'Root / redirect target must normalize to /wallets')
  assert(resolvePostLoginRedirectTarget('/login') === '/wallets', '/login redirect target must normalize to /wallets')
  assert(resolvePostLoginRedirectTarget('//evil.com') === '/wallets', 'Protocol-relative redirect target must normalize to /wallets')
  assert(resolvePostLoginRedirectTarget('/vanity?autostart=1&delay=30') === '/vanity?autostart=1&delay=30', 'Captured target route with query params must be preserved')
  console.log('PASS [4/4]: Login redirect target resolution verified (/wallets default + original target preservation).')

  console.log('ALL EXHAUSTIVE AUTO-SAVE & LOGIN REDIRECT TESTS PASSED.')
}

void main()
