// scripts/test-chains.ts — Deterministic test vector verification for Solana (SLIP-0010 ed25519) and Tron (BIP-44 secp256k1 + Base58Check)

import {
  deriveSolanaFromMnemonic,
  fetchSolanaNativeBalance,
  isValidSolanaAddress,
  solanaAccountFromSecret,
} from '../lib/chains/solana'
import {
  deriveTronFromMnemonic,
  fetchTronNativeBalance,
  isValidTronAddress,
  tronAccountFromPrivateKeyHex,
} from '../lib/chains/tron'

const TEST_MNEMONIC_12 =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

interface VectorResult {
  chain: string
  testName: string
  pathOrInput: string
  expectedAddress: string
  actualAddress: string
  expectedKeyPrefix: string
  actualKeyPrefix: string
  passed: boolean
}

async function main(): Promise<void> {
  const results: VectorResult[] = []

  // Vector 1: Solana SLIP-0010 m/44'/501'/0'/0' from standard "abandon...about" mnemonic
  // Standard SLIP-0010 derivation at m/44'/501'/0'/0' for "abandon...about" (no passphrase):
  const sol0 = deriveSolanaFromMnemonic(TEST_MNEMONIC_12, { path: "m/44'/501'/0'/0'" })
  const expectedSol0Address = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk'
  const expectedSol0SeedPrefix = '372f977997322c4f'
  results.push({
    chain: 'Solana',
    testName: "SLIP-0010 Mnemonic (m/44'/501'/0'/0')",
    pathOrInput: "m/44'/501'/0'/0'",
    expectedAddress: expectedSol0Address,
    actualAddress: sol0.address,
    expectedKeyPrefix: expectedSol0SeedPrefix,
    actualKeyPrefix: sol0.seedHex.slice(0, 16),
    passed:
      sol0.address === expectedSol0Address &&
      sol0.seedHex.startsWith(expectedSol0SeedPrefix) &&
      isValidSolanaAddress(sol0.address),
  })

  // Vector 2: Solana round-trip from 64-byte Base58 secret key
  const solRoundTrip = solanaAccountFromSecret(sol0.secretKeyBase58)
  results.push({
    chain: 'Solana',
    testName: '64-byte Base58 Secret Key Round-Trip',
    pathOrInput: `${sol0.secretKeyBase58.slice(0, 12)}...`,
    expectedAddress: expectedSol0Address,
    actualAddress: solRoundTrip.address,
    expectedKeyPrefix: sol0.secretKeyBase58.slice(0, 16),
    actualKeyPrefix: solRoundTrip.secretKeyBase58.slice(0, 16),
    passed:
      solRoundTrip.address === expectedSol0Address &&
      solRoundTrip.secretKeyBase58 === sol0.secretKeyBase58,
  })

  // Vector 3: Tron BIP-44 m/44'/195'/0'/0/0 from standard "abandon...about" mnemonic
  const trx0 = deriveTronFromMnemonic(TEST_MNEMONIC_12, { path: "m/44'/195'/0'/0/0" })
  const expectedTrx0Address = 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH'
  const expectedTrx0PrivPrefix = 'b5a4cea271ff424d'
  results.push({
    chain: 'Tron',
    testName: "BIP-44 Mnemonic (m/44'/195'/0'/0/0)",
    pathOrInput: "m/44'/195'/0'/0/0",
    expectedAddress: expectedTrx0Address,
    actualAddress: trx0.address,
    expectedKeyPrefix: expectedTrx0PrivPrefix,
    actualKeyPrefix: trx0.privateKeyHex.slice(0, 16),
    passed:
      trx0.address === expectedTrx0Address &&
      trx0.privateKeyHex.startsWith(expectedTrx0PrivPrefix) &&
      isValidTronAddress(trx0.address),
  })

  // Vector 4: Tron Private Key Hex 0000...0001 known vector
  const trxKey1 = tronAccountFromPrivateKeyHex(
    '0000000000000000000000000000000000000000000000000000000000000001'
  )
  const expectedTrxKey1Addr = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb'
  results.push({
    chain: 'Tron',
    testName: 'Secp256k1 Private Key (scalar=1)',
    pathOrInput: '0x0000...0001',
    expectedAddress: expectedTrxKey1Addr,
    actualAddress: trxKey1.address,
    expectedKeyPrefix: '4100000000000000',
    actualKeyPrefix: trxKey1.hexAddress.slice(0, 16),
    passed:
      trxKey1.address === expectedTrxKey1Addr &&
      isValidTronAddress(trxKey1.address),
  })

  console.log('=== SOLANA & TRON DERIVATION TEST VECTORS ===')
  console.log('| Chain | Test Vector | Path / Input | Expected Address | Actual Address | Key Prefix (Exp / Act) | Status |')
  console.log('|---|---|---|---|---|---|---|')
  for (const r of results) {
    console.log(
      `| ${r.chain} | ${r.testName} | ${r.pathOrInput} | ${r.expectedAddress} | ${r.actualAddress} | ${r.expectedKeyPrefix} / ${r.actualKeyPrefix} | ${r.passed ? 'PASS' : 'MISMATCH'} |`
    )
  }

  console.log('\n=== LIVE PUBLIC RPC BALANCE CHECKS (SOLANA & TRON) ===')
  const solBal = await fetchSolanaNativeBalance({ address: sol0.address })
  console.log(
    `Solana getBalance(${sol0.address}): ${solBal.formatted} ${solBal.symbol} via ${solBal.endpointUsed} (slot ${solBal.blockNumber}, ${solBal.latencyMs}ms)`
  )
  const trxBal = await fetchTronNativeBalance({ address: trx0.address })
  console.log(
    `Tron getBalance(${trx0.address}): ${trxBal.formatted} ${trxBal.symbol} via ${trxBal.endpointUsed} (block ${trxBal.blockNumber}, ${trxBal.latencyMs}ms)`
  )
}

void main()
