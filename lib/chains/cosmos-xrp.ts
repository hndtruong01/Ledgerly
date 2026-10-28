// lib/chains/cosmos-xrp.ts — Cosmos Hub (ATOM) and XRP Ledger derivation, address formatting, and live balance adapters
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha256'
import { ripemd160 } from '@noble/hashes/ripemd160'
import { bech32 } from '@scure/base'

export const COSMOS_PATH = "m/44'/118'/0'/0/0"
export const XRP_PATH = "m/44'/144'/0'/0/0"

const RIPPLE_ALPHABET = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz'

function encodeRippleBase58(payload: Uint8Array): string {
  const hash1 = sha256(payload)
  const hash2 = sha256(hash1)
  const checksum = hash2.slice(0, 4)
  const full = new Uint8Array(payload.length + 4)
  full.set(payload, 0)
  full.set(checksum, payload.length)

  const zero = BigInt(0), eight = BigInt(8), base58 = BigInt(58)
  let num = zero
  for (let i = 0; i < full.length; i++) num = (num << eight) + BigInt(full[i])
  let str = ''
  while (num > zero) {
    str = RIPPLE_ALPHABET[Number(num % base58)] + str
    num /= base58
  }
  for (let i = 0; i < full.length && full[i] === 0; i++) str = RIPPLE_ALPHABET[0] + str
  return str
}

export function deriveCosmosAccount(mnemonic: string, index: number = 0): { address: string; path: string; privateKeyHex: string } {
  const path = COSMOS_PATH.replace(/\/0$/, `/${index}`)
  const seed = mnemonicToSeedSync(mnemonic.trim(), '')
  const master = HDKey.fromMasterSeed(seed)
  const child = master.derive(path)
  const privKey = child.privateKey!
  const pubHash = ripemd160(sha256(child.publicKey!))
  const address = bech32.encode('cosmos', bech32.toWords(pubHash))
  const hex = Array.from(privKey).map((b) => b.toString(16).padStart(2, '0')).join('')
  return { address, path, privateKeyHex: `0x${hex}` }
}

export function deriveXrpAccount(mnemonic: string, index: number = 0): { address: string; path: string; privateKeyHex: string } {
  const path = XRP_PATH.replace(/\/0$/, `/${index}`)
  const seed = mnemonicToSeedSync(mnemonic.trim(), '')
  const master = HDKey.fromMasterSeed(seed)
  const child = master.derive(path)
  const privKey = child.privateKey!
  const pubHash = ripemd160(sha256(child.publicKey!))
  const payload = new Uint8Array(21)
  payload[0] = 0x00
  payload.set(pubHash, 1)
  const address = encodeRippleBase58(payload)
  const hex = Array.from(privKey).map((b) => b.toString(16).padStart(2, '0')).join('')
  return { address, path, privateKeyHex: `0x${hex}` }
}

export function isValidCosmosAddress(addr: string): boolean {
  const clean = addr.trim()
  if (!clean.startsWith('cosmos1') || clean.length !== 45) return false
  try {
    const decoded = bech32.decode(clean as `${string}1${string}`)
    return decoded.prefix === 'cosmos' && decoded.words.length === 32
  } catch {
    return false
  }
}

export function isValidXrpAddress(addr: string): boolean {
  const clean = addr.trim()
  return /^r[1-9A-HJ-NP-Za-km-z]{25,35}$/.test(clean)
}

export async function fetchCosmosBalance(address: string): Promise<{ balance: string; uatom: number }> {
  const clean = address.trim()
  try {
    const res = await fetch(`https://rest.cosmos.directory/cosmoshub/cosmos/bank/v1beta1/balances/${clean}`, { signal: AbortSignal.timeout(6000) })
    if (res.ok) {
      const j = await res.json()
      const atomCoin = j.balances?.find((c: { denom: string }) => c.denom === 'uatom')
      const uatom = Number(atomCoin?.amount ?? 0)
      return { balance: (uatom / 1e6).toFixed(6), uatom }
    }
  } catch {}
  return { balance: '0.000000', uatom: 0 }
}

export async function fetchXrpBalance(address: string): Promise<{ balance: string; drops: number; status: 'ok' | 'inactive' | 'error'; note?: string }> {
  const clean = address.trim()
  try {
    const res = await fetch('https://s1.ripple.com:51234/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'account_info', params: [{ account: clean, ledger_index: 'validated' }] }),
      signal: AbortSignal.timeout(6000),
    })
    const j = await res.json()
    if (j.result?.error === 'actNotFound') {
      return { balance: '0.000000', drops: 0, status: 'inactive', note: 'Inactive account (10 XRP base reserve required to activate)' }
    }
    if (j.result?.account_data?.Balance) {
      const drops = Number(j.result.account_data.Balance)
      return { balance: (drops / 1e6).toFixed(6), drops, status: 'ok', note: '10 XRP reserve enforced by XRP Ledger' }
    }
  } catch {}
  return { balance: '0.000000', drops: 0, status: 'error' }
}
