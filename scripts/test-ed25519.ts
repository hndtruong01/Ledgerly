// scripts/test-ed25519.ts
import { ed25519 } from '@noble/curves/ed25519'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha512'
import { sha3_256 } from '@noble/hashes/sha3'
import { blake2b } from '@noble/hashes/blake2b'
import { mnemonicToSeedSync } from '@scure/bip39'
import { base58, base32 } from '@scure/base'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const bip39Seed = mnemonicToSeedSync(MNEMONIC, '')

const HARDENED_OFFSET = 0x80000000
const ED25519_CURVE_SEED = new TextEncoder().encode('ed25519 seed')

function deriveSlip0010(masterSeed: Uint8Array, path: string): Uint8Array {
  const segments = path.replace(/^m\//, '').split('/').filter(Boolean)
  let I = hmac(sha512, ED25519_CURVE_SEED, masterSeed)
  let key = I.slice(0, 32)
  let chainCode = I.slice(32, 64)

  for (const seg of segments) {
    const isHardened = seg.endsWith("'")
    const num = parseInt(isHardened ? seg.slice(0, -1) : seg, 10)
    const index = (num + HARDENED_OFFSET) >>> 0
    const data = new Uint8Array(37)
    data[0] = 0x00
    data.set(key, 1)
    data[33] = (index >>> 24) & 0xff
    data[34] = (index >>> 16) & 0xff
    data[35] = (index >>> 8) & 0xff
    data[36] = index & 0xff
    I = hmac(sha512, chainCode, data)
    key = I.slice(0, 32)
    chainCode = I.slice(32, 64)
  }
  return key
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')
}

// 1. NEAR: m/44'/397'/0'
const nearSeed = deriveSlip0010(bip39Seed, "m/44'/397'/0'")
const nearPub = ed25519.getPublicKey(nearSeed)
const nearAddress = bytesToHex(nearPub)
const nearKeypair = new Uint8Array(64)
nearKeypair.set(nearSeed, 0)
nearKeypair.set(nearPub, 32)
const nearExport = `ed25519:${base58.encode(nearKeypair)}`
console.log('NEAR Address (implicit 64-hex):', nearAddress)
console.log('NEAR Export Key:', nearExport)

// 2. Aptos: m/44'/637'/0'/0'/0'
const aptosSeed = deriveSlip0010(bip39Seed, "m/44'/637'/0'/0'/0'")
const aptosPub = ed25519.getPublicKey(aptosSeed)
const aptosAuthData = new Uint8Array(33)
aptosAuthData.set(aptosPub, 0)
aptosAuthData[32] = 0x00 // single-key scheme
const aptosHash = sha3_256(aptosAuthData)
const aptosAddress = '0x' + bytesToHex(aptosHash)
console.log('Aptos Address (0x + SHA3-256):', aptosAddress)

// 3. Sui: m/44'/784'/0'/0'/0'
const suiSeed = deriveSlip0010(bip39Seed, "m/44'/784'/0'/0'/0'")
const suiPub = ed25519.getPublicKey(suiSeed)
const suiAuthData = new Uint8Array(33)
suiAuthData[0] = 0x00 // ED25519 flag
suiAuthData.set(suiPub, 1)
const suiHash = blake2b(suiAuthData, { dkLen: 32 })
const suiAddress = '0x' + bytesToHex(suiHash)
console.log('Sui Address (0x + BLAKE2b):', suiAddress)

// 4. Stellar: m/44'/148'/0'
// CRC16-XModem for StrKey
function crc16(data: Uint8Array): number {
  let crc = 0x0000
  for (let i = 0; i < data.length; i++) {
    const byte = data[i]
    let code = (crc >>> 8) & 0xff
    code ^= byte & 0xff
    code ^= code >>> 4
    crc = (crc << 8) & 0xffff
    crc ^= code
    code = (code << 5) & 0xffff
    crc ^= code
    code = (code << 7) & 0xffff
    crc ^= code
  }
  return crc
}

const xlmSeed = deriveSlip0010(bip39Seed, "m/44'/148'/0'")
const xlmPub = ed25519.getPublicKey(xlmSeed)

function encodeStellarStrKey(versionByte: number, payload: Uint8Array): string {
  const data = new Uint8Array(1 + payload.length + 2)
  data[0] = versionByte
  data.set(payload, 1)
  const checksum = crc16(data.slice(0, 1 + payload.length))
  data[data.length - 2] = checksum & 0xff // little endian
  data[data.length - 1] = (checksum >>> 8) & 0xff
  return base32.encode(data)
}

const xlmAddress = encodeStellarStrKey(0x30, xlmPub) // 0x30 = 6 << 3 = 'G'
const xlmSecret = encodeStellarStrKey(0x90, xlmSeed) // 0x90 = 18 << 3 = 'S'
console.log('Stellar Address (G...):', xlmAddress)
console.log('Stellar Secret (S...):', xlmSecret)
