// scripts/test-btc.ts — Public test vectors verification for lib/btc.ts (BIP-84, BIP-86, BIP-44, WIF, and address validation)

import {
  deriveBitcoinFromMnemonic,
  addressFromPrivateKeyBytes,
  encodeWif,
  decodeWif,
  isValidBitcoinAddress,
  detectBitcoinAddressType,
} from '../lib/btc'

const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

interface VectorCheck {
  name: string
  path: string
  type: 'p2wpkh' | 'p2tr' | 'p2pkh'
  expected: string
}

const VECTORS: VectorCheck[] = [
  {
    name: 'BIP-84 Native SegWit (p2wpkh)',
    path: "m/84'/0'/0'/0/0",
    type: 'p2wpkh',
    expected: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
  },
  {
    name: 'BIP-86 Taproot (p2tr)',
    path: "m/86'/0'/0'/0/0",
    type: 'p2tr',
    expected: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
  },
  {
    name: 'BIP-44 Legacy (p2pkh)',
    path: "m/44'/0'/0'/0/0",
    type: 'p2pkh',
    expected: '1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA',
  },
]

const runTests = (): void => {
  let passed = 0
  for (const vector of VECTORS) {
    const derived = deriveBitcoinFromMnemonic(TEST_MNEMONIC, {
      addressType: vector.type,
      pathTemplate: vector.path,
      index: 0,
    })
    const ok = derived.address === vector.expected
    process.stdout.write(
      `[${ok ? 'PASS' : 'FAIL'}] ${vector.name} (${vector.path})\n` +
        `  Expected: ${vector.expected}\n` +
        `  Actual:   ${derived.address}\n` +
        `  WIF:      ${derived.wif.slice(0, 6)}...${derived.wif.slice(-4)}\n`
    )
    if (!ok) {
      throw new Error(`Vector mismatch for ${vector.name}`)
    }
    const decodedPriv = decodeWif(derived.wif)
    const reEncodedWif = encodeWif(decodedPriv)
    const fromRaw = addressFromPrivateKeyBytes(decodedPriv, vector.type)
    if (reEncodedWif !== derived.wif || fromRaw.address !== vector.expected) {
      throw new Error(`WIF / raw private key roundtrip failed for ${vector.name}`)
    }
    if (!isValidBitcoinAddress(derived.address)) {
      throw new Error(`Address validation failed for ${derived.address}`)
    }
    passed += 1
  }

  const nested = deriveBitcoinFromMnemonic(TEST_MNEMONIC, {
    addressType: 'p2sh-p2wpkh',
    pathTemplate: "m/49'/0'/0'/0/0",
    index: 0,
  })
  const nestedOk =
    nested.address === '37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf' &&
    detectBitcoinAddressType(nested.address) === 'p2sh-p2wpkh'
  process.stdout.write(
    `[${nestedOk ? 'PASS' : 'FAIL'}] BIP-49 Nested SegWit (m/49'/0'/0'/0/0)\n` +
      `  Actual:   ${nested.address}\n`
  )
  if (!nestedOk) {
    throw new Error('Nested SegWit check failed')
  }

  const badChecksum = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyy'
  if (isValidBitcoinAddress(badChecksum)) {
    throw new Error('Bad checksum address should be rejected')
  }
  process.stdout.write(
    `[PASS] Checksum rejection verified for invalid address (${badChecksum})\n`
  )
  process.stdout.write(
    `All ${passed + 2} Bitcoin derivation, WIF, and validation checks passed.\n`
  )
}

runTests()
