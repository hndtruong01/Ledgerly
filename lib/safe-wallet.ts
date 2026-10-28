// lib/safe-wallet.ts — Pure functions for safe entropy mixing, double derivation, and offline readiness checks
import { sha256 } from '@noble/hashes/sha256'
import { keccak_256 } from '@noble/hashes/sha3'
import { secp256k1 } from '@noble/curves/secp256k1'
import { entropyToMnemonic, mnemonicToSeedSync } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { HDKey } from '@scure/bip32'
import { mnemonicToAccount } from 'viem/accounts'
import { getAddress } from 'viem'

export interface DoubleDeriveResult {
  address: string
  addressViem: string
  addressNoble: string
  matches: boolean
}

export interface ReadinessCheckResult {
  offline: boolean
  extensionsDetected: boolean
  screenShareHint: boolean
  detectedExtensions: string[]
}

/**
 * Mix user-supplied physical entropy (dice/coin) with 32 bytes of CSPRNG browser entropy.
 * SHA-256(browserEntropy || SHA-256(userInput))
 */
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

/**
 * Generate standard BIP-39 mnemonic from mixed entropy.
 */
export function generateMnemonicFromEntropy(mixedEntropy: Uint8Array): string {
  return entropyToMnemonic(mixedEntropy, wordlist)
}

/**
 * Independently derives the EVM address at m/44'/60'/0'/0/0 using two separate engines:
 * 1) viem/accounts (mnemonicToAccount)
 * 2) @scure/bip32 + @noble/curves + @noble/hashes
 */
export function doubleDeriveAddress(mnemonic: string): DoubleDeriveResult {
  const accViem = mnemonicToAccount(mnemonic, { path: "m/44'/60'/0'/0/0" })
  const addressViem = accViem.address

  const seed = mnemonicToSeedSync(mnemonic, '')
  const hd = HDKey.fromMasterSeed(seed)
  const child = hd.derive("m/44'/60'/0'/0/0")
  if (!child.publicKey) throw new Error('Missing public key in HD derivation')

  const uncompressed = secp256k1.ProjectivePoint.fromHex(child.publicKey).toRawBytes(false)
  const pubHash = keccak_256(uncompressed.slice(1))
  const rawAddrHex = '0x' + Array.from(pubHash.slice(-20)).map(b => b.toString(16).padStart(2, '0')).join('')
  const addressNoble = getAddress(rawAddrHex)

  const matches = addressViem.toLowerCase() === addressNoble.toLowerCase()
  return {
    address: addressViem,
    addressViem,
    addressNoble,
    matches,
  }
}

/**
 * Inspect client environment for readiness:
 * - Offline detection (navigator.onLine + network fetch probe)
 * - Known injected extensions (window.ethereum, phantom, solana, etc.)
 * - Shared screen hints / visibility
 */
export async function performReadinessCheck(): Promise<ReadinessCheckResult> {
  let offline = false

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    offline = true
  } else if (typeof window !== 'undefined') {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 1200)
      await fetch('/api/health?probe=' + Date.now(), {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      })
      clearTimeout(timeoutId)
      offline = false
    } catch {
      offline = true
    }
  }

  const detectedExtensions: string[] = []
  if (typeof window !== 'undefined') {
    if (Reflect.get(window, 'ethereum')) detectedExtensions.push('EVM Wallet (window.ethereum)')
    if (Reflect.get(window, 'solana')) detectedExtensions.push('Solana Wallet (window.solana)')
    if (Reflect.get(window, 'phantom')) detectedExtensions.push('Phantom')
    if (Reflect.get(window, 'coinbaseWalletExtension')) detectedExtensions.push('Coinbase Wallet')
    if (Reflect.get(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__')) detectedExtensions.push('React DevTools')
    if (document.documentElement.getAttribute('data-extension-installed')) {
      detectedExtensions.push('Injected Extension Attribute')
    }
  }

  let screenShareHint = false
  if (typeof document !== 'undefined') {
    if (document.visibilityState === 'hidden') {
      screenShareHint = true
    }
  }

  return {
    offline,
    extensionsDetected: detectedExtensions.length > 0,
    screenShareHint,
    detectedExtensions,
  }
}

/**
 * Challenge words positions: default 3, 7, 11 (1-indexed) or proportional for 24-words.
 */
export function getChallengeWordIndices(wordCount: 12 | 24): [number, number, number] {
  if (wordCount === 24) {
    return [3, 11, 19]
  }
  return [3, 7, 11]
}
