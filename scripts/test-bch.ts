// scripts/test-bch.ts
import * as btc from '@scure/btc-signer'
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import { sha256 } from '@noble/hashes/sha256'
import { ripemd160 } from '@noble/hashes/ripemd160'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const seed = mnemonicToSeedSync(MNEMONIC, '')
const master = HDKey.fromMasterSeed(seed)

// BCH: m/44'/145'/0'/0/0
const bchChild = master.derive("m/44'/145'/0'/0/0")
const bchLegacy = btc.p2pkh(bchChild.publicKey!, btc.NETWORK).address
const bchWif = btc.WIF(btc.NETWORK).encode(bchChild.privateKey!)

console.log('BCH Legacy (m/44\'/145\'/0\'/0/0):', bchLegacy)
console.log('BCH WIF:', bchWif)

// CashAddr encoder
const ALPHABET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'

function polymod(values: number[]): bigint {
  const b1 = BigInt(1), b5 = BigInt(5), b35 = BigInt(35), mask = BigInt('0x07ffffffff')
  const g0 = BigInt('0x98f2bc8e61'), g1 = BigInt('0x79b76d99e2'), g2 = BigInt('0xf33e5fb3c4'), g3 = BigInt('0xae2eabe2a8'), g4 = BigInt('0x1e4f43e470')
  let c = b1
  for (const v of values) {
    const c0 = Number(c >> b35)
    c = ((c & mask) << b5) ^ BigInt(v)
    if (c0 & 0x01) c ^= g0
    if (c0 & 0x02) c ^= g1
    if (c0 & 0x04) c ^= g2
    if (c0 & 0x08) c ^= g3
    if (c0 & 0x10) c ^= g4
  }
  return c ^ b1
}

function prefixToArray(prefix: string): number[] {
  const result: number[] = []
  for (let i = 0; i < prefix.length; i++) {
    result.push(prefix.charCodeAt(i) & 31)
  }
  return result
}

function convertBits(data: Uint8Array, frombits: number, tobits: number, pad: boolean): number[] {
  let acc = 0
  let bits = 0
  const ret: number[] = []
  const maxv = (1 << tobits) - 1
  for (let p = 0; p < data.length; ++p) {
    const value = data[p]
    acc = (acc << frombits) | value
    bits += frombits
    while (bits >= tobits) {
      bits -= tobits
      ret.push((acc >> bits) & maxv)
    }
  }
  if (pad) {
    if (bits > 0) {
      ret.push((acc << (tobits - bits)) & maxv)
    }
  }
  return ret
}

function encodeCashAddress(prefix: string, type: 'P2PKH', hash: Uint8Array): string {
  // P2PKH type bit is 0, size 20 is 0 -> version byte 0
  const versionByte = 0
  const payload = new Uint8Array(21)
  payload[0] = versionByte
  payload.set(hash, 1)

  const payload5Bit = convertBits(payload, 8, 5, true)
  const prefixData = [...prefixToArray(prefix), 0]
  const checksumInput = [...prefixData, ...payload5Bit, 0, 0, 0, 0, 0, 0, 0, 0]
  const checksum = polymod(checksumInput), mask5 = BigInt(0x1f)

  const checksum5Bit: number[] = []
  for (let i = 0; i < 8; i++) {
    checksum5Bit.push(Number((checksum >> BigInt(5 * (7 - i))) & mask5))
  }

  const combined = [...payload5Bit, ...checksum5Bit]
  let result = prefix + ':'
  for (const c of combined) {
    result += ALPHABET[c]
  }
  return result
}

const pubHash = ripemd160(sha256(bchChild.publicKey!))
const cashAddress = encodeCashAddress('bitcoincash', 'P2PKH', pubHash)
console.log('BCH CashAddr (m/44\'/145\'/0\'/0/0):', cashAddress)
