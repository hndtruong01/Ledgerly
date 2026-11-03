// scripts/test-autosave-exhaustive.ts — Exhaustive auto-save & runtime guard verification across all modes with secret re-derivation and Nov 2 regression test
import { privateKeyToAccount } from 'viem/accounts'
import { resolveWordlistInitialConfig } from '@/lib/autostart-manager'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { generate } from '@/lib/bip39'
import {
  addressFromPrivateKeyBytes,
  deriveBitcoinFromMnemonic,
  hexToBytes,
  isValidWif,
  type BitcoinAddressType,
} from '@/lib/btc'
import { saveCanonicalWalletRecord } from '@/lib/canonical-wallet-save'
import { tronAccountFromPrivateKeyHex } from '@/lib/chains/tron'
import type { WalletAddressDocument } from '@/lib/db/mongo'
import {
  wrapWalletAddressesCollectionWithGuard,
  writeWalletAddressRecord,
} from '@/lib/db/wallet-addresses-write-guard'
import { derive } from '@/lib/derive'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import { compileVanityConfig, matchAddressAgainstRules, verifyAndFormatMatch } from '@/lib/vanity'
import {
  deriveBase58CandidateFromBytes,
  matchBase58Address,
  validateBase58Pattern,
} from '@/lib/vanity-base58'
import { buildUnifiedRows } from '@/components/vault/wallet-balance-types'
import { mergeRemoteDocsIntoState } from '@/lib/wallet-store-helpers'
import { useWalletStore } from '@/store/wallets'
import { saveWordlistWallets } from '@/store/wordlist-save'
import type { RemoteAddressDto } from '@/types/wallet'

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
    updateOne: async (
      _filter: unknown,
      update: { $set?: Partial<WalletAddressDocument>; $setOnInsert?: Partial<WalletAddressDocument> },
    ) => {
      const id = update.$set?.id ?? update.$setOnInsert?.id ?? `id-${records.length + 1}`
      const address = update.$set?.address ?? update.$setOnInsert?.address ?? ''
      records.push({ id, address })
      return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: id }
    },
    bulkWrite: async (
      ops: ReadonlyArray<{ updateOne?: { filter?: { id?: string }; update?: { $set?: { address?: string } } } }>,
    ) => {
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

async function main(): Promise<void> {
  console.log('=== Exhaustive Auto-Save & Single-Entrypoint Guard Test Suite ===')

  const { collection, records } = createMockWalletAddressesCollection()

  // ---------------------------------------------------------------------------
  // 1. Runtime Guard Verification (MongoDB & Local Store)
  // ---------------------------------------------------------------------------
  let directMongoBlocked = false
  try {
    await collection.insertOne(
      buildWalletDoc('bypass-1', 'Bypass', 'ethereum', '0x000000000000000000000000000000000000dead'),
    )
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Runtime Guard Violation')) {
      directMongoBlocked = true
    }
  }
  assert(
    directMongoBlocked && records.length === 0,
    'Direct collection.insertOne outside writeWalletAddressRecord must throw Runtime Guard Violation',
  )

  let autoSaveOffMongoBlocked = false
  try {
    await writeWalletAddressRecord(collection, {
      actionType: 'auto-save-on-match',
      autoSaveEnabled: false,
      execute: (col) =>
        col.insertOne(buildWalletDoc('bypass-2', 'Bypass2', 'ethereum', '0x000000000000000000000000000000000000beef')),
    })
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Runtime Guard Violation')) {
      autoSaveOffMongoBlocked = true
    }
  }
  assert(
    autoSaveOffMongoBlocked && records.length === 0,
    'writeWalletAddressRecord with actionType=auto-save-on-match and autoSaveEnabled=false must throw',
  )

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
  assert(
    directZustandSetBlocked && useWalletStore.getState().wallets.length === 0,
    'Direct useWalletStore.setState adding a wallet outside addWallet must throw Runtime Guard Violation',
  )

  // Assert refusing save when secret is missing for non-watch wallet types
  let missingSecretRefused = false
  try {
    await saveCanonicalWalletRecord({
      label: 'Missing-Secret-Wallet',
      chain: 'ethereum',
      chainFamily: 'evm',
      address: '0x1111111111111111111111111111111111111111',
      type: 'key',
      // secret missing!
    })
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Secret (seed phrase, WIF, or private key) is required')) {
      missingSecretRefused = true
    }
  }
  assert(missingSecretRefused, 'saveCanonicalWalletRecord must refuse save when secret is missing for non-watch type')

  const urlCfg = resolveWordlistInitialConfig('?type=seed&qty=25&autosave=1&save=true')
  assert(urlCfg.autoSave === false, 'resolveWordlistInitialConfig must never turn autoSave ON from URL params')
  console.log(
    'PASS [1/5]: Runtime guards blocked direct MongoDB writes, direct Zustand setState writes, and missing secret non-watch saves.',
  )

  // ---------------------------------------------------------------------------
  // 2. Build Fixtures for All Generation Modes from Step 2
  // ---------------------------------------------------------------------------
  // (a) Seed mode (EVM)
  const phrase1 = generate(12)
  const seedAddress = derive(phrase1, "m/44'/60'/0'/0/0")
  const seedItem: GeneratedWalletResult = {
    index: 1,
    secretType: 'seed',
    chainFamily: 'evm',
    phrase: phrase1,
    address: seedAddress,
    derivationPath: "m/44'/60'/0'/0/0",
  }

  // (b) Raw private key mode (EVM)
  const keyHex: `0x${string}` = '0x1111111111111111111111111111111111111111111111111111111111111111'
  const keyAcc = privateKeyToAccount(keyHex)
  const keyItem: GeneratedWalletResult = {
    index: 2,
    secretType: 'private-key',
    chainFamily: 'evm',
    phrase: keyHex,
    address: keyAcc.address,
    derivationPath: 'key/secp256k1',
  }

  // (c) Bitcoin mode (all 4 formats): p2wpkh, p2tr, p2sh-p2wpkh, p2pkh
  const btcPhrase = generate(12)
  const btcP2wpkh = deriveBitcoinFromMnemonic(btcPhrase, { addressType: 'p2wpkh' })
  const btcP2tr = deriveBitcoinFromMnemonic(btcPhrase, { addressType: 'p2tr' })
  const btcP2sh = deriveBitcoinFromMnemonic(btcPhrase, { addressType: 'p2sh-p2wpkh' })
  const btcP2pkh = deriveBitcoinFromMnemonic(btcPhrase, { addressType: 'p2pkh' })

  const btcSegwitItem: GeneratedWalletResult = {
    index: 3,
    secretType: 'seed',
    chainFamily: 'bitcoin',
    addressType: 'p2wpkh',
    phrase: btcPhrase,
    address: btcP2wpkh.address,
    derivationPath: "m/84'/0'/0'/0/0",
  }
  const btcTaprootItem: GeneratedWalletResult = {
    index: 4,
    secretType: 'seed',
    chainFamily: 'bitcoin',
    addressType: 'p2tr',
    phrase: btcPhrase,
    address: btcP2tr.address,
    derivationPath: "m/86'/0'/0'/0/0",
  }
  const btcP2shItem: GeneratedWalletResult = {
    index: 5,
    secretType: 'seed',
    chainFamily: 'bitcoin',
    addressType: 'p2sh-p2wpkh',
    phrase: btcPhrase,
    address: btcP2sh.address,
    derivationPath: "m/49'/0'/0'/0/0",
  }
  const btcP2pkhItem: GeneratedWalletResult = {
    index: 6,
    secretType: 'seed',
    chainFamily: 'bitcoin',
    addressType: 'p2pkh',
    phrase: btcPhrase,
    address: btcP2pkh.address,
    derivationPath: "m/44'/0'/0'/0/0",
  }

  // (d) Tron mode (Base58 T...)
  const tronAcc = tronAccountFromPrivateKeyHex('3333333333333333333333333333333333333333333333333333333333333333')
  const tronItem: GeneratedWalletResult = {
    index: 7,
    secretType: 'private-key',
    chainFamily: 'tron',
    phrase: tronAcc.privateKeyHex,
    address: tronAcc.address,
    derivationPath: tronAcc.derivationPath,
  }

  // (e) Palindrome substring vanity mode
  const palConfig = compileVanityConfig({
    patterns: [{ id: 'pal-3', mode: 'palindrome-anywhere', prefix: '3', suffix: '', length: 3, palindromeLengthMode: 'min' }],
  })
  let palindromeMatch: { address: string; privateKey: `0x${string}` } | null = null
  for (let i = 1; i <= 500; i += 1) {
    const priv = toHexPrivateKey(i)
    const cand = privateKeyToAccount(priv).address
    if (matchAddressAgainstRules(cand, palConfig.compiledPatterns)) {
      palindromeMatch = { address: verifyAndFormatMatch(priv, cand, palConfig.compiledPatterns), privateKey: priv }
      break
    }
  }
  assert(palindromeMatch !== null, 'Palindrome fixture must be found')

  // (f) Character-count vanity mode
  const charCountConfig = compileVanityConfig({
    patterns: [{ id: 'cc-1', mode: 'char-count', prefix: 'a:2', suffix: '', charCounts: [{ char: 'a', count: 2 }], charCountComparator: 'at-least' }],
  })
  let charCountMatch: { address: string; privateKey: `0x${string}` } | null = null
  for (let i = 501; i <= 1000; i += 1) {
    const priv = toHexPrivateKey(i)
    const cand = privateKeyToAccount(priv).address
    if (matchAddressAgainstRules(cand, charCountConfig.compiledPatterns)) {
      charCountMatch = { address: verifyAndFormatMatch(priv, cand, charCountConfig.compiledPatterns), privateKey: priv }
      break
    }
  }
  assert(charCountMatch !== null, 'Character-count fixture must be found')

  // (g) Fixed-position vanity mode (Prefix + Suffix)
  const fixedConfig = compileVanityConfig({
    patterns: [{ id: 'fix-1', mode: 'prefix', prefix: '0x12', suffix: '' }],
  })
  let fixedMatch: { address: string; privateKey: `0x${string}` } | null = null
  for (let i = 1001; i <= 1500; i += 1) {
    const priv = toHexPrivateKey(i)
    const cand = privateKeyToAccount(priv).address
    if (matchAddressAgainstRules(cand, fixedConfig.compiledPatterns)) {
      fixedMatch = { address: verifyAndFormatMatch(priv, cand, fixedConfig.compiledPatterns), privateKey: priv }
      break
    }
  }
  assert(fixedMatch !== null, 'Fixed-position fixture must be found')

  // (h) Multi-substring AND vanity mode
  const multiAndConfig = compileVanityConfig({
    defaultMode: 'multi-substring-and',
    patterns: [
      { id: 'and-1', mode: 'contains', prefix: 'a', suffix: '' },
      { id: 'and-2', mode: 'contains', prefix: 'b', suffix: '' },
    ],
  })
  let multiAndMatch: { address: string; privateKey: `0x${string}` } | null = null
  for (let i = 1501; i <= 2000; i += 1) {
    const priv = toHexPrivateKey(i)
    const cand = privateKeyToAccount(priv).address
    if (matchAddressAgainstRules(cand, multiAndConfig.compiledPatterns)) {
      multiAndMatch = { address: verifyAndFormatMatch(priv, cand, multiAndConfig.compiledPatterns), privateKey: priv }
      break
    }
  }
  assert(multiAndMatch !== null, 'Multi-substring AND fixture must be found')

  // ---------------------------------------------------------------------------
  // 3. All Generation Modes with Auto-Save OFF -> Assert Zero Saves
  // ---------------------------------------------------------------------------
  useWalletStore.setState({ wallets: [], trackedAddresses: [], encryptedSecrets: {} })
  records.length = 0
  let liveAutoSaveToggle = false
  const getLiveToggle = (): boolean => liveAutoSaveToggle

  const allWordlistFixtures = [
    seedItem,
    keyItem,
    btcSegwitItem,
    btcTaprootItem,
    btcP2shItem,
    btcP2pkhItem,
    tronItem,
  ]

  for (const item of allWordlistFixtures) {
    const res = await saveWordlistWallets({
      items: [item],
      trigger: 'auto',
      getAutoSaveToggle: getLiveToggle,
      chainFamily: item.chainFamily ?? 'evm',
      addressType: item.addressType,
      labelPrefix: 'TestOff',
      batchId: 'batch-off',
      skipRemoteBulk: true,
    })
    assert(res.savedNow === 0, `Wordlist item #${item.index} must not be saved when Auto-Save is OFF`)
  }

  const vanityFixtures = [palindromeMatch!, charCountMatch!, fixedMatch!, multiAndMatch!]
  for (const match of vanityFixtures) {
    let vanityOffBlocked = false
    try {
      await saveCanonicalWalletRecord({
        label: 'Vanity-Off',
        chain: 'ethereum',
        address: match.address,
        derivationPath: 'vanity/secp256k1',
        type: 'key',
        privateKey: match.privateKey,
        actionType: 'auto-save-on-match',
        isAutoSave: true,
        autoSaveEnabled: getLiveToggle(),
        getAutoSaveToggle: getLiveToggle,
        skipRemoteSync: true,
      })
    } catch {
      vanityOffBlocked = true
    }
    assert(vanityOffBlocked, 'Vanity auto-save must be rejected when Auto-Save is OFF')
  }

  assert(
    useWalletStore.getState().wallets.length === 0 && records.length === 0,
    `Expected 0 saved wallets with Auto-Save OFF, found ${useWalletStore.getState().wallets.length}`,
  )
  console.log('PASS [2/5]: Auto-Save OFF across all generation modes verified (0 store wallets, 0 mongo writes).')

  // ---------------------------------------------------------------------------
  // 4. All Generation Modes with Auto-Save ON -> Assert Stored & Verified Secrets
  // ---------------------------------------------------------------------------
  liveAutoSaveToggle = true
  useWalletStore.setState({ wallets: [], trackedAddresses: [], encryptedSecrets: {} })
  records.length = 0

  for (const item of allWordlistFixtures) {
    const res = await saveWordlistWallets({
      items: [item],
      trigger: 'auto',
      getAutoSaveToggle: getLiveToggle,
      chainFamily: item.chainFamily ?? 'evm',
      addressType: item.addressType,
      labelPrefix: 'TestOn',
      batchId: `batch-on-${item.index}`,
      skipRemoteBulk: true,
    })
    assert(res.savedNow === 1, `Wordlist item #${item.index} must be saved when Auto-Save is ON`)
  }

  for (const match of vanityFixtures) {
    await saveCanonicalWalletRecord({
      label: 'Vanity-On',
      chain: 'ethereum',
      address: match.address,
      derivationPath: 'vanity/secp256k1',
      type: 'key',
      privateKey: match.privateKey,
      actionType: 'auto-save-on-match',
      isAutoSave: true,
      autoSaveEnabled: getLiveToggle(),
      getAutoSaveToggle: getLiveToggle,
      skipRemoteSync: true,
    })
  }

  const savedWallets = useWalletStore.getState().wallets
  const expectedTotal = allWordlistFixtures.length + vanityFixtures.length
  assert(
    savedWallets.length === expectedTotal,
    `Expected ${expectedTotal} saved wallets with Auto-Save ON, got ${savedWallets.length}`,
  )

  // Verify that EVERY saved wallet has a working secret that correctly re-derives its stored address
  for (const wallet of savedWallets) {
    assert(wallet.hasSecret === true, `Wallet ${wallet.label} (${wallet.address}) must have hasSecret=true`)
    assert(wallet.type === 'seed' || wallet.type === 'key', `Wallet ${wallet.label} must not be watch type`)
    const revealed = useWalletStore.getState().revealSecret(wallet.id)
    assert(revealed !== null && Boolean(revealed.secret), `Secret for wallet ${wallet.label} must be retrievable`)

    const verification = verifySecretMatchesAddress({
      secret: revealed!.secret,
      type: revealed!.type === 'key' ? (wallet.chainFamily === 'bitcoin' && isValidWif(revealed!.secret) ? 'wif' : 'key') : 'seed',
      expectedAddress: wallet.address,
      chainFamily: wallet.chainFamily,
      addressType: wallet.addressType,
      derivationPath: wallet.derivationPath,
    })

    assert(
      verification.matches,
      `Secret re-derivation failed for ${wallet.label} (${wallet.address}): ${verification.mismatchReason}`,
    )
  }
  console.log(
    `PASS [3/5]: Auto-Save ON across all ${expectedTotal} modes verified: every wallet stored has a working secret that correctly re-derives its stored address.`,
  )

  // ---------------------------------------------------------------------------
  // 5. Nov 2 2026 Regression Scenario: Wordlist Generated Wallet Never Demoted to Watch
  // ---------------------------------------------------------------------------
  // Reproducing the exact Wordlist-with-Bitcoin-or-pattern-mode scenario:
  // Wallet generated as W-Wordlist-be7ekcbj1-1, address 0xBe19..., Nov 2 2026.
  const nov2Priv = '0x171594be7e111111111111111111111111111111111111111111111111111111' as `0x${string}`
  const nov2Acc = privateKeyToAccount(nov2Priv)
  const nov2BatchId = 'be7ekcbj1'
  const nov2Label = `W-Wordlist-${nov2BatchId}-1`
  const nov2Item: GeneratedWalletResult = {
    index: 1,
    secretType: 'private-key',
    chainFamily: 'evm',
    phrase: nov2Priv,
    address: nov2Acc.address,
    derivationPath: 'key/secp256k1',
  }

  const nov2SaveRes = await saveWordlistWallets({
    items: [nov2Item],
    trigger: 'auto',
    getAutoSaveToggle: () => true,
    chainFamily: 'evm',
    labelPrefix: 'W-Wordlist',
    batchId: nov2BatchId,
    skipRemoteBulk: true,
  })
  assert(nov2SaveRes.savedNow === 1, 'Nov 2 regression wallet must save successfully')

  const nov2Wallet = useWalletStore.getState().wallets.find((w) => w.batchId === nov2BatchId)
  assert(nov2Wallet !== undefined, 'Nov 2 wallet must exist in store')
  assert(nov2Wallet!.type === 'key', `Nov 2 wallet type must be 'key', got ${nov2Wallet!.type}`)
  assert(nov2Wallet!.hasSecret === true, 'Nov 2 wallet must have hasSecret === true')

  // Simulate remote sync roundtrip (fetchRemoteAddresses returning document with type='key')
  const remoteDoc: RemoteAddressDto = {
    id: nov2Wallet!.id,
    label: nov2Wallet!.label,
    chain: 'ethereum',
    address: nov2Wallet!.address,
    type: 'key',
    tracked: false,
    createdAt: '2026-11-02T12:00:00.000Z',
    updatedAt: '2026-11-02T12:00:00.000Z',
  }

  const merged = mergeRemoteDocsIntoState({
    remoteDocs: [remoteDoc],
    wallets: useWalletStore.getState().wallets,
    trackedAddresses: useWalletStore.getState().trackedAddresses,
    encryptedSecrets: useWalletStore.getState().encryptedSecrets,
    hasInMemorySecret: (id) => Boolean(useWalletStore.getState().revealSecret(id)),
  })

  // Assert it was NEVER demoted to trackedAddresses or type 'watch'
  const inTracked = merged.nextTracked.find((t) => t.address.toLowerCase() === nov2Acc.address.toLowerCase())
  assert(inTracked === undefined, 'Nov 2 wallet must NOT be in trackedAddresses')

  const inWallets = merged.nextWallets.find((w) => w.address.toLowerCase() === nov2Acc.address.toLowerCase())
  assert(inWallets !== undefined, 'Nov 2 wallet must be in nextWallets')
  assert(inWallets!.type === 'key', `Nov 2 wallet must retain type 'key', got ${inWallets!.type}`)
  assert(inWallets!.hasSecret === true, 'Nov 2 wallet must retain hasSecret=true')

  // Check UnifiedWalletRow rendering
  const unifiedRows = buildUnifiedRows(merged.nextWallets, merged.nextTracked)
  const nov2Row = unifiedRows.find((r) => r.address.toLowerCase() === nov2Acc.address.toLowerCase())
  assert(nov2Row !== undefined, 'Unified row for Nov 2 wallet must exist')
  assert(nov2Row!.walletType === 'key', `Unified row must have walletType 'key', got ${nov2Row!.walletType}`)
  assert(
    nov2Row!.secretState === 'stored',
    `Unified row must have secretState 'stored' (NEVER 'watch-only'), got ${nov2Row!.secretState}`,
  )

  console.log(
    'PASS [4/5]: Nov 2 regression scenario verified: Wordlist wallet W-Wordlist-be7ekcbj1-1 retains type=key, secretState=stored, and is NEVER demoted to Watch-only.',
  )

  console.log('\nALL 5 EXHAUSTIVE AUTO-SAVE & NO-SECRET REJECTION TESTS PASSED SUCCESFULLY.')
}

void main()
