// lib/vault.ts — WebCrypto PBKDF2 key derivation and AES-GCM encryption/decryption for Ledgerly

import type { EncryptedSecretRecord } from '@/types/wallet'

export const PBKDF2_ITERATIONS = 150000
export const SALT_BYTE_LENGTH = 16
export const IV_BYTE_LENGTH = 12
export const ACCESS_PROOF_SALT = 'ledgerly-access-v1'
export const ACCESS_PROOF_ITERATIONS = 150000
const VAULT_VERIFIER_PLAINTEXT = 'LEDGERLY_VAULT_VERIFIER_V1'

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

const fromBase64 = (base64: string): Uint8Array => {
  const binary: string = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer
}

export const deriveAccessProof = async (password: string): Promise<string> => {
  const encoder = new TextEncoder()
  const keyMaterial: CryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )
  const salt = encoder.encode(ACCESS_PROOF_SALT)
  const derivedBits: ArrayBuffer = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: ACCESS_PROOF_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  )
  const bytes = new Uint8Array(derivedBits)
  let hex = ''
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

export const deriveAesGcmKey = async (
  password: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> => {
  const encoder = new TextEncoder()
  const keyMaterial: CryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  )

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export const encryptSecret = async (
  plaintext: string,
  password: string
): Promise<EncryptedSecretRecord> => {
  if (!password) {
    throw new Error('Master password is required to encrypt secret')
  }

  const salt: Uint8Array = globalThis.crypto.getRandomValues(
    new Uint8Array(SALT_BYTE_LENGTH)
  )
  const iv: Uint8Array = globalThis.crypto.getRandomValues(
    new Uint8Array(IV_BYTE_LENGTH)
  )
  const key: CryptoKey = await deriveAesGcmKey(
    password,
    salt,
    PBKDF2_ITERATIONS
  )

  const encoded: Uint8Array = new TextEncoder().encode(plaintext)
  const encryptedBuffer: ArrayBuffer = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
    },
    key,
    toArrayBuffer(encoded)
  )

  return {
    version: 1,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encryptedBuffer)),
  }
}

export const decryptSecret = async (
  record: EncryptedSecretRecord,
  password: string
): Promise<string> => {
  if (!password) {
    throw new Error('Master password is required to decrypt secret')
  }

  const salt: Uint8Array = fromBase64(record.salt)
  const iv: Uint8Array = fromBase64(record.iv)
  const ciphertextBytes: Uint8Array = fromBase64(record.ciphertext)
  const key: CryptoKey = await deriveAesGcmKey(
    password,
    salt,
    record.iterations || PBKDF2_ITERATIONS
  )

  const decryptedBuffer: ArrayBuffer = await globalThis.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
    },
    key,
    toArrayBuffer(ciphertextBytes)
  )

  return new TextDecoder().decode(decryptedBuffer)
}

export const createVaultVerifier = async (
  password: string
): Promise<EncryptedSecretRecord> => {
  return encryptSecret(VAULT_VERIFIER_PLAINTEXT, password)
}

export const verifyMasterPassword = async (
  verifier: EncryptedSecretRecord,
  password: string
): Promise<boolean> => {
  try {
    const plain: string = await decryptSecret(verifier, password)
    return plain.endsWith('_VAULT_VERIFIER_V1')
  } catch {
    return false
  }
}
