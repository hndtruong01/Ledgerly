// lib/chains/tron.ts — Tron secp256k1 derivation (m/44'/195'/0'/0/0), 0x41 Keccak-256 Base58Check address encoding, and native TRX balance lookup
import { secp256k1 } from '@noble/curves/secp256k1'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { sha256 } from '@noble/hashes/sha2'
import { keccak_256 } from '@noble/hashes/sha3'
import { createBase58check } from '@scure/base'
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import {
  checkEndpointsCooldown,
  isEndpointCoolingDown,
  recordEndpoint429,
  recordEndpointSuccess,
  recordRpcHttpRequest,
} from '@/lib/rpc-queue'
import type { FetchBalanceResult } from '@/types/wallet'

export const TRON_DEFAULT_PATH = "m/44'/195'/0'/0/0"
export const TRON_PATH_TEMPLATE = "m/44'/195'/0'/0/{index}"
export const SUN_PER_TRX = 1_000_000

export const DEFAULT_TRON_RPC_URLS: readonly string[] = [
  'https://tron-rpc.publicnode.com',
  'https://api.trongrid.io/jsonrpc',
  'https://api.trongrid.io',
]

const base58check = createBase58check(sha256)

export interface DerivedTronAccount {
  address: string
  hexAddress: string
  derivationPath: string
  privateKeyHex: string
  publicKeyHex: string
}

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.trim().replace(/^0x/i, '')
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('Invalid hex string')
  }
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export const tronAddressFromPublicKey = (uncompressedOrCompressedPubKey: Uint8Array): {
  address: string
  hexAddress: string
} => {
  const point = secp256k1.ProjectivePoint.fromHex(uncompressedOrCompressedPubKey)
  const uncompressed = point.toRawBytes(false)
  const pubKeyNoPrefix = uncompressed.slice(1)
  const hash = keccak_256(pubKeyNoPrefix)
  const last20 = hash.slice(12)
  const payload21 = new Uint8Array(21)
  payload21[0] = 0x41
  payload21.set(last20, 1)
  return {
    address: base58check.encode(payload21),
    hexAddress: `41${bytesToHex(last20)}`,
  }
}

export const tronAccountFromPrivateKeyBytes = (
  privateKeyBytes: Uint8Array,
  derivationPath: string = 'key/tron-secp256k1'
): DerivedTronAccount => {
  if (privateKeyBytes.length !== 32) {
    throw new Error('Tron private key must be 32 bytes')
  }
  const uncompressedPub = secp256k1.getPublicKey(privateKeyBytes, false)
  const { address, hexAddress } = tronAddressFromPublicKey(uncompressedPub)
  return {
    address,
    hexAddress,
    derivationPath,
    privateKeyHex: bytesToHex(privateKeyBytes),
    publicKeyHex: bytesToHex(secp256k1.getPublicKey(privateKeyBytes, true)),
  }
}

export const tronAccountFromPrivateKeyHex = (
  privateKeyHex: string,
  derivationPath: string = 'key/tron-secp256k1'
): DerivedTronAccount => {
  return tronAccountFromPrivateKeyBytes(hexToBytes(privateKeyHex), derivationPath)
}

export const deriveTronFromMnemonic = (
  mnemonic: string,
  options?: { index?: number; path?: string; passphrase?: string }
): DerivedTronAccount => {
  const index = options?.index ?? 0
  const derivationPath =
    options?.path?.trim() ||
    (index === 0 ? TRON_DEFAULT_PATH : TRON_PATH_TEMPLATE.replace('{index}', String(index)))
  const seed = mnemonicToSeedSync(mnemonic.trim(), options?.passphrase ?? '')
  const master = HDKey.fromMasterSeed(seed)
  const child = master.derive(derivationPath)
  if (!child.privateKey) {
    throw new Error('Failed to derive Tron child private key')
  }
  return tronAccountFromPrivateKeyBytes(child.privateKey, derivationPath)
}

export const isValidTronAddress = (address: string): boolean => {
  const trimmed = address.trim()
  if (!trimmed.startsWith('T') || trimmed.length !== 34) return false
  try {
    const decoded = base58check.decode(trimmed)
    return decoded.length === 21 && decoded[0] === 0x41
  } catch {
    return false
  }
}

export const tronAddressToEvmHex = (address: string): string => {
  const decoded = base58check.decode(address.trim())
  if (decoded.length !== 21 || decoded[0] !== 0x41) {
    throw new Error('Invalid Tron Base58Check address')
  }
  return `0x${bytesToHex(decoded.slice(1))}`
}

export const formatSunToTrx = (sun: bigint | number): string => {
  const val = typeof sun === 'bigint' ? sun : BigInt(Math.trunc(sun))
  const whole = val / BigInt(SUN_PER_TRX)
  const frac = (val % BigInt(SUN_PER_TRX)).toString(10).padStart(6, '0').replace(/0+$/, '')
  return frac ? `${whole.toString(10)}.${frac}` : `${whole.toString(10)}.0000`
}

export const fetchTronNativeBalance = async (params: {
  address: string
  endpoints?: readonly string[]
  timeoutMs?: number
}): Promise<FetchBalanceResult> => {
  const cleanAddress = params.address.trim()
  if (!isValidTronAddress(cleanAddress)) {
    throw new Error('Invalid Tron address')
  }
  const evmHexAddr = tronAddressToEvmHex(cleanAddress)
  const endpoints = [...(params.endpoints ?? DEFAULT_TRON_RPC_URLS)]
  const timeoutMs = params.timeoutMs ?? 8000
  const cd = checkEndpointsCooldown(endpoints)
  if (cd.allCoolingDown) {
    throw new Error(`HTTP 429 Rate limited: All Tron endpoints in cooldown (${cd.secondsLeft}s)`)
  }
  const errors: string[] = []
  for (const url of endpoints) {
    if (isEndpointCoolingDown(url)) continue
    const cleanUrl = url.replace(/\/+$/, '')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const start = performance.now()
    let status = 0
    const isRestApi = cleanUrl.endsWith('trongrid.io')
    try {
      const res = await fetch(isRestApi ? `${cleanUrl}/wallet/getaccount` : cleanUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: isRestApi
          ? JSON.stringify({ address: cleanAddress, visible: true })
          : JSON.stringify([
              { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [evmHexAddr, 'latest'] },
              { jsonrpc: '2.0', id: 2, method: 'eth_blockNumber', params: [] },
            ]),
        signal: controller.signal,
      })
      status = res.status
      if (res.status === 429) {
        recordEndpoint429(url)
        errors.push(`${cleanUrl}: HTTP 429`)
        continue
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      let sun = BigInt(0)
      let blockNumber = 0
      if (isRestApi) {
        const data = (await res.json()) as { balance?: number }
        sun = BigInt(data.balance ?? 0)
      } else {
        const batch = (await res.json()) as Array<{ id: number; result?: string; error?: { message?: string } }>
        const balItem = Array.isArray(batch) ? batch.find((x) => x.id === 1) : batch
        const blkItem = Array.isArray(batch) ? batch.find((x) => x.id === 2) : undefined
        if (balItem?.error) throw new Error(balItem.error.message || 'Tron JSON-RPC error')
        sun = BigInt(balItem?.result ?? '0x0')
        blockNumber = blkItem?.result ? parseInt(blkItem.result, 16) : 0
      }
      recordEndpointSuccess(url)
      return {
        rawWei: sun.toString(10),
        formatted: formatSunToTrx(sun),
        symbol: 'TRX',
        rpcUrl: cleanUrl,
        endpointUsed: cleanUrl,
        blockNumber,
        latencyMs: Math.round(performance.now() - start),
        fetchedAt: formatVietnamIsoTimestamp(),
      }
    } catch (err: unknown) {
      errors.push(`${cleanUrl}: ${err instanceof Error ? err.message : 'failed'}`)
    } finally {
      clearTimeout(timer)
      recordRpcHttpRequest({
        url: cleanUrl,
        httpMethod: 'POST',
        rpcMethods: isRestApi ? ['wallet/getaccount'] : ['eth_getBalance', 'eth_blockNumber'],
        batchSize: isRestApi ? 1 : 2,
        status,
        latencyMs: Math.round(performance.now() - start),
      })
    }
  }
  throw new Error(`All Tron endpoints failed: ${errors.join('; ')}`)
}
