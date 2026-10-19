// scripts/check-eth.ts — End-to-end Ethereum mainnet native & ERC-20 token verification

import { decodeFunctionResult, encodeFunctionData, erc20Abi } from 'viem'
import {
  fetchNativeBalance,
  formatDecimalAmount,
  resolveChainConfig,
} from '../lib/rpc'

const DEAD_ADDRESS = '0x000000000000000000000000000000000000dEaD'
const TARGET_WHALE = '0x28C6c06298d514Db089934071355E5743bf21d60'

const TOKENS = [
  {
    name: 'USDT',
    address: '0xdAC17F958D2ee523a2206206994597C13D831ec7' as const,
  },
  {
    name: 'USDC',
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as const,
  },
]

async function main(): Promise<void> {
  const chainMeta = resolveChainConfig('ethereum')
  const rpcUrl = chainMeta.defaultRpcUrl

  console.log('=== 1. Ethereum Mainnet Native Balance Verification ===')
  console.log('Target Address:', DEAD_ADDRESS)
  console.log('Configured Ethereum RPC URL:', rpcUrl)

  const [chainIdRes, blockNumRes, balanceRes] = await Promise.all([
    fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    }).then((r) => r.json()),
    fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'eth_blockNumber', params: [] }),
    }).then((r) => r.json()),
    fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'eth_getBalance',
        params: [DEAD_ADDRESS, 'latest'],
      }),
    }).then((r) => r.json()),
  ])

  console.log('Raw eth_chainId Response:', JSON.stringify(chainIdRes))
  console.log('Raw eth_blockNumber Response:', JSON.stringify(blockNumRes))
  console.log('Raw eth_getBalance Response:', JSON.stringify(balanceRes))

  const rawChainId: string = chainIdRes.result ?? 'unknown'
  const rawBlockHex: string = blockNumRes.result ?? '0x0'
  const rawBalanceHex: string = balanceRes.result ?? '0x0'

  const blockNumber = Number(BigInt(rawBlockHex))
  const rawWei = BigInt(rawBalanceHex).toString(10)

  const balanceResult = await fetchNativeBalance({
    address: DEAD_ADDRESS,
    chain: 'ethereum',
  })

  console.log('eth_chainId:', rawChainId)
  console.log('eth_blockNumber:', blockNumber, `(${rawBlockHex})`)
  console.log('Wei Value:', rawWei)
  console.log('Formatted ETH Value:', balanceResult.formatted, balanceResult.symbol)
  console.log('Endpoint Used:', balanceResult.endpointUsed)
  console.log('Latency:', balanceResult.latencyMs, 'ms')

  console.log('\n=== 2. ERC-20 Reads on Ethereum Mainnet ===')
  console.log('Target Wallet Address:', TARGET_WHALE)

  for (const token of TOKENS) {
    console.log(`\n--- Inspecting ${token.name} (${token.address}) ---`)

    const balData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [TARGET_WHALE],
    })
    const decData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'decimals',
    })
    const symData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'symbol',
    })

    const [rawBal, rawDec, rawSym] = await Promise.all([
      fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 10,
          method: 'eth_call',
          params: [{ to: token.address, data: balData }, 'latest'],
        }),
      }).then((r) => r.json()),
      fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 11,
          method: 'eth_call',
          params: [{ to: token.address, data: decData }, 'latest'],
        }),
      }).then((r) => r.json()),
      fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 12,
          method: 'eth_call',
          params: [{ to: token.address, data: symData }, 'latest'],
        }),
      }).then((r) => r.json()),
    ])

    console.log('Raw balanceOf hex response:', rawBal.result)
    console.log('Raw decimals hex response:', rawDec.result)
    console.log('Raw symbol hex response:', rawSym.result)

    const balanceInt: bigint = decodeFunctionResult({
      abi: erc20Abi,
      functionName: 'balanceOf',
      data: rawBal.result as `0x${string}`,
    })
    const decimalsInt: number = Number(
      decodeFunctionResult({
        abi: erc20Abi,
        functionName: 'decimals',
        data: rawDec.result as `0x${string}`,
      })
    )
    const symbolStr: string = decodeFunctionResult({
      abi: erc20Abi,
      functionName: 'symbol',
      data: rawSym.result as `0x${string}`,
    })

    const formattedAmount = formatDecimalAmount(balanceInt, decimalsInt)

    console.log('Integer Balance Value (base units):', balanceInt.toString(10))
    console.log('Decimals Integer:', decimalsInt)
    console.log('Decoded Symbol:', symbolStr)
    console.log('Formatted Amount:', formattedAmount, symbolStr)
  }
}

main().catch((err) => {
  console.error('Check failed:', err)
  process.exit(1)
})
