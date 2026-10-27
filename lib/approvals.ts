// lib/approvals.ts — ERC-20 token allowance discovery via Etherscan proxy / RPC logs and local approve(spender, 0) revocation

import { decodeFunctionResult, encodeFunctionData, formatUnits, pad, parseAbi, type Hex } from 'viem'
import { mnemonicToAccount, privateKeyToAccount } from 'viem/accounts'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { executeHardenedRpcCall, formatDecimalAmount, getEffectiveChainTokens } from '@/lib/rpc'
import type { ChainConfig, ChainRpcMap, Erc20TokenConfig, WalletType } from '@/types/wallet'

export const APPROVAL_EVENT_TOPIC0 = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925'
export const UNLIMITED_ALLOWANCE_THRESHOLD = BigInt(1) << BigInt(200)

export const COMMON_DEX_SPENDERS: Array<{ address: string; label: string }> = [
  { address: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45', label: 'Uniswap SwapRouter02' },
  { address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD', label: 'Uniswap Universal Router' },
  { address: '0x1111111254EEB25477B68fb85Ed929f73A960582', label: '1inch Aggregation Router V5' },
  { address: '0xDef1C0ded9bec7F1a1670819833240f027b25EfF', label: '0x Exchange Proxy' },
]

const ERC20_ALLOWANCE_ABI = parseAbi([
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
])

export interface TokenAllowanceItem {
  id: string; tokenAddress: string; tokenSymbol: string; tokenDecimals: number
  spenderAddress: string; spenderLabel: string; rawAllowance: string; formattedAllowance: string
  isUnlimited: boolean; lastUsedTime: string | null; explorerUrl: string
}

export interface RevokeFeeEstimate {
  gasLimit: string; gasPriceWei: string; estimatedFeeNative: string; nativeSymbol: string
}

const deriveEvmAccount = (secret: string, walletType: WalletType, derivationPath?: string) => {
  const clean = secret.trim()
  if (walletType === 'key' || /^0x?[0-9a-fA-F]{64}$/.test(clean)) {
    return privateKeyToAccount((clean.startsWith('0x') ? clean : `0x${clean}`) as Hex)
  }
  const idxMatch = derivationPath?.match(/\/(\d+)$/)
  return mnemonicToAccount(clean, { addressIndex: idxMatch ? Number(idxMatch[1]) : 0 })
}

export const fetchWalletTokenApprovals = async (params: {
  walletAddress: string; chain: string; tokens: Erc20TokenConfig[]; rpcUrls?: ChainRpcMap; customChains?: ChainConfig[]
}): Promise<TokenAllowanceItem[]> => {
  const slug = normalizeChainSlug(params.chain), meta = getChainRegistryEntry(slug, params.customChains)
  const owner = params.walletAddress.trim(), ownerTopic = pad(owner as Hex, { size: 32 }).toLowerCase()
  const tokenMap = new Map<string, Erc20TokenConfig>(getEffectiveChainTokens(slug, params.tokens).map((t) => [t.contractAddress.toLowerCase(), t]))
  const pairMap = new Map<string, { tokenAddress: string; spenderAddress: string; lastUsedTime: string | null }>()

  try {
    const expRes = await fetch(`/api/explorer?action=tokentx&chain=${encodeURIComponent(slug)}&address=${encodeURIComponent(owner)}&page=1&offset=50`)
    if (expRes.ok) {
      const expJson = (await expRes.json()) as { result?: Array<{ contractAddress?: string; tokenSymbol?: string; tokenDecimal?: string }> }
      for (const tx of Array.isArray(expJson.result) ? expJson.result : []) {
        const cAddr = (tx.contractAddress ?? '').trim().toLowerCase()
        if (/^0x[0-9a-f]{40}$/.test(cAddr) && !tokenMap.has(cAddr)) {
          tokenMap.set(cAddr, { id: `disc-${cAddr.slice(0, 8)}`, chain: slug, contractAddress: cAddr, symbol: tx.tokenSymbol || 'ERC20', name: tx.tokenSymbol || 'ERC20 Token', decimals: Number(tx.tokenDecimal) || 18 })
        }
      }
    }
  } catch {}

  try {
    const { blockNumber } = await executeHardenedRpcCall({ chain: slug, method: 'eth_blockNumber', rpcParams: [], userRpcMap: params.rpcUrls })
    const fromBlockHex = `0x${Math.max(0, blockNumber - 9500).toString(16)}`
    const { resultHex } = await executeHardenedRpcCall({ chain: slug, method: 'eth_getLogs', rpcParams: [{ fromBlock: fromBlockHex, toBlock: 'latest', topics: [APPROVAL_EVENT_TOPIC0, ownerTopic] }], userRpcMap: params.rpcUrls })
    const logs = JSON.parse(resultHex) as Array<{ address?: string; topics?: string[] }>
    for (const lg of Array.isArray(logs) ? logs : []) {
      const tokAddr = (lg.address ?? '').toLowerCase(), spenderTopic = lg.topics?.[2] ?? ''
      if (/^0x[0-9a-f]{40}$/.test(tokAddr) && spenderTopic.length === 66) {
        const spenderAddr = `0x${spenderTopic.slice(26)}`.toLowerCase()
        pairMap.set(`${tokAddr}:${spenderAddr}`, { tokenAddress: tokAddr, spenderAddress: spenderAddr, lastUsedTime: new Date().toISOString() })
      }
    }
  } catch {}

  for (const tok of tokenMap.values()) {
    for (const sp of COMMON_DEX_SPENDERS) {
      const k = `${tok.contractAddress.toLowerCase()}:${sp.address.toLowerCase()}`
      if (!pairMap.has(k)) pairMap.set(k, { tokenAddress: tok.contractAddress.toLowerCase(), spenderAddress: sp.address, lastUsedTime: null })
    }
  }

  const results: TokenAllowanceItem[] = []
  for (const pair of pairMap.values()) {
    const tok = tokenMap.get(pair.tokenAddress.toLowerCase()) ?? { id: pair.tokenAddress, chain: slug, contractAddress: pair.tokenAddress, symbol: 'ERC20', name: 'ERC20 Token', decimals: 18 }
    try {
      const data = encodeFunctionData({ abi: ERC20_ALLOWANCE_ABI, functionName: 'allowance', args: [owner as Hex, pair.spenderAddress as Hex] })
      const { resultHex } = await executeHardenedRpcCall({ chain: slug, method: 'eth_call', rpcParams: [{ to: tok.contractAddress, data }, 'latest'], userRpcMap: params.rpcUrls })
      const raw = resultHex && resultHex !== '0x' ? decodeFunctionResult({ abi: ERC20_ALLOWANCE_ABI, functionName: 'allowance', data: resultHex as Hex }) : BigInt(0)
      if (raw > BigInt(0)) {
        const knownSpender = COMMON_DEX_SPENDERS.find((s) => s.address.toLowerCase() === pair.spenderAddress.toLowerCase())
        const isUnlimited = raw >= UNLIMITED_ALLOWANCE_THRESHOLD
        results.push({
          id: `${tok.contractAddress}:${pair.spenderAddress}`, tokenAddress: tok.contractAddress, tokenSymbol: tok.symbol, tokenDecimals: tok.decimals,
          spenderAddress: pair.spenderAddress, spenderLabel: knownSpender?.label ?? 'Contract Spender', rawAllowance: raw.toString(10),
          formattedAllowance: isUnlimited ? 'Unlimited (MAX_UINT256)' : formatDecimalAmount(raw, tok.decimals),
          isUnlimited, lastUsedTime: pair.lastUsedTime, explorerUrl: `${meta.explorerUrl.replace(/\/$/, '')}/address/${pair.spenderAddress}`,
        })
      }
    } catch {}
  }
  return results
}

export const estimateRevokeApprovalFee = async (params: {
  walletAddress: string; tokenAddress: string; spenderAddress: string; chain: string; rpcUrls?: ChainRpcMap; customChains?: ChainConfig[]
}): Promise<RevokeFeeEstimate> => {
  const slug = normalizeChainSlug(params.chain), meta = getChainRegistryEntry(slug, params.customChains)
  const data = encodeFunctionData({ abi: ERC20_ALLOWANCE_ABI, functionName: 'approve', args: [params.spenderAddress as Hex, BigInt(0)] })
  const [gasPriceRes, gasEstRes] = await Promise.all([
    executeHardenedRpcCall({ chain: slug, method: 'eth_gasPrice', rpcParams: [], userRpcMap: params.rpcUrls }),
    executeHardenedRpcCall({ chain: slug, method: 'eth_estimateGas', rpcParams: [{ from: params.walletAddress, to: params.tokenAddress, data }], userRpcMap: params.rpcUrls }).catch(() => ({ resultHex: '0xd6d8' })),
  ])
  const gasPriceWei = BigInt(gasPriceRes.resultHex || '0x3b9aca00'), gasLimit = BigInt(gasEstRes.resultHex || '0xd6d8')
  return { gasLimit: gasLimit.toString(10), gasPriceWei: gasPriceWei.toString(10), estimatedFeeNative: Number(formatUnits(gasPriceWei * gasLimit, 18)).toFixed(6), nativeSymbol: meta.symbol }
}

export const signAndBroadcastRevokeApproval = async (params: {
  secret: string; walletType: WalletType; derivationPath?: string; chain: string; tokenAddress: string; spenderAddress: string; rpcUrls?: ChainRpcMap; customChains?: ChainConfig[]
}): Promise<{ txHash: string; explorerUrl: string; endpointUsed: string }> => {
  const slug = normalizeChainSlug(params.chain), meta = getChainRegistryEntry(slug, params.customChains)
  const account = deriveEvmAccount(params.secret, params.walletType, params.derivationPath)
  const data = encodeFunctionData({ abi: ERC20_ALLOWANCE_ABI, functionName: 'approve', args: [params.spenderAddress as Hex, BigInt(0)] })
  const [nonceRes, gasPriceRes, gasEstRes] = await Promise.all([
    executeHardenedRpcCall({ chain: slug, method: 'eth_getTransactionCount', rpcParams: [account.address, 'pending'], userRpcMap: params.rpcUrls }),
    executeHardenedRpcCall({ chain: slug, method: 'eth_gasPrice', rpcParams: [], userRpcMap: params.rpcUrls }),
    executeHardenedRpcCall({ chain: slug, method: 'eth_estimateGas', rpcParams: [{ from: account.address, to: params.tokenAddress, data }], userRpcMap: params.rpcUrls }).catch(() => ({ resultHex: '0xd6d8' })),
  ])
  const signedTx = await account.signTransaction({
    chainId: meta.chainId, to: params.tokenAddress as Hex, data, value: BigInt(0),
    nonce: Number(BigInt(nonceRes.resultHex)), gas: BigInt(gasEstRes.resultHex || '0xd6d8'), gasPrice: BigInt(gasPriceRes.resultHex || '0x3b9aca00'),
  })
  const broadcast = await executeHardenedRpcCall({ chain: slug, method: 'eth_sendRawTransaction', rpcParams: [signedTx], userRpcMap: params.rpcUrls })
  return { txHash: broadcast.resultHex, explorerUrl: `${meta.explorerUrl.replace(/\/$/, '')}/tx/${broadcast.resultHex}`, endpointUsed: broadcast.endpointUsed }
}
