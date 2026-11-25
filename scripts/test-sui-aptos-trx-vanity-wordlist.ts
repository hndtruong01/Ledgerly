// scripts/test-sui-aptos-trx-vanity-wordlist.ts — Unit tests for Sui, Aptos, and Tron Vanity (Raw Key + 12w Seed), Quick Use, and Wordlist batch derivation/persistence
import assert from 'node:assert/strict'
import { mnemonicToSeedSync } from '@scure/bip39'
import { deriveEd25519Account } from '@/lib/chains/ed25519-family'
import {
  APTOS_DEFAULT_PATH,
  aptosAccountFromPrivateKeyBytes,
  decodeSuiPrivateKey,
  deriveSlip0010Ed25519Key,
  encodeSuiPrivateKeyBech32,
  SUI_DEFAULT_PATH,
  suiAccountFromPrivateKeyBytes,
} from '@/lib/chains/sui-aptos'
import { deriveTronFromMnemonic } from '@/lib/chains/tron'
import { deriveBatchWalletsWebCrypto32, deriveChainWalletFromSeed64 } from '@/lib/fast-bip39-seed'
import { parseUrlStateForPage } from '@/lib/url-state'
import {
  BASE58_CHAIN_SPECS,
  deriveBase58CandidateFromBytes,
  matchBase58Address,
  validateBase58Pattern,
  verifyBase58MatchByRederivation,
} from '@/lib/vanity-base58'
import {
  deriveNonEvmSeedBatch,
  NON_EVM_SEED_PATHS,
  verifyNonEvmSeedMatchByRederivation,
} from '@/lib/vanity-non-evm-seed'
import {
  buildNonEvmVanityQuickUseUrl,
  deriveNonEvmQuickUseCandidates,
  detectNonEvmVanityAddress,
  parseNonEvmVanityQueryParams,
} from '@/lib/vanity-quick-use-non-evm'
import { resolveDefaultDerivationPath, saveWordlistWallets } from '@/store/wordlist-save'

const TEST_MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

const run = async (): Promise<void> => {
  // 1. Sui SIP-15 Bech32 encode/decode + legacy hex decode + parity with deriveEd25519Account
  const privBytes = new Uint8Array(32)
  for (let i = 0; i < 32; i += 1) privBytes[i] = (i * 7 + 3) & 0xff
  const bech32Key = encodeSuiPrivateKeyBech32(privBytes)
  assert.ok(bech32Key.startsWith('suiprivkey1'), `Expected suiprivkey1 prefix, got ${bech32Key}`)
  assert.deepEqual(decodeSuiPrivateKey(bech32Key), privBytes, 'Sui SIP-15 Bech32 round-trip must recover exact 32-byte key')

  const legacyHex = `0x${Array.from(privBytes).map((b) => b.toString(16).padStart(2, '0')).join('')}`
  assert.deepEqual(decodeSuiPrivateKey(legacyHex), privBytes, 'Sui decoder must accept legacy 0x64-hex')
  assert.throws(() => decodeSuiPrivateKey('bc1qinvalid'), 'Invalid HRP must throw')

  const suiFromFamily = deriveEd25519Account('sui', TEST_MNEMONIC)
  const seed64 = mnemonicToSeedSync(TEST_MNEMONIC)
  const suiDirect = suiAccountFromPrivateKeyBytes(deriveSlip0010Ed25519Key(seed64, SUI_DEFAULT_PATH), SUI_DEFAULT_PATH)
  assert.equal(suiDirect.address, suiFromFamily.address, 'Sui seed address must match deriveEd25519Account')
  assert.equal(suiDirect.privateKeyExport, suiFromFamily.privateKeyExport, 'Sui privateKey must be SIP-15 Bech32')
  assert.ok(/^0x[0-9a-f]{64}$/.test(suiDirect.address), 'Sui address must be 0x + 64 lowercase hex')

  // 2. Aptos raw-key & seed parity with deriveEd25519Account
  const aptFromFamily = deriveEd25519Account('aptos', TEST_MNEMONIC)
  const aptDirect = aptosAccountFromPrivateKeyBytes(deriveSlip0010Ed25519Key(seed64, APTOS_DEFAULT_PATH), APTOS_DEFAULT_PATH)
  assert.equal(aptDirect.address, aptFromFamily.address, 'Aptos seed address must match deriveEd25519Account')
  assert.equal(aptDirect.privateKeyExport, aptFromFamily.privateKeyExport, 'Aptos formatted key must match')
  assert.ok(aptDirect.privateKeyExport.startsWith('ed25519-priv-0x'), 'Aptos key must have ed25519-priv-0x prefix')

  // 3. Raw-key Vanity candidate derivation + re-derivation verification for Sui, Aptos, and Tron
  const suiCand = deriveBase58CandidateFromBytes(privBytes, 'sui')
  assert.equal(suiCand.address, suiAccountFromPrivateKeyBytes(privBytes).address)
  assert.equal(suiCand.secretFormatted, bech32Key)
  const suiPrefix3 = suiCand.address.slice(2, 5)
  const suiVerified = verifyBase58MatchByRederivation({
    secretHex: suiCand.secretHex,
    reportedAddress: suiCand.address,
    chain: 'sui',
    mode: 'prefix',
    effectivePattern: suiPrefix3,
    caseSensitive: false,
  })
  assert.equal(suiVerified.secretFormatted, bech32Key)

  const aptCand = deriveBase58CandidateFromBytes(privBytes, 'aptos')
  assert.equal(aptCand.address, aptosAccountFromPrivateKeyBytes(privBytes).address)
  assert.ok(aptCand.secretFormatted.startsWith('ed25519-priv-0x'))

  const trxCand = deriveBase58CandidateFromBytes(privBytes, 'tron')
  assert.ok(trxCand.address.startsWith('T') && trxCand.address.length === 34)

  // 4. 12-word Seed Vanity derivation & main-thread re-derivation verification across Sui, Aptos, Tron, BTC, Solana
  const trxFromMnemonic = deriveTronFromMnemonic(TEST_MNEMONIC)
  const [trxBatch] = await deriveNonEvmSeedBatch([TEST_MNEMONIC], 'tron')
  assert.equal(trxBatch.address, trxFromMnemonic.address, 'Tron 12w Vanity seed must match deriveTronFromMnemonic')

  for (const chain of ['sui', 'aptos', 'tron', 'solana', 'bitcoin-p2wpkh', 'bitcoin-p2tr'] as const) {
    const [res] = await deriveNonEvmSeedBatch([TEST_MNEMONIC], chain)
    assert.equal(res.derivationPath, NON_EVM_SEED_PATHS[chain])
    const startOffset = BASE58_CHAIN_SPECS[chain].fixedLeadingChar?.length ?? 0
    const pat = res.address.slice(startOffset, startOffset + 2)
    const verified = verifyNonEvmSeedMatchByRederivation({
      mnemonic: TEST_MNEMONIC,
      reportedAddress: res.address,
      chain,
      mode: 'prefix',
      effectivePattern: pat,
      caseSensitive: false,
    })
    assert.equal(verified.address, res.address, `Seed verification must succeed for ${chain}`)
    assert.throws(() =>
      verifyNonEvmSeedMatchByRederivation({
        mnemonic: TEST_MNEMONIC,
        reportedAddress: '0xdeadbeef',
        chain,
        mode: 'prefix',
        effectivePattern: pat,
        caseSensitive: false,
      })
    )
  }

  // 5. Hex pattern validation & matching for Sui/Aptos
  assert.equal(BASE58_CHAIN_SPECS.sui.encoding, 'hex')
  assert.equal(BASE58_CHAIN_SPECS.aptos.encoding, 'hex')
  const validHex = validateBase58Pattern({
    rawPattern: '0xCAFE',
    chain: 'sui',
    mode: 'prefix',
    caseSensitive: false,
    effectiveSpeed: 4000,
  })
  assert.equal(validHex.valid, true)
  assert.equal(validHex.effectiveVariablePattern, 'cafe')
  assert.equal(validHex.oddsOneIn, Math.pow(16, 4))

  const invalidHex = validateBase58Pattern({
    rawPattern: 'g1z',
    chain: 'aptos',
    mode: 'prefix',
    caseSensitive: false,
    effectiveSpeed: 4000,
  })
  assert.equal(invalidHex.valid, false)
  assert.deepEqual(invalidHex.invalidChars, ['g', 'z'])

  const hexBody = suiDirect.address.slice(2)
  assert.ok(matchBase58Address({ address: suiDirect.address, chain: 'sui', mode: 'prefix', effectivePattern: hexBody.slice(0, 4), caseSensitive: false }))
  assert.ok(matchBase58Address({ address: suiDirect.address, chain: 'sui', mode: 'suffix', effectivePattern: hexBody.slice(-4), caseSensitive: false }))
  assert.ok(matchBase58Address({ address: suiDirect.address, chain: 'sui', mode: 'contains', effectivePattern: hexBody.slice(10, 15), caseSensitive: false }))

  // 6. Quick Use 64-hex detection, disambiguation, and URL round-trip (including b58Secret=seed)
  const detectedAmbiguous = detectNonEvmVanityAddress(suiDirect.address)
  assert.ok(detectedAmbiguous)
  assert.equal(detectedAmbiguous.vanityChain, 'sui')
  assert.equal(detectedAmbiguous.ambiguousHex64, true)

  const detectedAptosHint = detectNonEvmVanityAddress(aptDirect.address, 'aptos')
  assert.ok(detectedAptosHint)
  assert.equal(detectedAptosHint.vanityChain, 'aptos')
  assert.equal(detectedAptosHint.ambiguousHex64, false)

  const candidates = deriveNonEvmQuickUseCandidates(detectedAptosHint)
  assert.ok(candidates.length >= 6, 'Expected at least 6 Quick Use candidates for Aptos')
  const quickUrl = buildNonEvmVanityQuickUseUrl({
    chain: 'aptos',
    mode: candidates[0].mode,
    pattern: candidates[0].pattern,
    caseSensitive: false,
    secretMode: 'seed-12',
  })
  assert.ok(quickUrl.includes('b58Chain=aptos') && quickUrl.includes('b58Secret=seed'))
  const parsedQuick = parseNonEvmVanityQueryParams(quickUrl.split('?')[1] ?? '')
  assert.equal(parsedQuick?.chain, 'aptos')
  assert.equal(parsedQuick?.secretMode, 'seed-12')

  const parsedPage = parseUrlStateForPage('vanity', `?${quickUrl.split('?')[1] ?? ''}`, { allowLinkAutostart: true })
  assert.deepEqual(parsedPage.ignoredParts, [], 'Non-EVM Vanity URL params including b58Secret must not be flagged as ignored or blocked')

  // 7. Wordlist fast-bip39-seed derivation & wordlist-save paths for Sui & Aptos
  const wlSui = deriveChainWalletFromSeed64(seed64, 'ed25519', 'p2wpkh', 0, 'sui')
  assert.equal(wlSui.address, suiDirect.address)
  assert.equal(wlSui.derivationPath, SUI_DEFAULT_PATH)

  const wlApt = deriveChainWalletFromSeed64(seed64, 'ed25519', 'p2wpkh', 0, 'aptos')
  assert.equal(wlApt.address, aptDirect.address)
  assert.equal(wlApt.derivationPath, APTOS_DEFAULT_PATH)

  const [batchSui] = await deriveBatchWalletsWebCrypto32([TEST_MNEMONIC], 'ed25519', 'p2wpkh', 'sui')
  assert.equal(batchSui.address, suiDirect.address)

  assert.equal(resolveDefaultDerivationPath('ed25519', false, 'p2wpkh', 'sui'), SUI_DEFAULT_PATH)
  assert.equal(resolveDefaultDerivationPath('ed25519', true, 'p2wpkh', 'sui'), 'key/sui-ed25519')
  assert.equal(resolveDefaultDerivationPath('ed25519', false, 'p2wpkh', 'aptos'), APTOS_DEFAULT_PATH)
  assert.equal(resolveDefaultDerivationPath('ed25519', true, 'p2wpkh', 'aptos'), 'key/aptos-ed25519')

  const saveRes = await saveWordlistWallets({
    items: [
      { index: 1, address: suiDirect.address, phrase: suiDirect.privateKeyExport, secretType: 'private-key', chainFamily: 'ed25519', chainSlug: 'sui', derivationPath: 'key/sui-ed25519' },
      { index: 2, address: aptDirect.address, phrase: TEST_MNEMONIC, secretType: 'seed', chainFamily: 'ed25519', chainSlug: 'aptos', derivationPath: APTOS_DEFAULT_PATH },
    ],
    trigger: 'manual',
    getAutoSaveToggle: () => true,
    chainFamily: 'ed25519',
    chainSlug: 'sui',
    labelPrefix: 'WL-SuiApt',
    batchId: 'batch-test-sui-apt',
    skipRemoteBulk: true,
  })
  assert.equal(saveRes.savedNow, 2)
  assert.equal(saveRes.failedIndices.length, 0)

  process.stdout.write('PASS: test-sui-aptos-trx-vanity-wordlist (7 suites)\n')
}

void run()
