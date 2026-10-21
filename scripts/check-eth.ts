// scripts/check-eth.ts — Test candidate Ethereum mainnet RPC endpoints and print stored URL list

import { decodeFunctionResult, encodeFunctionData, erc20Abi, formatEther } from 'viem'
import { formatDecimalAmount, mergeRpcUrlsWithDefaults } from '../lib/rpc'

const DEAD_ADDRESS = '0x000000000000000000000000000000000000dEaD'
const TARGET_WHALE = '0x28C6c06298d514Db089934071355E5743bf21d60'
const USDT_ADDR = '0xdAC17F958D2ee523a2206206994597C13D831ec7' as const
const USDC_ADDR = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as const

const CANDIDATE_ENDPOINTS = [
  'https://ethereum-rpc.publicnode.com',
  'https://eth.drpc.org',
  'https://rpc.flashbots.net',
  'https://eth.merkle.io',
  'https://endpoints.omniatech.io/v1/eth/mainnet/public',
  'https://1rpc.io/eth',
  'https://cloudflare-eth.com',
  'https://eth.llamarpc.com',
]

async function rpcPost(url: string, method: string, params: unknown[]): Promise<{ status: number; result?: string; error?: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: controller.signal,
    })
    if (!res.ok) {
      return { status: res.status, error: `HTTP ${res.status}` }
    }
    const text = await res.text()
    try {
      const json = JSON.parse(text) as { result?: unknown; error?: { message?: string } }
      if (json.error) {
        return { status: res.status, error: json.error.message ?? 'JSON-RPC error' }
      }
      if (typeof json.result !== 'string' || !/^0x[0-9a-fA-F]+$/.test(json.result)) {
        return { status: res.status, error: `Invalid hex result (${JSON.stringify(json.result).slice(0, 60)})` }
      }
      return { status: res.status, result: json.result }
    } catch {
      return { status: res.status, error: 'Non-JSON response' }
    }
  } catch (err: unknown) {
    return { status: 0, error: err instanceof Error ? err.message : 'Network error' }
  } finally {
    clearTimeout(timer)
  }
}

async function testEndpoint(url: string): Promise<boolean> {
  const start = Date.now()
  console.log(`\n------------------------------------------------------------`)
  console.log(`Endpoint: ${url}`)
  const chainIdRes = await rpcPost(url, 'eth_chainId', [])
  if (!chainIdRes.result || chainIdRes.result.toLowerCase() !== '0x1') {
    console.log(`Status: FAILED (eth_chainId: ${chainIdRes.error ?? chainIdRes.result ?? 'none'})`)
    return false
  }

  const [blockRes, balRes] = await Promise.all([
    rpcPost(url, 'eth_blockNumber', []),
    rpcPost(url, 'eth_getBalance', [DEAD_ADDRESS, 'latest']),
  ])

  if (!blockRes.result || !balRes.result) {
    console.log(`Status: FAILED (block/balance: ${blockRes.error ?? balRes.error ?? 'missing'})`)
    return false
  }

  const callData = encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [TARGET_WHALE] })
  const [usdtRes, usdcRes] = await Promise.all([
    rpcPost(url, 'eth_call', [{ to: USDT_ADDR, data: callData }, 'latest']),
    rpcPost(url, 'eth_call', [{ to: USDC_ADDR, data: callData }, 'latest']),
  ])

  if (!usdtRes.result || !usdcRes.result) {
    console.log(`Status: FAILED (ERC-20 eth_call: ${usdtRes.error ?? usdcRes.error ?? 'missing'})`)
    return false
  }

  try {
    const blockNum = Number(BigInt(blockRes.result))
    const ethVal = formatEther(BigInt(balRes.result))
    const usdtVal = formatDecimalAmount(
      decodeFunctionResult({ abi: erc20Abi, functionName: 'balanceOf', data: usdtRes.result as `0x${string}` }),
      6
    )
    const usdcVal = formatDecimalAmount(
      decodeFunctionResult({ abi: erc20Abi, functionName: 'balanceOf', data: usdcRes.result as `0x${string}` }),
      6
    )
    const latency = Date.now() - start

    console.log(`Status: OK (${latency} ms)`)
    console.log(`  eth_chainId:     ${chainIdRes.result}`)
    console.log(`  eth_blockNumber: ${blockNum} (${blockRes.result})`)
    console.log(`  dEaD ETH:        ${ethVal} ETH`)
    console.log(`  Whale USDT:      ${usdtVal} USDT`)
    console.log(`  Whale USDC:      ${usdcVal} USDC`)
    return true
  } catch (err: unknown) {
    console.log(`Status: FAILED (Decode error: ${err instanceof Error ? err.message : 'unknown'})`)
    return false
  }
}

async function main(): Promise<void> {
  console.log('=== Testing Candidate Ethereum Mainnet Endpoints ===')
  const kept: string[] = []
  for (const url of CANDIDATE_ENDPOINTS) {
    const ok = await testEndpoint(url)
    if (ok) kept.push(url)
  }
  console.log(`\n============================================================`)
  console.log(`Verified & Kept Endpoints (${kept.length}/${CANDIDATE_ENDPOINTS.length}):`)
  for (const u of kept) {
    console.log(`  - ${u}`)
  }

  console.log(`\n============================================================`)
  console.log(`Stored URL List (Merged on load with defaults):`)
  const storedList = mergeRpcUrlsWithDefaults('ethereum')
  for (const u of storedList) {
    console.log(`  - ${u}`)
  }
}

main().catch((err) => {
  console.error('Check failed:', err)
  process.exit(1)
})
