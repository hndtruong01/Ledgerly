// scripts/self-test-bip39.ts — Cryptographic self-test for BIP-39 generation and EVM address derivation

import { generate, normalizeMnemonic, validate } from '../lib/bip39'
import { derive } from '../lib/derive'

async function runSelfTest(): Promise<void> {
  console.log('=== STARTING BIP-39 & EVM DERIVATION SELF-TEST ===\n')

  // Part 1: Canonical test vector (Hardhat/Foundry mnemonic)
  const canonicalPhrase = 'test test test test test test test test test test test junk'
  const expectedAddress = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
  const derivationPath = "m/44'/60'/0'/0/0"

  const normalizedCanonical = normalizeMnemonic(canonicalPhrase)
  const isCanonicalValid = validate(normalizedCanonical)
  if (!isCanonicalValid) {
    throw new Error('FAILED: Canonical phrase did not pass validate()')
  }

  const derivedCanonical = derive(normalizedCanonical, derivationPath)
  if (derivedCanonical.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new Error(
      `FAILED: Canonical derivation mismatch! Expected ${expectedAddress}, got ${derivedCanonical}`
    )
  }

  console.log('✓ Test Vector Check Passed:')
  console.log(`  Phrase: "${canonicalPhrase}"`)
  console.log(`  Path: ${derivationPath}`)
  console.log(`  Derived Address: ${derivedCanonical}`)
  console.log(`  Expected Address: ${expectedAddress}`)
  console.log(`  Match: TRUE\n`)

  // Part 2: 200 generated phrases verification
  const TOTAL_PHRASES = 200
  console.log(`✓ Testing ${TOTAL_PHRASES} generated phrases...`)

  let passedCount = 0
  for (let i = 1; i <= TOTAL_PHRASES; i += 1) {
    // Alternate 12 and 24 word phrases
    const wordCount = i % 2 === 0 ? 24 : 12
    const phrase = generate(wordCount)

    // Verify validate() passes
    const isValid = validate(phrase)
    if (!isValid) {
      throw new Error(`FAILED: Phrase #${i} failed validate()! Phrase: "${phrase}"`)
    }

    // Derive address first time
    const addr1 = derive(phrase, derivationPath)
    // Re-derive address second time
    const addr2 = derive(phrase, derivationPath)

    if (addr1 !== addr2) {
      throw new Error(
        `FAILED: Phrase #${i} produced inconsistent addresses! First: ${addr1}, Second: ${addr2}`
      )
    }

    if (!/^0x[a-fA-F0-9]{40}$/.test(addr1)) {
      throw new Error(`FAILED: Phrase #${i} derived invalid EVM address format: ${addr1}`)
    }

    passedCount += 1
  }

  console.log(`✓ All ${passedCount}/${TOTAL_PHRASES} generated phrases validated and re-derived consistently twice.`)
  console.log('\n=== SELF-TEST COMPLETE: ALL CHECKS PASSED ===')
}

void runSelfTest()
