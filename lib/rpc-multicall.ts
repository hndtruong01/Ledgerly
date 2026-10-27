// lib/rpc-multicall.ts — Multicall3 and ERC-20 token balance queries for EVM chains
import { decodeFunctionResult, encodeFunctionData, parseAbi } from 'viem'
import { normalizeChainSlug, getChainRegistryEntry } from '@/lib/chains/registry'
import {
  enqueueBalanceRequest,
  executeHardenedRpcCall,
  fetchNativeBalance,
  formatDecimalAmount,
  isPublicEvmAddress,
} from '@/lib/rpc'
import { MULTICALL3_ADDRESS } from '@/lib/token-metadata'
import type {
  AddressChainBalanceRow,
  ChainConfig,
  ChainRpcMap,
  Erc20TokenConfig,
  TokenBalanceEntry,
} from '@/types/wallet'

const ERC20_BALANCE_ABI = parseAbi(['function balanceOf(address owner) view returns (uint256)'])
const MULTICALL3_ABI = parseAbi([
  'struct Call3 { address target; bool allowFailure; bytes callData; }',
  'struct Result { bool success; bytes returnData; }',
  'function aggregate3(Call3[] calls) view returns (Result[] returnData)',
])

export const fetchErc20TokenBalance = async (params: {
  walletAddress: string
  token: Erc20TokenConfig
  rpcUrl?: string
  userRpcMap?: ChainRpcMap
  timeoutMs?: number
}): Promise<TokenBalanceEntry> => {
  const { token, walletAddress } = params
  try {
    const data = encodeFunctionData({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', args: [walletAddress.trim() as `0x${string}`] })
    const { resultHex } = await executeHardenedRpcCall({ chain: token.chain, method: 'eth_call', rpcParams: [{ to: token.contractAddress.trim(), data }, 'latest'], rpcUrl: params.rpcUrl, userRpcMap: params.userRpcMap, timeoutMs: params.timeoutMs })
    const raw = resultHex === '0x' ? BigInt(0) : decodeFunctionResult({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', data: resultHex as `0x${string}` })
    return { tokenId: token.id, symbol: token.symbol, contractAddress: token.contractAddress, formatted: formatDecimalAmount(raw, token.decimals), error: null }
  } catch (err: unknown) {
    return { tokenId: token.id, symbol: token.symbol, contractAddress: token.contractAddress, formatted: null, error: err instanceof Error ? err.message : 'Token query failed' }
  }
}

export const fetchMulticall3TokenBalances = async (params: {
  walletAddress: string
  chain: string
  tokens: Erc20TokenConfig[]
  rpcUrl?: string
  userRpcMap?: ChainRpcMap
  timeoutMs?: number
}): Promise<Record<string, { raw: string; formatted: string }>> => {
  const slug = normalizeChainSlug(params.chain), chainTokens = params.tokens.filter((t) => normalizeChainSlug(t.chain) === slug)
  if (chainTokens.length === 0 || !isPublicEvmAddress(params.walletAddress)) return {}
  const calls = chainTokens.map((t) => ({ target: t.contractAddress.trim() as `0x${string}`, allowFailure: true, callData: encodeFunctionData({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', args: [params.walletAddress.trim() as `0x${string}`] }) }))
  const callData = encodeFunctionData({ abi: MULTICALL3_ABI, functionName: 'aggregate3', args: [calls] })
  const { resultHex } = await executeHardenedRpcCall({ chain: slug, method: 'eth_call', rpcParams: [{ to: MULTICALL3_ADDRESS, data: callData }, 'latest'], rpcUrl: params.rpcUrl, userRpcMap: params.userRpcMap, timeoutMs: params.timeoutMs })
  const decoded = decodeFunctionResult({ abi: MULTICALL3_ABI, functionName: 'aggregate3', data: resultHex as `0x${string}` })
  const out: Record<string, { raw: string; formatted: string }> = {}
  chainTokens.forEach((tok, idx) => {
    const r = decoded[idx]
    if (r?.success && r.returnData && r.returnData !== '0x') {
      try {
        const b = decodeFunctionResult({ abi: ERC20_BALANCE_ABI, functionName: 'balanceOf', data: r.returnData })
        out[tok.symbol.toUpperCase()] = { raw: b.toString(10), formatted: formatDecimalAmount(b, tok.decimals) }
      } catch {
        out[tok.symbol.toUpperCase()] = { raw: '0', formatted: '0.0000' }
      }
    } else {
      out[tok.symbol.toUpperCase()] = { raw: '0', formatted: '0.0000' }
    }
  })
  return out
}

export const fetchErc20BalanceDetails = async (params: { walletAddress: string; token: Erc20TokenConfig; chain?: string }): Promise<{ raw: string; formatted: string }> => {
  const map = await fetchMulticall3TokenBalances({ walletAddress: params.walletAddress, chain: params.chain ?? params.token.chain, tokens: [params.token] })
  return map[params.token.symbol.toUpperCase()] ?? { raw: '0', formatted: '0.0000' }
}

export const fetchMultiAddressBalances = async (params: {
  targets: Array<{ id: string; label: string; address: string; chain?: string }>
  chains: string[]
  rpcUrls: ChainRpcMap
  customChains: ChainConfig[]
  tokens: Erc20TokenConfig[]
}): Promise<AddressChainBalanceRow[]> => {
  const tasks: Promise<AddressChainBalanceRow>[] = []
  for (const target of params.targets) {
    for (const rawKey of params.chains) {
      const chainKey = normalizeChainSlug(rawKey, undefined, target.address), cfg = getChainRegistryEntry(chainKey, params.customChains), rowKey = `${target.id}:${chainKey}`
      tasks.push(enqueueBalanceRequest(async (): Promise<AddressChainBalanceRow> => {
        try {
          const nativeRes = await fetchNativeBalance({ address: target.address, chain: chainKey, userRpcMap: params.rpcUrls, customChains: params.customChains, symbol: cfg.symbol })
          return { rowKey, targetId: target.id, label: target.label, address: target.address, chain: chainKey, nativeSymbol: cfg.symbol, nativeFormatted: nativeRes.formatted, tokenBalances: [], status: 'success', error: null, updatedAt: nativeRes.fetchedAt, endpointUsed: nativeRes.endpointUsed ?? null, blockNumber: nativeRes.blockNumber ?? null, latencyMs: nativeRes.latencyMs ?? null }
        } catch (err: unknown) {
          return { rowKey, targetId: target.id, label: target.label, address: target.address, chain: chainKey, nativeSymbol: cfg.symbol, nativeFormatted: null, tokenBalances: [], status: 'error', error: err instanceof Error ? err.message : 'Check failed', updatedAt: new Date().toISOString() }
        }
      }))
    }
  }
  return Promise.all(tasks)
}
