// scripts/test-safe-wallet-vectors.ts
import { sha256 } from '@noble/hashes/sha256'
import { keccak_256 } from '@noble/hashes/sha3'
import { secp256k1 } from '@noble/curves/secp256k1'
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { HDKey } from '@scure/bip32'
import { mnemonicToAccount } from 'viem/accounts'
import { getAddress } from 'viem'

export function mixEntropy(
  userInput: string,
  wordCount: 12 | 24,
  browserEntropyBytes?: Uint8Array
): Uint8Array {
  const browser = browserEntropyBytes ?? crypto.getRandomValues(new Uint8Array(32))
  const userBytes = new TextEncoder().encode(userInput.trim())
  const userSha = sha256(userBytes)

  const combined = new Uint8Array(64)
  combined.set(browser, 0)
  combined.set(userSha, 32)
  const finalDigest = sha256(combined)

  return wordCount === 12 ? finalDigest.slice(0, 16) : finalDigest
}

export function doubleDeriveAddress(mnemonic: string): {
  addressViem: string
  addressNoble: string
  matches: boolean
} {
  // Method 1: viem mnemonicToAccount
  const accViem = mnemonicToAccount(mnemonic, { path: "m/44'/60'/0'/0/0" })
  const addressViem = accViem.address

  // Method 2: @scure/bip39 + @scure/bip32 + @noble/curves + @noble/hashes
  const seed = mnemonicToSeedSync(mnemonic, '')
  const hd = HDKey.fromMasterSeed(seed)
  const child = hd.derive("m/44'/60'/0'/0/0")
  if (!child.publicKey) throw new Error('Missing public key in HD derivation')

  const uncompressed = secp256k1.ProjectivePoint.fromHex(child.publicKey).toRawBytes(false)
  const pubHash = keccak_256(uncompressed.slice(1))
  const rawAddrHex = '0x' + Array.from(pubHash.slice(-20)).map(b => b.toString(16).padStart(2, '0')).join('')
  const addressNoble = getAddress(rawAddrHex)

  return {
    addressViem,
    addressNoble,
    matches: addressViem.toLowerCase() === addressNoble.toLowerCase(),
  }
}

async function runTests() {
  console.log('=== SAFE WALLET KNOWN-VECTOR & INTEGRITY TESTS ===\n')

  // Test 1: Known BIP-39 Vector 1 (All zeros 128-bit entropy = 12x 'abandon')
  const zeroEntropy16 = new Uint8Array(16)
  const m12 = entropyToMnemonic(zeroEntropy16, wordlist)
  console.log('Test 1 - BIP-39 Vector (16 zero bytes):')
  console.log(`  Mnemonic: "${m12}"`)
  const expM12 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
  if (m12 !== expM12) throw new Error(`Vector mismatch: got ${m12}, expected ${expM12}`)
  console.log('  [PASS] 12-word mnemonic matches official BIP-39 vector')

  const d1 = doubleDeriveAddress(m12)
  console.log(`  Derivation 1 (viem):  ${d1.addressViem}`)
  console.log(`  Derivation 2 (noble): ${d1.addressNoble}`)
  console.log(`  Addresses Match:      ${d1.matches}`)
  if (!d1.matches) throw new Error('Derivation mismatch on Vector 1')
  console.log('  [PASS] Double-derivation identical')

  // Test 2: Known BIP-39 Vector (32 zero bytes = 24 words)
  console.log('\nTest 2 - BIP-39 Vector (32 zero bytes):')
  const zeroEntropy32 = new Uint8Array(32)
  const m24 = entropyToMnemonic(zeroEntropy32, wordlist)
  const expM24 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art'
  console.log(`  Mnemonic: "${m24}"`)
  if (m24 !== expM24) throw new Error(`Vector mismatch: got ${m24}, expected ${expM24}`)
  console.log('  [PASS] 24-word mnemonic matches official BIP-39 vector')

  const d2 = doubleDeriveAddress(m24)
  console.log(`  Derivation 1 (viem):  ${d2.addressViem}`)
  console.log(`  Derivation 2 (noble): ${d2.addressNoble}`)
  console.log(`  Addresses Match:      ${d2.matches}`)
  if (!d2.matches) throw new Error('Derivation mismatch on Vector 2')
  console.log('  [PASS] Double-derivation identical')

  // Test 3: Deterministic Entropy Mixing with Known Inputs
  console.log('\nTest 3 - Deterministic Entropy Mixing:')
  const mockBrowserEntropy = new Uint8Array(32)
  for (let i = 0; i < 32; i++) mockBrowserEntropy[i] = i
  const mockDiceInput = '641253641253 HTHHTT'

  const mixed12 = mixEntropy(mockDiceInput, 12, mockBrowserEntropy)
  const mixed24 = mixEntropy(mockDiceInput, 24, mockBrowserEntropy)

  console.log(`  User Dice/Coin Input:   "${mockDiceInput}"`)
  console.log(`  Mixed 12-word entropy:   0x${Array.from(mixed12).map(b => b.toString(16).padStart(2, '0')).join('')} (${mixed12.length} bytes)`)
  console.log(`  Mixed 24-word entropy:   0x${Array.from(mixed24).map(b => b.toString(16).padStart(2, '0')).join('')} (${mixed24.length} bytes)`)

  const mMixed12 = entropyToMnemonic(mixed12, wordlist)
  const mMixed24 = entropyToMnemonic(mixed24, wordlist)
  console.log(`  Generated 12-Word Phrase: ${mMixed12}`)
  console.log(`  Generated 24-Word Phrase: ${mMixed24}`)

  const dMixed12 = doubleDeriveAddress(mMixed12)
  const dMixed24 = doubleDeriveAddress(mMixed24)
  console.log(`  Mixed 12 Derived Address: ${dMixed12.addressViem} (Match: ${dMixed12.matches})`)
  console.log(`  Mixed 24 Derived Address: ${dMixed24.addressViem} (Match: ${dMixed24.matches})`)

  if (!dMixed12.matches || !dMixed24.matches) {
    throw new Error('Double derivation failed on mixed entropy')
  }
  console.log('  [PASS] Mixed entropy generated valid BIP-39 phrases and identical addresses across engines.')

  console.log('\n=== ALL TESTS PASSED SUCCESSFULLY ===')
}

runTests().catch((err) => {
  console.error('Test failed:', err)
  process.exit(1)
})
