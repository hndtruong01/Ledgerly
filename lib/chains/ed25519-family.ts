// lib/chains/ed25519-family.ts — SLIP-0010 ed25519 derivation, address encoding, key exports, and balance queries for NEAR, Aptos, Sui, TON, and Stellar
import { ed25519 } from '@noble/curves/ed25519'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha512'
import { sha3_256 } from '@noble/hashes/sha3'
import { blake2b } from '@noble/hashes/blake2b'
import { mnemonicToSeedSync } from '@scure/bip39'
import { base58, base32 } from '@scure/base'
import {
  crc16XModem,
  deriveTonAccount,
  isValidTonAddressFormat,
  type TonMnemonicSchemeOption,
} from '@/lib/chains/ton'

export type Ed25519Chain = 'near' | 'aptos' | 'sui' | 'ton' | 'stellar'

const HARDENED_OFFSET = 0x80000000
const ED25519_SEED_TAG = new TextEncoder().encode('ed25519 seed')

export const ED25519_PATHS: Record<Ed25519Chain, string> = {
  near: "m/44'/397'/0'",
  aptos: "m/44'/637'/0'/0'/0'",
  sui: "m/44'/784'/0'/0'/0'",
  ton: "m/44'/607'/0'",
  stellar: "m/44'/148'/0'",
}

export const ED25519_DECIMALS: Record<Ed25519Chain, number> = {
  near: 24, aptos: 8, sui: 9, ton: 9, stellar: 7,
}

export const ED25519_SMALLEST_UNITS: Record<Ed25519Chain, string> = {
  near: 'yoctoNEAR', aptos: 'Octa', sui: 'MIST', ton: 'nanoTON', stellar: 'stroop',
}

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

export function deriveSlip0010(masterSeed: Uint8Array, path: string): Uint8Array {
  const segments = path.replace(/^m\//, '').split('/').filter(Boolean)
  let I = hmac(sha512, ED25519_SEED_TAG, masterSeed)
  let key = I.slice(0, 32)
  let chainCode = I.slice(32, 64)
  for (const seg of segments) {
    const num = parseInt(seg.endsWith("'") ? seg.slice(0, -1) : seg, 10)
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

export function deriveAptosAddressFromPublicKey(pubKey32: Uint8Array): string {
  const authData = new Uint8Array(33)
  authData.set(pubKey32.slice(0, 32), 0)
  authData[32] = 0x00 // Aptos single-key Ed25519 authentication scheme byte (0x00)
  return '0x' + bytesToHex(sha3_256(authData))
}

export function deriveEd25519Account(
  chain: Ed25519Chain,
  mnemonic: string,
  passphrase?: string,
  options?: { customPath?: string; tonScheme?: TonMnemonicSchemeOption }
): {
  address: string
  bounceableAddress?: string
  nonBounceableAddress?: string
  rawAddress?: string
  privateKeyExport: string
  path: string
  publicKeyHex: string
  schemeLabel?: string
} {
  if (chain === 'ton') {
    const ton = deriveTonAccount(mnemonic, {
      scheme: options?.tonScheme ?? 'auto',
      password: passphrase ?? '',
      path: options?.customPath,
    })
    return {
      address: ton.bounceableAddress,
      bounceableAddress: ton.bounceableAddress,
      nonBounceableAddress: ton.nonBounceableAddress,
      rawAddress: ton.rawAddress,
      privateKeyExport: ton.privateKeyExport,
      path: ton.path,
      publicKeyHex: ton.publicKeyHex,
      schemeLabel: ton.schemeLabel,
    }
  }

  const path = options?.customPath?.trim() || ED25519_PATHS[chain]
  const seed = mnemonicToSeedSync(mnemonic.trim(), passphrase ?? '')
  const privKey32 = deriveSlip0010(seed, path)
  const pubKey = ed25519.getPublicKey(privKey32)
  const pubHex = bytesToHex(pubKey)

  if (chain === 'near') {
    const keypair = new Uint8Array(64)
    keypair.set(privKey32, 0); keypair.set(pubKey, 32)
    return { address: pubHex, privateKeyExport: `ed25519:${base58.encode(keypair)}`, path, publicKeyHex: pubHex }
  }

  if (chain === 'aptos') {
    const addr = deriveAptosAddressFromPublicKey(pubKey)
    return { address: addr, privateKeyExport: `ed25519-priv-0x${bytesToHex(privKey32)}`, path, publicKeyHex: pubHex }
  }

  if (chain === 'sui') {
    const authData = new Uint8Array(33)
    authData[0] = 0x00 // ed25519 flag
    authData.set(pubKey, 1)
    const addr = '0x' + bytesToHex(blake2b(authData, { dkLen: 32 }))
    return { address: addr, privateKeyExport: `0x${bytesToHex(privKey32)}`, path, publicKeyHex: pubHex }
  }

  // Stellar StrKey (G... address, S... secret)
  const addrPayload = new Uint8Array(35)
  addrPayload[0] = 0x30
  addrPayload.set(pubKey, 1)
  const addrCrc = crc16XModem(addrPayload.slice(0, 33))
  addrPayload[33] = addrCrc & 0xff; addrPayload[34] = (addrCrc >>> 8) & 0xff
  const address = base32.encode(addrPayload)

  const secPayload = new Uint8Array(35)
  secPayload[0] = 0x90
  secPayload.set(privKey32, 1)
  const secCrc = crc16XModem(secPayload.slice(0, 33))
  secPayload[33] = secCrc & 0xff; secPayload[34] = (secCrc >>> 8) & 0xff
  const privateKeyExport = base32.encode(secPayload)
  return { address, privateKeyExport, path, publicKeyHex: pubHex }
}

export function isValidEd25519Address(chain: Ed25519Chain, address: string): boolean {
  const clean = address.trim()
  if (!clean) return false
  if (chain === 'near') return /^[0-9a-fA-F]{64}$/.test(clean) || clean.endsWith('.near')
  if (chain === 'aptos') return /^0x[0-9a-fA-F]{1,64}$/.test(clean)
  if (chain === 'sui') return /^0x[0-9a-fA-F]{64}$/.test(clean)
  if (chain === 'stellar') return /^G[2-7A-Z]{55}$/.test(clean)
  if (chain === 'ton') return isValidTonAddressFormat(clean)
  return false
}

export async function fetchEd25519Balance(
  chain: Ed25519Chain,
  address: string
): Promise<{ balance: string; rawUnits?: string; note?: string; status: 'ok' | 'inactive' | 'error'; endpointUsed?: string }> {
  const clean = address.trim()
  try {
    if (chain === 'near') {
      const res = await fetch('https://rpc.mainnet.near.org', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: '1', method: 'query', params: { request_type: 'view_account', finality: 'final', account_id: clean } }),
        signal: AbortSignal.timeout(6000),
      })
      const j = await res.json()
      if (j.error) return { balance: '0.000000', rawUnits: '0', note: 'Unfunded account (min 0.05 NEAR required for storage)', status: 'inactive' }
      const amt = BigInt(j.result?.amount ?? '0')
      return { balance: (Number(amt / BigInt('1000000000000000000')) / 1e6).toFixed(6), rawUnits: amt.toString(10), status: 'ok' }
    }
    if (chain === 'aptos') {
      const viewUrl = 'https://fullnode.mainnet.aptoslabs.com/v1/view'
      const viewRes = await fetch(viewUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ function: '0x1::coin::balance', type_arguments: ['0x1::aptos_coin::AptosCoin'], arguments: [clean] }),
        signal: AbortSignal.timeout(6000),
      })
      if (viewRes.ok) {
        const arr = (await viewRes.json()) as unknown[]
        const octas = BigInt(String(arr?.[0] ?? '0'))
        return { balance: (Number(octas) / 1e8).toFixed(8), rawUnits: octas.toString(10), status: 'ok', endpointUsed: viewUrl }
      }
      const resUrl = `https://fullnode.mainnet.aptoslabs.com/v1/accounts/${clean}/resource/0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>`
      const res = await fetch(resUrl, { signal: AbortSignal.timeout(6000) })
      if (res.status === 404) return { balance: '0.00000000', rawUnits: '0', note: 'Unfunded Aptos account', status: 'inactive', endpointUsed: resUrl }
      const j = await res.json()
      const octas = BigInt(String(j.data?.coin?.value ?? 0))
      return { balance: (Number(octas) / 1e8).toFixed(8), rawUnits: octas.toString(10), status: 'ok', endpointUsed: resUrl }
    }
    if (chain === 'sui') {
      const res = await fetch('https://fullnode.mainnet.sui.io', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'suix_getBalance', params: [clean] }),
        signal: AbortSignal.timeout(6000),
      })
      const j = await res.json()
      const mist = BigInt(String(j.result?.totalBalance ?? 0))
      return { balance: (Number(mist) / 1e9).toFixed(6), rawUnits: mist.toString(10), status: 'ok' }
    }
    if (chain === 'stellar') {
      const res = await fetch(`https://horizon.stellar.org/accounts/${clean}`, { signal: AbortSignal.timeout(6000) })
      if (res.status === 404) return { balance: '0.000000', rawUnits: '0', note: 'Inactive account (1 XLM minimum reserve required)', status: 'inactive' }
      const j = await res.json()
      const native = j.balances?.find((b: { asset_type: string }) => b.asset_type === 'native')
      return { balance: String(native?.balance ?? '0.000000'), rawUnits: String(Math.round(parseFloat(native?.balance ?? '0') * 1e7)), note: '1 XLM base reserve active', status: 'ok' }
    }
    if (chain === 'ton') {
      const ep = `https://toncenter.com/api/v2/getAddressInformation?address=${encodeURIComponent(clean)}`
      const res = await fetch(ep, { signal: AbortSignal.timeout(6000) })
      const j = await res.json()
      if (!j.ok || j.result?.state === 'uninitialized') return { balance: '0.000000', rawUnits: '0', note: 'Uninitialized wallet', status: 'inactive', endpointUsed: ep }
      const nanos = BigInt(String(j.result?.balance ?? 0))
      return { balance: (Number(nanos) / 1e9).toFixed(6), rawUnits: nanos.toString(10), status: 'ok', endpointUsed: ep }
    }
  } catch {}
  return { balance: '0.000000', rawUnits: '0', status: 'error' }
}
