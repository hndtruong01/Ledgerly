// scripts/test-vanity-seed.ts — Known-answer tests for BIP-39/BIP-44 vanity seed generation and viem re-derivation
import { mnemonicToSeedSync } from '@scure/bip39'
import {
  createSeedDeriverState,
  deriveSeedAccounts,
  HARDHAT_TEST_MNEMONIC,
  scanMnemonicForPatterns,
  verifySeedMatchWithViem,
} from '@/lib/vanity-seed-core'
import type { ActiveWorkerPattern } from '@/lib/vanity'

const KNOWN_HARDHAT_ADDRESSES: readonly string[] = [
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

const runTests = (): void => {
  const seed64 = mnemonicToSeedSync(HARDHAT_TEST_MNEMONIC, '')
  const state = createSeedDeriverState()

  console.log('Test 1: Derive Hardhat test accounts 0..9 and verify against known answers')
  const accounts = deriveSeedAccounts(seed64, 9, state)
  if (accounts.length !== 10) {
    throw new Error(`Expected 10 accounts, got ${accounts.length}`)
  }

  for (let idx = 0; idx < accounts.length; idx += 1) {
    const acct = accounts[idx]
    const expected = KNOWN_HARDHAT_ADDRESSES[idx]
    if (acct.address.toLowerCase() !== expected.toLowerCase()) {
      throw new Error(`Account ${idx} address mismatch: expected ${expected}, got ${acct.address}`)
    }
    const verified = verifySeedMatchWithViem(HARDHAT_TEST_MNEMONIC, acct.path, acct.address)
    if (verified !== expected) {
      throw new Error(`Account ${idx} viem re-derivation mismatch: expected ${expected}, got ${verified}`)
    }
    console.log(`  [PASS] index ${idx}: ${acct.path} -> ${acct.address}`)
  }

  console.log('Test 2: Refuse address mismatch in verifySeedMatchWithViem')
  let caughtMismatch = false
  try {
    verifySeedMatchWithViem(
      HARDHAT_TEST_MNEMONIC,
      accounts[0].path,
      '0x0000000000000000000000000000000000000000'
    )
  } catch {
    caughtMismatch = true
  }
  if (!caughtMismatch) {
    throw new Error('Expected verifySeedMatchWithViem to throw on address mismatch, but it did not')
  }
  console.log('  [PASS] Address mismatch was refused and threw error as expected')

  console.log('Test 3: Scan mnemonic for pattern matching at index 0')
  const patternIndex0: ActiveWorkerPattern = {
    id: 'p0',
    mode: 'prefix',
    label: '0xf39',
    cleanPrefix: 'f39',
    cleanSuffix: '',
    length: 3,
    freeChars: false,
    caseSensitive: false,
  }
  const hit0 = scanMnemonicForPatterns(HARDHAT_TEST_MNEMONIC, seed64, 0, [patternIndex0], state)
  if (!hit0 || hit0.accountIndex !== 0 || hit0.address !== KNOWN_HARDHAT_ADDRESSES[0]) {
    throw new Error(`Pattern scan failed for index 0 hit: ${JSON.stringify(hit0)}`)
  }
  console.log(`  [PASS] Found pattern 0xf39 at index ${hit0.accountIndex}: ${hit0.address}`)

  console.log('Test 4: Scan mnemonic for pattern matching across indexes 0..9')
  const patternIndex5: ActiveWorkerPattern = {
    id: 'p5',
    mode: 'prefix',
    label: '0x9965',
    cleanPrefix: '9965',
    cleanSuffix: '',
    length: 4,
    freeChars: false,
    caseSensitive: false,
  }
  const hit5 = scanMnemonicForPatterns(HARDHAT_TEST_MNEMONIC, seed64, 9, [patternIndex5], state)
  if (!hit5 || hit5.accountIndex !== 5 || hit5.address !== KNOWN_HARDHAT_ADDRESSES[5]) {
    throw new Error(`Pattern scan failed for index 5 hit: ${JSON.stringify(hit5)}`)
  }
  console.log(`  [PASS] Found pattern 0x9965 at index ${hit5.accountIndex}: ${hit5.address}`)

  console.log('\nAll vanity seed known-answer tests passed successfully!')
}

runTests()
