// scripts/test-cosmos-xrp.ts
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import { sha256 } from '@noble/hashes/sha256'
import { ripemd160 } from '@noble/hashes/ripemd160'
import { bech32 } from '@scure/base'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const seed = mnemonicToSeedSync(MNEMONIC, '')
const master = HDKey.fromMasterSeed(seed)

// 1. Cosmos Hub: m/44'/118'/0'/0/0
const cosmosChild = master.derive("m/44'/118'/0'/0/0")
const cosmosPubHash = ripemd160(sha256(cosmosChild.publicKey!))
const cosmosWords = bech32.toWords(cosmosPubHash)
const cosmosAddress = bech32.encode('cosmos', cosmosWords)
console.log('Cosmos Address (m/44\'/118\'/0\'/0/0):', cosmosAddress)

// 2. XRP Ledger: m/44'/144'/0'/0/0
const xrpChild = master.derive("m/44'/144'/0'/0/0")
const xrpPubHash = ripemd160(sha256(xrpChild.publicKey!))

// Ripple Base58Check alphabet
const RIPPLE_ALPHABET = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz'

function encodeRippleBase58(payload: Uint8Array): string {
  // Checksum is first 4 bytes of double sha256
  const hash1 = sha256(payload)
  const hash2 = sha256(hash1)
  const checksum = hash2.slice(0, 4)

  const full = new Uint8Array(payload.length + 4)
  full.set(payload, 0)
  full.set(checksum, payload.length)

  // Custom base58 with Ripple alphabet
  const zero = BigInt(0), eight = BigInt(8), base58 = BigInt(58)
  let num = zero
  for (let i = 0; i < full.length; i++) {
    num = (num << eight) + BigInt(full[i])
  }

  let str = ''
  while (num > zero) {
    const rem = Number(num % base58)
    num = num / base58
    str = RIPPLE_ALPHABET[rem] + str
  }

  // Leading zeros
  for (let i = 0; i < full.length && full[i] === 0; i++) {
    str = RIPPLE_ALPHABET[0] + str
  }

  return str
}

// XRP Account ID: 0x00 version byte + 20-byte pubkey hash
const xrpPayload = new Uint8Array(21)
xrpPayload[0] = 0x00
xrpPayload.set(xrpPubHash, 1)

const xrpAddress = encodeRippleBase58(xrpPayload)
console.log('XRP Address (m/44\'/144\'/0\'/0/0):', xrpAddress)
