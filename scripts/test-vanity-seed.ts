// scripts/test-vanity-seed.ts — Known-answer tests and throughput benchmark for Main/Fast/Wide BIP-39/BIP-44 seed derivation and stage diagnostics
import { mnemonicToSeedSync } from '@scure/bip39'
import {
  createSeedDeriverState,
  deriveSeedAccounts,
  deriveSeedBatchPipelined,
  deriveSeedFromMnemonic,
  getMaxIndexForScanMode,
  HARDHAT_TEST_MNEMONIC,
  scanMnemonicForPatterns,
  verifySeedMatchWithViem,
  type VanitySeedScanMode,
} from '@/lib/vanity-seed-core'
import { runSeedStageBenchmarkAsync } from '@/lib/vanity-seed-stage-bench'
import type { ActiveWorkerPattern } from '@/lib/vanity'

const KNOWN_HARDHAT_ADDRESSES_0_TO_9: readonly string[] = [
  '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
  '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
  '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
  '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
  '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
  '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
  '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
  '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
]

const KNOWN_HARDHAT_INDEX_19 = '0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199'

const runTests = async (): Promise<void> => {
  const seedSync = mnemonicToSeedSync(HARDHAT_TEST_MNEMONIC, '')
  const seedWebCrypto = await deriveSeedFromMnemonic(HARDHAT_TEST_MNEMONIC)
  const state = createSeedDeriverState()

  console.log('Test 1: WebCrypto PBKDF2 matches @scure/bip39 mnemonicToSeedSync byte-for-byte')
  if (seedWebCrypto.length !== 64 || Buffer.from(seedWebCrypto).toString('hex') !== Buffer.from(seedSync).toString('hex')) {
    throw new Error('WebCrypto PBKDF2 output did not match mnemonicToSeedSync')
  }
  console.log('  [PASS] 64-byte seed matches byte-for-byte')

  console.log('Test 2: Derive Hardhat accounts in Main (0), Fast (0..19), and Wide (0..99) modes and verify all 100 with viem')
  const mainAccounts = deriveSeedAccounts(seedWebCrypto, getMaxIndexForScanMode('main'), state)
  const fastAccounts = deriveSeedAccounts(seedWebCrypto, getMaxIndexForScanMode('fast'), state)
  const wideAccounts = deriveSeedAccounts(seedWebCrypto, getMaxIndexForScanMode('wide'), state)

  if (mainAccounts.length !== 1 || fastAccounts.length !== 20 || wideAccounts.length !== 100) {
    throw new Error(`Unexpected account counts: main=${mainAccounts.length}, fast=${fastAccounts.length}, wide=${wideAccounts.length}`)
  }

  for (let idx = 0; idx < 10; idx += 1) {
    const acct = wideAccounts[idx]
    const expected = KNOWN_HARDHAT_ADDRESSES_0_TO_9[idx]
    if (acct.address.toLowerCase() !== expected.toLowerCase()) {
      throw new Error(`Account ${idx} mismatch: expected ${expected}, got ${acct.address}`)
    }
  }
  if (fastAccounts[19].address.toLowerCase() !== KNOWN_HARDHAT_INDEX_19.toLowerCase()) {
    throw new Error(`Account 19 mismatch: expected ${KNOWN_HARDHAT_INDEX_19}, got ${fastAccounts[19].address}`)
  }

  for (let idx = 0; idx < wideAccounts.length; idx += 1) {
    const acct = wideAccounts[idx]
    const verified = verifySeedMatchWithViem(HARDHAT_TEST_MNEMONIC, acct.path, acct.address)
    if (verified.toLowerCase() !== acct.address.toLowerCase()) {
      throw new Error(`Viem verification mismatch at index ${idx}`)
    }
  }
  console.log('  [PASS] All 100 Hardhat accounts (0..99) derived by parent-once + HMAC/point-addition match viem mnemonicToAccount')

  console.log('Test 3: Refuse address mismatch in verifySeedMatchWithViem')
  let caughtMismatch = false
  try {
    verifySeedMatchWithViem(
      HARDHAT_TEST_MNEMONIC,
      wideAccounts[0].path,
      '0x0000000000000000000000000000000000000000'
    )
  } catch {
    caughtMismatch = true
  }
  if (!caughtMismatch) {
    throw new Error('Expected verifySeedMatchWithViem to throw on address mismatch')
  }
  console.log('  [PASS] Address mismatch refused as expected')

  console.log('Test 4: Scan mnemonic for pattern matching in Main (0), Fast (0..19), and Wide (0..99)')
  const pat19: ActiveWorkerPattern = {
    id: 'p19',
    mode: 'prefix',
    label: '0x8626f6',
    cleanPrefix: '8626f6',
    cleanSuffix: '',
    length: 6,
    freeChars: false,
    caseSensitive: false,
  }
  const hitFast = scanMnemonicForPatterns(HARDHAT_TEST_MNEMONIC, seedWebCrypto, getMaxIndexForScanMode('fast'), [pat19], state)
  if (!hitFast || hitFast.accountIndex !== 19 || hitFast.address !== KNOWN_HARDHAT_INDEX_19) {
    throw new Error(`Pattern scan failed for index 19 hit: ${JSON.stringify(hitFast)}`)
  }
  const tail99 = wideAccounts[99].address.slice(-6).toLowerCase()
  const pat99: ActiveWorkerPattern = {
    id: 'p99',
    mode: 'suffix',
    label: `...${tail99}`,
    cleanPrefix: '',
    cleanSuffix: tail99,
    length: 6,
    freeChars: false,
    caseSensitive: false,
  }
  const hitWide = scanMnemonicForPatterns(HARDHAT_TEST_MNEMONIC, seedWebCrypto, getMaxIndexForScanMode('wide'), [pat99], state)
  if (!hitWide || hitWide.accountIndex !== 99) {
    throw new Error(`Pattern scan failed for index 99 hit: ${JSON.stringify(hitWide)}`)
  }
  console.log(`  [PASS] Fast hit index ${hitFast.accountIndex} (${hitFast.address}), Wide hit index ${hitWide.accountIndex} (${hitWide.address})`)

  console.log('Test 5: Seed stage benchmark reports all 6 stages, seeds/s, and addresses/s without exposing mnemonics')
  const stageReport = await runSeedStageBenchmarkAsync(500, 'fast', [pat19])
  if (stageReport.stages.length !== 6 || stageReport.seedsPerSecond <= 0 || stageReport.addressesPerSecond <= 0) {
    throw new Error(`Unexpected stage report: ${JSON.stringify(stageReport)}`)
  }
  console.log(`  [PASS] Stage report: ${stageReport.seedsPerSecond} seeds/s | ${stageReport.addressesPerSecond} addr/s across ${stageReport.stages.length} stages`)

  console.log('\nBenchmarking pipelined WebCrypto PBKDF2 + parent-once/point-addition (1s per mode):')
  const modes: readonly VanitySeedScanMode[] = ['main', 'fast', 'wide']
  for (const mode of modes) {
    const maxIdx = getMaxIndexForScanMode(mode)
    let seeds = 0
    let addresses = 0
    const start = performance.now()
    while (performance.now() - start < 1000) {
      const batch = await deriveSeedBatchPipelined(16, state)
      for (let i = 0; i < batch.length; i += 1) {
        const accts = deriveSeedAccounts(batch[i].seed64, maxIdx, state)
        seeds += 1
        addresses += accts.length
      }
    }
    const elapsedSec = (performance.now() - start) / 1000
    console.log(
      `  mode=${mode} (0..${maxIdx}): ${Math.round(seeds / elapsedSec)} seeds/s | ${Math.round(addresses / elapsedSec)} addresses/s`
    )
  }

  console.log('\nAll vanity seed known-answer tests passed successfully!')
}

void runTests()
