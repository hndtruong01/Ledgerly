// lib/guards/key-guards.ts — Raw private key guards validating curve order, 2^128 floor, repeated bytes, and public blocklist
import { isPublicBlockedKey } from '@/lib/guards/blocklist'
import { checkRawEntropyTier1 } from '@/lib/guards/entropy-tier1'
import type { EntropyGuardResult } from '@/lib/guards/types'

// secp256k1 curve order n
export const SECP256K1_ORDER = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141')
// Floor: 2^128
export const TWO_POW_128 = BigInt('0x100000000000000000000000000000000')

export const validateRawPrivateKeyBytes = (rawKeyBytes: Uint8Array): EntropyGuardResult => {
  if (rawKeyBytes.length !== 32) {
    return { accepted: false, reason: 'raw_key_below_min', message: 'Private key must be exactly 32 bytes (256 bits)', tier: 1 }
  }

  // 1. Tier 1 entropy checks on the 32 raw bytes
  const entropyCheck = checkRawEntropyTier1(rawKeyBytes)
  if (!entropyCheck.accepted) {
    return entropyCheck
  }

  // 2. Check for one repeated byte across all 32 bytes
  let allSame = true
  const first = rawKeyBytes[0]
  for (let i = 1; i < 32; i++) {
    if (rawKeyBytes[i] !== first) {
      allSame = false
      break
    }
  }
  if (allSame) {
    return {
      accepted: false,
      reason: 'raw_key_repeated_byte',
      message: `Key consists of single repeated byte (0x${first.toString(16).padStart(2, '0')})`,
      isRngFault: true,
      tier: 1,
    }
  }

  // Convert to BigInt scalar
  let hex = ''
  for (let i = 0; i < rawKeyBytes.length; i++) {
    hex += rawKeyBytes[i].toString(16).padStart(2, '0')
  }
  const scalar = BigInt(`0x${hex}`)

  // 3. Reject 0
  if (scalar === BigInt(0)) {
    return { accepted: false, reason: 'raw_key_zero', message: 'Private key scalar is zero', isRngFault: true, tier: 1 }
  }

  // 4. Reject scalar >= secp256k1 order
  if (scalar >= SECP256K1_ORDER) {
    return { accepted: false, reason: 'raw_key_above_order', message: 'Private key scalar >= secp256k1 curve order', tier: 1 }
  }

  // 5. Reject scalar < 2^128
  if (scalar < TWO_POW_128) {
    return {
      accepted: false,
      reason: 'raw_key_below_min',
      message: 'Private key scalar < 2^128 (insufficient entropy floor)',
      isRngFault: true,
      tier: 1,
    }
  }

  // 6. Tier 2 public blocklist
  const blocklistCheck = isPublicBlockedKey(`0x${hex}`)
  if (blocklistCheck.blocked) {
    return { accepted: false, reason: 'public_blocklist_match', message: blocklistCheck.reason, tier: 2 }
  }

  return { accepted: true }
}

export const validateRawPrivateKeyHex = (keyHex: string): EntropyGuardResult => {
  const clean = keyHex.trim().replace(/^0x/, '')
  if (clean.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(clean)) {
    return { accepted: false, reason: 'raw_key_below_min', message: 'Private key must be 64 hexadecimal characters', tier: 1 }
  }
  const bytes = new Uint8Array(32)
  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return validateRawPrivateKeyBytes(bytes)
}
