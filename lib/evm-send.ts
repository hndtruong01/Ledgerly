// lib/evm-send.ts — Local EVM transaction gas estimation, signing, hardened RPC broadcast, and per-tx limit

import { encodeFunctionData, formatUnits, parseAbi, parseUnits, type Hex } from 'viem'
import { mnemonicToAccount, privateKeyToAccount } from 'viem/accounts'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { executeHardenedRpcCall } from '@/lib/rpc'
import type { ChainConfig, ChainRpcMap, WalletType } from '@/types/wallet'

export const PER_TX_LIMIT_STORAGE_KEY = 'ledgerly.per_tx_limit_native'

const ERC20_TRANSFER_ABI = parseAbi(['function transfer(address to, uint256 amount) returns (bool)'])

export interface EvmSendEstimate {
  gasLimit: string
  gasPriceWei: string
  gasPriceGwei: string
  estimatedFeeNative: string
  nativeSymbol: string
  chainName: string
}

export interface EvmBroadcastResult {
  txHash: string
  explorerUrl: string
  endpointUsed: string
  status: 'pending' | 'confirmed' | 'reverted'
}

export const getPerTransactionLimit = (fallback = 10): number => {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(PER_TX_LIMIT_STORAGE_KEY)
    const parsed = raw ? parseFloat(raw) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
  } catch {
    return fallback
  }
}

export const setPerTransactionLimit = (limit: number): void => {
  if (typeof window === 'undefined' || !Number.isFinite(limit) || limit <= 0) return
  try {
    window.localStorage.setItem(PER_TX_LIMIT_STORAGE_KEY, String(limit))
  } catch {}
}

export const verifyLoginPasswordClient = async (password: string): Promise<boolean> => {
  const clean = password.trim()
  if (!clean) return false
  const res = await fetch('/api/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ password: clean }),
  })
  if (!res.ok) return false
  const json = (await res.json()) as { ok?: boolean; verified?: boolean }
  return Boolean(json.ok && json.verified)
}

const deriveAccountFromSecret = (secret: string, walletType: WalletType, derivationPath?: string) => {
  const clean = secret.trim()
  if (walletType === 'key' || /^0x?[0-9a-fA-F]{64}$/.test(clean)) {
    return privateKeyToAccount((clean.startsWith('0x') ? clean : `0x${clean}`) as Hex)
  }
  const idxMatch = derivationPath?.match(/\/(\d+)$/)
  return mnemonicToAccount(clean, { addressIndex: idxMatch ? Number(idxMatch[1]) : 0 })
}

export const estimateEvmSendGas = async (params: {
  fromAddress: string
  toAddress: string
  chain: string
  assetType: 'native' | 'token'
  tokenAddress?: string
  tokenDecimals?: number
  amount: string
  rpcUrls?: ChainRpcMap
  customChains?: ChainConfig[]
}): Promise<EvmSendEstimate> => {
  const slug = normalizeChainSlug(params.chain)
  const meta = getChainRegistryEntry(slug, params.customChains)
  const isToken = params.assetType === 'token' && Boolean(params.tokenAddress)
  const decimals = isToken ? (params.tokenDecimals ?? 18) : (meta.decimals ?? 18)
  const rawAmount = parseUnits(params.amount.trim() || '0', decimals)

  const txTo = isToken ? (params.tokenAddress!.trim() as Hex) : (params.toAddress.trim() as Hex)
  const txData: Hex = isToken
    ? encodeFunctionData({ abi: ERC20_TRANSFER_ABI, functionName: 'transfer', args: [params.toAddress.trim() as Hex, rawAmount] })
    : '0x'
  const txValueHex = isToken ? '0x0' : `0x${rawAmount.toString(16)}`

  const [gasPriceRes, gasEstRes] = await Promise.all([
    executeHardenedRpcCall({ chain: slug, method: 'eth_gasPrice', rpcParams: [], userRpcMap: params.rpcUrls }),
    executeHardenedRpcCall({
      chain: slug,
      method: 'eth_estimateGas',
      rpcParams: [{ from: params.fromAddress.trim(), to: txTo, value: txValueHex, data: txData }],
      userRpcMap: params.rpcUrls,
    }).catch(() => ({ resultHex: isToken ? '0xfde8' : '0x5208' })),
  ])

  const gasPriceWei = BigInt(gasPriceRes.resultHex || '0x3b9aca00')
  const gasLimit = BigInt(gasEstRes.resultHex || (isToken ? '0xfde8' : '0x5208'))
  const feeWei = gasPriceWei * gasLimit

  return {
    gasLimit: gasLimit.toString(10),
    gasPriceWei: gasPriceWei.toString(10),
    gasPriceGwei: Number(formatUnits(gasPriceWei, 9)).toFixed(2),
    estimatedFeeNative: Number(formatUnits(feeWei, 18)).toFixed(6),
    nativeSymbol: meta.symbol,
    chainName: meta.name,
  }
}

export const signAndBroadcastEvmTransfer = async (params: {
  secret: string
  walletType: WalletType
  derivationPath?: string
  chain: string
  toAddress: string
  assetType: 'native' | 'token'
  tokenAddress?: string
  tokenDecimals?: number
  amount: string
  rpcUrls?: ChainRpcMap
  customChains?: ChainConfig[]
}): Promise<EvmBroadcastResult> => {
  const slug = normalizeChainSlug(params.chain)
  const meta = getChainRegistryEntry(slug, params.customChains)
  const account = deriveAccountFromSecret(params.secret, params.walletType, params.derivationPath)
  const isToken = params.assetType === 'token' && Boolean(params.tokenAddress)
  const decimals = isToken ? (params.tokenDecimals ?? 18) : (meta.decimals ?? 18)
  const rawAmount = parseUnits(params.amount.trim() || '0', decimals)

  const txTo = isToken ? (params.tokenAddress!.trim() as Hex) : (params.toAddress.trim() as Hex)
  const txData: Hex = isToken
    ? encodeFunctionData({ abi: ERC20_TRANSFER_ABI, functionName: 'transfer', args: [params.toAddress.trim() as Hex, rawAmount] })
    : '0x'
  const txValue = isToken ? BigInt(0) : rawAmount

  const [nonceRes, gasPriceRes, gasEstRes] = await Promise.all([
    executeHardenedRpcCall({ chain: slug, method: 'eth_getTransactionCount', rpcParams: [account.address, 'pending'], userRpcMap: params.rpcUrls }),
    executeHardenedRpcCall({ chain: slug, method: 'eth_gasPrice', rpcParams: [], userRpcMap: params.rpcUrls }),
    executeHardenedRpcCall({
      chain: slug,
      method: 'eth_estimateGas',
      rpcParams: [{ from: account.address, to: txTo, value: `0x${txValue.toString(16)}`, data: txData }],
      userRpcMap: params.rpcUrls,
    }).catch(() => ({ resultHex: isToken ? '0xfde8' : '0x5208' })),
  ])

  const signedTx = await account.signTransaction({
    chainId: meta.chainId,
    to: txTo,
    data: txData,
    value: txValue,
    nonce: Number(BigInt(nonceRes.resultHex)),
    gas: BigInt(gasEstRes.resultHex || (isToken ? '0xfde8' : '0x5208')),
    gasPrice: BigInt(gasPriceRes.resultHex || '0x3b9aca00'),
  })

  const broadcast = await executeHardenedRpcCall({
    chain: slug,
    method: 'eth_sendRawTransaction',
    rpcParams: [signedTx],
    userRpcMap: params.rpcUrls,
  })

  return {
    txHash: broadcast.resultHex,
    explorerUrl: `${meta.explorerUrl.replace(/\/$/, '')}/tx/${broadcast.resultHex}`,
    endpointUsed: broadcast.endpointUsed,
    status: 'pending',
  }
}

export const checkEvmTransactionReceiptStatus = async (params: {
  chain: string
  txHash: string
  rpcUrls?: ChainRpcMap
}): Promise<'pending' | 'confirmed' | 'reverted'> => {
  try {
    const { resultHex } = await executeHardenedRpcCall({
      chain: params.chain,
      method: 'eth_getTransactionReceipt',
      rpcParams: [params.txHash],
      userRpcMap: params.rpcUrls,
    })
    if (!resultHex || resultHex === '0x0' || resultHex === 'null') return 'pending'
    const parsed = JSON.parse(resultHex) as { status?: string }
    if (parsed.status === '0x1') return 'confirmed'
    if (parsed.status === '0x0') return 'reverted'
    return 'confirmed'
  } catch {
    return 'pending'
  }
}
