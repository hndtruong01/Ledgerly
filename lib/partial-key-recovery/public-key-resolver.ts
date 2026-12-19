// lib/partial-key-recovery/public-key-resolver.ts — Parse compressed/uncompressed public keys & recover public points from Ethereum tx hashes via ecrecover
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak256, recoverPublicKey, serializeTransaction, type TransactionSerializable } from 'viem'
import { BASE_POINT } from './kangaroo-math'

export interface ParsedPublicKeyInfo {
  readonly point: typeof BASE_POINT
  readonly uncompressedHex: `0x${string}`
  readonly compressedHex: string
  readonly x: bigint
  readonly y: bigint
  readonly evmAddress: string
}

interface RpcTxResult {
  readonly type?: string
  readonly chainId?: string
  readonly nonce?: string
  readonly to?: string | null
  readonly value?: string
  readonly input?: string
  readonly gas?: string
  readonly gasPrice?: string
  readonly maxFeePerGas?: string
  readonly maxPriorityFeePerGas?: string
  readonly accessList?: readonly { readonly address: string; readonly storageKeys: readonly string[] }[]
  readonly from?: string
  readonly r?: string
  readonly s?: string
  readonly v?: string
  readonly yParity?: string
}

const PUBLIC_ETH_RPCS: readonly string[] = [
  'https://cloudflare-eth.com',
  'https://eth.llamarpc.com',
  'https://rpc.ankr.com/eth',
]

const isHexStr = (val: string | undefined): val is `0x${string}` =>
  typeof val === 'string' && /^0x[0-9a-fA-F]*$/.test(val)

const parseOptionalBigInt = (val: string | undefined): bigint | undefined =>
  val !== undefined ? BigInt(val) : undefined

const parseOptionalNum = (val: string | undefined): number | undefined =>
  val !== undefined ? Number(BigInt(val)) : undefined

export const parseSecp256k1PublicKey = (input: string): ParsedPublicKeyInfo => {
  const clean = input.trim().toLowerCase().replace(/^0x/, '')
  let normalized = clean
  if (clean.length === 128) normalized = `04${clean}`
  if (!/^(02|03)[0-9a-f]{64}$/.test(normalized) && !/^04[0-9a-f]{128}$/.test(normalized)) {
    throw new Error('Public key must be 33-byte compressed (02/03...) or 65-byte uncompressed (04...)')
  }

  const point = secp256k1.ProjectivePoint.fromHex(normalized)
  const aff = point.toAffine()
  const uncompBody = `${aff.x.toString(16).padStart(64, '0')}${aff.y.toString(16).padStart(64, '0')}`
  const uncompressedHex: `0x${string}` = `0x04${uncompBody}`
  const compressedHex = point.toHex(true)
  const addrHash = keccak256(`0x${uncompBody}` as `0x${string}`)
  const evmAddress = `0x${addrHash.slice(-40)}`.toLowerCase()

  return { point, uncompressedHex, compressedHex, x: aff.x, y: aff.y, evmAddress }
}

const buildUnsignedTx = (tx: RpcTxResult): TransactionSerializable => {
  const typeHex = (tx.type ?? '0x0').toLowerCase()
  const toAddr = tx.to && isHexStr(tx.to) ? tx.to : undefined
  const dataHex = isHexStr(tx.input) ? tx.input : undefined
  const nonce = parseOptionalNum(tx.nonce) ?? 0
  const gas = parseOptionalBigInt(tx.gas)
  const value = parseOptionalBigInt(tx.value)
  const chainId = parseOptionalNum(tx.chainId)
  const accessList = tx.accessList?.map((a) => ({
    address: a.address as `0x${string}`,
    storageKeys: a.storageKeys.filter(isHexStr),
  }))

  if (typeHex === '0x2') {
    return {
      type: 'eip1559',
      chainId: chainId ?? 1,
      nonce,
      to: toAddr,
      value,
      data: dataHex,
      gas,
      maxFeePerGas: parseOptionalBigInt(tx.maxFeePerGas),
      maxPriorityFeePerGas: parseOptionalBigInt(tx.maxPriorityFeePerGas),
      ...(accessList ? { accessList } : {}),
    }
  }
  if (typeHex === '0x1') {
    return {
      type: 'eip2930',
      chainId: chainId ?? 1,
      nonce,
      to: toAddr,
      value,
      data: dataHex,
      gas,
      gasPrice: parseOptionalBigInt(tx.gasPrice),
      ...(accessList ? { accessList } : {}),
    }
  }
  return {
    type: 'legacy',
    ...(chainId !== undefined ? { chainId } : {}),
    nonce,
    to: toAddr,
    value,
    data: dataHex,
    gas,
    gasPrice: parseOptionalBigInt(tx.gasPrice),
  }
}

export const recoverPublicKeyFromRpcTx = async (tx: RpcTxResult): Promise<ParsedPublicKeyInfo> => {
  if (!tx.r || !tx.s || !isHexStr(tx.r) || !isHexStr(tx.s)) {
    throw new Error('Transaction is missing signature parameters (r, s)')
  }
  const unsigned = serializeTransaction(buildUnsignedTx(tx))
  const hash = keccak256(unsigned)
  const vNum = Number(tx.v ?? '0x0')
  const yParity = tx.yParity !== undefined
    ? Number(tx.yParity)
    : (vNum === 0 || vNum === 1 ? vNum : vNum % 2 === 0 ? 1 : 0)
  const recoveredHex = await recoverPublicKey({ hash, signature: { r: tx.r, s: tx.s, yParity } })
  const parsed = parseSecp256k1PublicKey(recoveredHex)

  if (tx.from && parsed.evmAddress.toLowerCase() !== tx.from.toLowerCase()) {
    throw new Error(`Recovered address ${parsed.evmAddress} does not match transaction sender ${tx.from}`)
  }
  return parsed
}

export const resolvePublicKeyFromTxHash = async (
  txHash: string,
  customRpcUrl?: string,
): Promise<ParsedPublicKeyInfo> => {
  const clean = txHash.trim()
  if (!/^0x[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error('Transaction hash must be a 66-character hex string starting with 0x')
  }

  const rpcList = customRpcUrl ? [customRpcUrl, ...PUBLIC_ETH_RPCS] : PUBLIC_ETH_RPCS
  let lastErr: Error | null = null

  for (const rpc of rpcList) {
    try {
      const resp = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_getTransactionByHash', params: [clean], id: 1 }),
      })
      if (!resp.ok) continue
      const data = (await resp.json()) as { result?: RpcTxResult; error?: { message: string } }
      if (data.error) throw new Error(data.error.message)
      if (!data.result) continue
      return await recoverPublicKeyFromRpcTx(data.result)
    } catch (err: unknown) {
      lastErr = err instanceof Error ? err : new Error('RPC query failed')
    }
  }

  throw lastErr ?? new Error(`Could not fetch transaction ${clean} from public Ethereum RPCs`)
}
