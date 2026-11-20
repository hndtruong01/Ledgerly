// lib/chains/solana.ts — Solana SLIP-0010 ed25519 derivation (m/44'/501'/0'/0'), Base58 address/keypair utilities, and JSON-RPC getBalance
import { ed25519 } from '@noble/curves/ed25519'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { hmac } from '@noble/hashes/hmac'
import { sha512 } from '@noble/hashes/sha2'
import { base58 } from '@scure/base'
import { mnemonicToSeedSync } from '@scure/bip39'
import {
  checkEndpointsCooldown,
  isEndpointCoolingDown,
  recordEndpoint429,
  recordEndpointSuccess,
  recordRpcHttpRequest,
} from '@/lib/rpc-queue'
import type { FetchBalanceResult } from '@/types/wallet'

export const SOLANA_DEFAULT_PATH = "m/44'/501'/0'/0'"
export const SOLANA_PATH_TEMPLATE = "m/44'/501'/{i}'/0'"
export const LAMPORTS_PER_SOL = 1_000_000_000

export const DEFAULT_SOLANA_RPC_URLS: readonly string[] = [
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
  'https://solana.drpc.org',
]

export interface DerivedSolanaAccount {
  address: string
  derivationPath: string
  secretKeyBase58: string
  seedHex: string
  publicKeyHex: string
}

const HARDENED_OFFSET = 0x80000000
const ED25519_CURVE_SEED = new TextEncoder().encode('ed25519 seed')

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

export const deriveSlip0010Ed25519Seed = (
  masterSeed: Uint8Array,
  path: string = SOLANA_DEFAULT_PATH
): Uint8Array => {
  const clean = path.trim()
  if (!clean.startsWith('m/')) {
    throw new Error(`Invalid SLIP-0010 path: ${path}`)
  }
  const segments = clean.slice(2).split('/').filter(Boolean)
  let I = hmac(sha512, ED25519_CURVE_SEED, masterSeed)
  let key = I.slice(0, 32)
  let chainCode = I.slice(32, 64)

  for (const seg of segments) {
    if (!seg.endsWith("'")) {
      throw new Error(`SLIP-0010 ed25519 requires all path segments hardened: ${path}`)
    }
    const num = parseInt(seg.slice(0, -1), 10)
    if (!Number.isInteger(num) || num < 0) {
      throw new Error(`Invalid path index in ${path}`)
    }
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

export const solanaAccountFromSeedBytes = (
  seed32: Uint8Array,
  derivationPath: string = 'key/ed25519'
): DerivedSolanaAccount => {
  if (seed32.length !== 32) {
    throw new Error('Solana ed25519 private seed must be 32 bytes')
  }
  const publicKey = ed25519.getPublicKey(seed32)
  const keypair = new Uint8Array(64)
  keypair.set(seed32, 0)
  keypair.set(publicKey, 32)
  return {
    address: base58.encode(publicKey),
    derivationPath,
    secretKeyBase58: base58.encode(keypair),
    seedHex: bytesToHex(seed32),
    publicKeyHex: bytesToHex(publicKey),
  }
}

export const deriveSolanaFromMnemonic = (
  mnemonic: string,
  options?: { index?: number; path?: string; passphrase?: string }
): DerivedSolanaAccount => {
  const index = options?.index ?? 0
  const derivationPath =
    options?.path?.trim() ||
    (index === 0 ? SOLANA_DEFAULT_PATH : SOLANA_PATH_TEMPLATE.replace('{i}', String(index)))
  const bip39Seed = mnemonicToSeedSync(mnemonic.trim(), options?.passphrase ?? '')
  const seed32 = deriveSlip0010Ed25519Seed(bip39Seed, derivationPath)
  return solanaAccountFromSeedBytes(seed32, derivationPath)
}

export const solanaAccountFromSecret = (secret: string): DerivedSolanaAccount => {
  const trimmed = secret.trim()
  const cleanHex = trimmed.replace(/^0x/i, '')
  if (/^[0-9a-fA-F]{64}$/.test(cleanHex)) {
    return solanaAccountFromSeedBytes(hexToBytes(cleanHex), 'key/ed25519')
  }
  const decoded = base58.decode(trimmed)
  if (decoded.length === 64) {
    const seed32 = decoded.slice(0, 32)
    return solanaAccountFromSeedBytes(seed32, 'key/ed25519')
  }
  if (decoded.length === 32) {
    return solanaAccountFromSeedBytes(decoded, 'key/ed25519')
  }
  throw new Error('Invalid Solana secret key (expected 64-byte Base58 keypair or 32-byte seed)')
}

export const isValidSolanaSecret = (secret: string): boolean => {
  try {
    solanaAccountFromSecret(secret)
    return true
  } catch {
    return false
  }
}

export const isValidSolanaAddress = (address: string): boolean => {
  const trimmed = address.trim()
  if (trimmed.length < 32 || trimmed.length > 44) return false
  try {
    const decoded = base58.decode(trimmed)
    return decoded.length === 32
  } catch {
    return false
  }
}

export const formatLamportsToSol = (lamports: bigint | number): string => {
  const val = typeof lamports === 'bigint' ? lamports : BigInt(Math.trunc(lamports))
  const whole = val / BigInt(LAMPORTS_PER_SOL)
  const frac = (val % BigInt(LAMPORTS_PER_SOL)).toString(10).padStart(9, '0').replace(/0+$/, '')
  return frac ? `${whole.toString(10)}.${frac.slice(0, 6)}` : `${whole.toString(10)}.0000`
}

export const fetchSolanaNativeBalance = async (params: {
  address: string
  endpoints?: readonly string[]
  timeoutMs?: number
}): Promise<FetchBalanceResult> => {
  const cleanAddress = params.address.trim()
  if (!isValidSolanaAddress(cleanAddress)) {
    throw new Error('Invalid Solana Base58 address')
  }
  const endpoints = [...(params.endpoints ?? DEFAULT_SOLANA_RPC_URLS)]
  const timeoutMs = params.timeoutMs ?? 8000
  const cd = checkEndpointsCooldown(endpoints)
  if (cd.allCoolingDown) {
    throw new Error(`HTTP 429 Rate limited: All Solana RPC endpoints in cooldown (${cd.secondsLeft}s)`)
  }
  const errors: string[] = []
  for (const url of endpoints) {
    if (isEndpointCoolingDown(url)) continue
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const start = performance.now()
    let status = 0
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [cleanAddress] }),
        signal: controller.signal,
      })
      status = res.status
      if (res.status === 429) {
        recordEndpoint429(url)
        errors.push(`${url}: HTTP 429`)
        continue
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = (await res.json()) as {
        result?: { context?: { slot?: number }; value?: number }
        error?: { message?: string }
      }
      if (json.error) throw new Error(json.error.message || 'Solana RPC error')
      const lamports = BigInt(json.result?.value ?? 0)
      const slot = Number(json.result?.context?.slot ?? 0)
      recordEndpointSuccess(url)
      return {
        rawWei: lamports.toString(10),
        formatted: formatLamportsToSol(lamports),
        symbol: 'SOL',
        rpcUrl: url,
        endpointUsed: url,
        blockNumber: slot,
        latencyMs: Math.round(performance.now() - start),
        fetchedAt: formatVietnamIsoTimestamp(),
      }
    } catch (err: unknown) {
      errors.push(`${url}: ${err instanceof Error ? err.message : 'failed'}`)
    } finally {
      clearTimeout(timer)
      recordRpcHttpRequest({
        url,
        httpMethod: 'POST',
        rpcMethods: ['getBalance'],
        batchSize: 1,
        status,
        latencyMs: Math.round(performance.now() - start),
      })
    }
  }
  throw new Error(`All Solana RPC endpoints failed: ${errors.join('; ')}`)
}
