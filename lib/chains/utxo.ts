// lib/chains/utxo.ts — Multi-UTXO adapter for Litecoin, Dogecoin, and Bitcoin Cash
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import * as btc from '@scure/btc-signer'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha256'
import { ripemd160 } from '@noble/hashes/ripemd160'

export type UtxoChain = 'litecoin' | 'dogecoin' | 'bitcoincash'

export interface UtxoNetworkConfig {
  coinType: number
  bech32Prefix?: string
  pubKeyHash: number
  scriptHash: number
  wif: number
  defaultPath: string
  legacyPath: string
  decimals: number
}

export const UTXO_NETWORKS: Record<UtxoChain, UtxoNetworkConfig> = {
  litecoin: {
    coinType: 2, bech32Prefix: 'ltc', pubKeyHash: 0x30, scriptHash: 0x32, wif: 0xb0,
    defaultPath: "m/84'/2'/0'/0/{i}", legacyPath: "m/44'/2'/0'/0/{i}", decimals: 8,
  },
  dogecoin: {
    coinType: 3, pubKeyHash: 0x1e, scriptHash: 0x16, wif: 0x9e,
    defaultPath: "m/44'/3'/0'/0/{i}", legacyPath: "m/44'/3'/0'/0/{i}", decimals: 8,
  },
  bitcoincash: {
    coinType: 145, pubKeyHash: 0x00, scriptHash: 0x05, wif: 0x80,
    defaultPath: "m/44'/145'/0'/0/{i}", legacyPath: "m/44'/145'/0'/0/{i}", decimals: 8,
  },
}

// CashAddr base32 polynomial checksum
const CASHADDR_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
function polymod(v: number[]): bigint {
  const b1 = BigInt(1), b5 = BigInt(5), b35 = BigInt(35), mask = BigInt('0x07ffffffff')
  const g0 = BigInt('0x98f2bc8e61'), g1 = BigInt('0x79b76d99e2'), g2 = BigInt('0xf33e5fb3c4'), g3 = BigInt('0xae2eabe2a8'), g4 = BigInt('0x1e4f43e470')
  let c = b1
  for (const d of v) {
    const c0 = Number(c >> b35)
    c = ((c & mask) << b5) ^ BigInt(d)
    if (c0 & 0x01) c ^= g0
    if (c0 & 0x02) c ^= g1
    if (c0 & 0x04) c ^= g2
    if (c0 & 0x08) c ^= g3
    if (c0 & 0x10) c ^= g4
  }
  return c ^ b1
}

export function encodeCashAddr(prefix: string, pubKeyHash20: Uint8Array): string {
  const payload = new Uint8Array(21)
  payload[0] = 0 // P2PKH type = 0
  payload.set(pubKeyHash20, 1)

  let acc = 0, bits = 0
  const payload5: number[] = []
  for (const b of payload) {
    acc = (acc << 8) | b; bits += 8
    while (bits >= 5) { bits -= 5; payload5.push((acc >> bits) & 31) }
  }
  if (bits > 0) payload5.push((acc << (5 - bits)) & 31)

  const prefix5: number[] = []
  for (let i = 0; i < prefix.length; i++) prefix5.push(prefix.charCodeAt(i) & 31)
  prefix5.push(0)

  const chkInput = [...prefix5, ...payload5, 0, 0, 0, 0, 0, 0, 0, 0]
  const chk = polymod(chkInput), mask5 = BigInt(0x1f)
  const chk5: number[] = []
  for (let i = 0; i < 8; i++) chk5.push(Number((chk >> BigInt(5 * (7 - i))) & mask5))

  let res = prefix + ':'
  for (const c of [...payload5, ...chk5]) res += CASHADDR_CHARSET[c]
  return res
}

export function deriveUtxoWallet(
  chain: UtxoChain,
  mnemonic: string,
  index: number = 0,
  preferSegwit: boolean = true
): { address: string; legacyAddress?: string; cashAddress?: string; wif: string; path: string } {
  const cfg = UTXO_NETWORKS[chain]
  const seed = mnemonicToSeedSync(mnemonic.trim(), '')
  const master = HDKey.fromMasterSeed(seed)
  const net = { bech32: cfg.bech32Prefix ?? '', pubKeyHash: cfg.pubKeyHash, scriptHash: cfg.scriptHash, wif: cfg.wif }

  if (chain === 'litecoin') {
    const template = preferSegwit ? cfg.defaultPath : cfg.legacyPath
    const path = template.replace('{i}', String(index))
    const child = master.derive(path)
    const priv = child.privateKey!
    const pub = child.publicKey!
    const wif = btc.WIF(net).encode(priv)
    const segwitAddr = btc.p2wpkh(pub, net).address!
    const legacyAddr = btc.p2pkh(pub, net).address!
    return { address: preferSegwit ? segwitAddr : legacyAddr, legacyAddress: legacyAddr, wif, path }
  }

  if (chain === 'dogecoin') {
    const path = cfg.defaultPath.replace('{i}', String(index))
    const child = master.derive(path)
    const priv = child.privateKey!
    const pub = child.publicKey!
    const wif = btc.WIF(net).encode(priv)
    const address = btc.p2pkh(pub, net).address!
    return { address, wif, path }
  }

  // Bitcoin Cash
  const path = cfg.defaultPath.replace('{i}', String(index))
  const child = master.derive(path)
  const priv = child.privateKey!
  const pub = child.publicKey!
  const wif = btc.WIF(net).encode(priv)
  const legacyAddress = btc.p2pkh(pub, btc.NETWORK).address!
  const pubHash = ripemd160(sha256(pub))
  const cashAddress = encodeCashAddr('bitcoincash', pubHash)
  return { address: cashAddress, legacyAddress, cashAddress, wif, path }
}

export function isValidUtxoAddress(chain: UtxoChain, addr: string): boolean {
  const clean = addr.trim()
  if (!clean) return false
  const cfg = UTXO_NETWORKS[chain]
  const net = { bech32: cfg.bech32Prefix ?? '', pubKeyHash: cfg.pubKeyHash, scriptHash: cfg.scriptHash, wif: cfg.wif }
  try {
    if (chain === 'litecoin') {
      if (clean.startsWith('ltc1')) return Boolean(btc.Address(net).decode(clean))
      return clean.startsWith('L') || clean.startsWith('M') || clean.startsWith('3')
    }
    if (chain === 'dogecoin') {
      return (clean.startsWith('D') || clean.startsWith('9') || clean.startsWith('A')) && clean.length >= 30 && clean.length <= 35
    }
    if (chain === 'bitcoincash') {
      if (clean.startsWith('bitcoincash:') || clean.startsWith('q') || clean.startsWith('p')) return true
      return clean.startsWith('1') || clean.startsWith('3')
    }
    return false
  } catch {
    return false
  }
}

export async function fetchUtxoBalance(chain: UtxoChain, address: string): Promise<{ balance: string; confirmedSats: number }> {
  const clean = address.trim()
  if (chain === 'litecoin') {
    const res = await fetch(`https://api.blockcypher.com/v1/ltc/main/addrs/${clean}/balance`, { signal: AbortSignal.timeout(6000) })
    if (res.ok) {
      const j = await res.json()
      const sats = Number(j.final_balance ?? 0)
      return { balance: (sats / 1e8).toFixed(8), confirmedSats: sats }
    }
  } else if (chain === 'dogecoin') {
    const res = await fetch(`https://dogechain.info/api/v1/address/balance/${clean}`, { signal: AbortSignal.timeout(6000) })
    if (res.ok) {
      const j = await res.json()
      const bStr = String(j.balance ?? '0')
      const sats = Math.round(parseFloat(bStr) * 1e8)
      return { balance: bStr, confirmedSats: sats }
    }
  } else if (chain === 'bitcoincash') {
    const res = await fetch(`https://api.haskoin.com/bch/address/${clean}/balance`, { signal: AbortSignal.timeout(6000) })
    if (res.ok) {
      const j = await res.json()
      const sats = Number(j.confirmed ?? 0)
      return { balance: (sats / 1e8).toFixed(8), confirmedSats: sats }
    }
  }
  return { balance: '0.00000000', confirmedSats: 0 }
}
