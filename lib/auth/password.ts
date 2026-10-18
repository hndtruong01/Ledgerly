// lib/auth/password.ts — Node crypto scrypt password hashing and constant-time verification

import { randomBytes, scryptSync, timingSafeEqual } from 'crypto'

export const SCRYPT_N = 32768 // 2^15
export const SCRYPT_R = 8
export const SCRYPT_P = 1
export const SCRYPT_KEYLEN = 64
export const SALT_BYTES = 16
const MAX_MEM = 64 * 1024 * 1024 // 64 MB

export const hashPassword = async (password: string): Promise<string> => {
  const salt: Buffer = randomBytes(SALT_BYTES)
  const derivedKey: Buffer = scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: MAX_MEM,
  })

  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derivedKey.toString('hex')}`
}

export const verifyPassword = async (
  password: string,
  storedHash: string
): Promise<boolean> => {
  try {
    const parts: string[] = storedHash.split('$')
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      return false
    }

    const n = Number(parts[1])
    const r = Number(parts[2])
    const p = Number(parts[3])
    const saltHex = parts[4]
    const hashHex = parts[5]

    if (!saltHex || !hashHex || Number.isNaN(n) || Number.isNaN(r) || Number.isNaN(p)) {
      return false
    }

    const salt: Buffer = Buffer.from(saltHex, 'hex')
    const expectedHash: Buffer = Buffer.from(hashHex, 'hex')

    if (salt.length !== SALT_BYTES || expectedHash.length !== SCRYPT_KEYLEN) {
      return false
    }

    const candidateHash: Buffer = scryptSync(password, salt, expectedHash.length, {
      N: n,
      r,
      p,
      maxmem: MAX_MEM,
    })

    if (candidateHash.length !== expectedHash.length) {
      return false
    }

    return timingSafeEqual(candidateHash, expectedHash)
  } catch {
    return false
  }
}
