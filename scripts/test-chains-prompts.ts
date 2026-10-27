// scripts/test-chains-prompts.ts
import * as btc from '@scure/btc-signer'
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const seed = mnemonicToSeedSync(MNEMONIC, '')
const master = HDKey.fromMasterSeed(seed)

console.log('BTC default network:', btc.NETWORK)

// Litecoin network:
// bech32: 'ltc'
// pubKeyHash: 0x30 (48) -> 'L'
// scriptHash: 0x32 (50) -> 'M' (or 0x05 for legacy '3')
// wif: 0xb0 (176)
const LTC_NETWORK = {
  bech32: 'ltc',
  pubKeyHash: 0x30,
  scriptHash: 0x32,
  wif: 0xb0,
}

// Dogecoin network:
// pubKeyHash: 0x1e (30) -> 'D'
// scriptHash: 0x16 (22) -> '9' or 'A'
// wif: 0x9e (158)
const DOGE_NETWORK = {
  bech32: '',
  pubKeyHash: 0x1e,
  scriptHash: 0x16,
  wif: 0x9e,
}

// LTC Native Segwit: m/84'/2'/0'/0/0
const ltcChild84 = master.derive("m/84'/2'/0'/0/0")
const ltcNativeSegwit = btc.p2wpkh(ltcChild84.publicKey!, LTC_NETWORK).address
const ltcWif84 = btc.WIF(LTC_NETWORK).encode(ltcChild84.privateKey!)

// LTC Legacy: m/44'/2'/0'/0/0
const ltcChild44 = master.derive("m/44'/2'/0'/0/0")
const ltcLegacy = btc.p2pkh(ltcChild44.publicKey!, LTC_NETWORK).address
const ltcWif44 = btc.WIF(LTC_NETWORK).encode(ltcChild44.privateKey!)

console.log('LTC Native Segwit (m/84\'/2\'/0\'/0/0):', ltcNativeSegwit, 'WIF:', ltcWif84)
console.log('LTC Legacy (m/44\'/2\'/0\'/0/0):', ltcLegacy, 'WIF:', ltcWif44)

// DOGE Legacy: m/44'/3'/0'/0/0
const dogeChild = master.derive("m/44'/3'/0'/0/0")
const dogeAddress = btc.p2pkh(dogeChild.publicKey!, DOGE_NETWORK).address
const dogeWif = btc.WIF(DOGE_NETWORK).encode(dogeChild.privateKey!)

console.log('DOGE Address (m/44\'/3\'/0\'/0/0):', dogeAddress, 'WIF:', dogeWif)
