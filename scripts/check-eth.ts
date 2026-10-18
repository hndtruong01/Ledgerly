// scripts/check-eth.ts — End-to-end Ethereum mainnet balance verification for 0x0...dEaD

import { fetchNativeBalance, resolveChainConfig } from '../lib/rpc'

const DEAD_ADDRESS = '0x000000000000000000000000000000000000dEaD'

async function main(): Promise<void> {
  const chainMeta = resolveChainConfig('ethereum')
  const rpcUrl = chainMeta.defaultRpcUrl

  console.log('=== Ethereum Mainnet Native Balance Verification ===')
  console.log('Target Address:', DEAD_ADDRESS)
  console.log('Configured Ethereum RPC URL:', rpcUrl)

  // 1. Raw JSON-RPC requests using native fetch
  console.log('\n--- 1. Raw JSON-RPC Requests via fetch ---')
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

  // 2. High-level hardened fetchNativeBalance call
  console.log('\n--- 2. High-Level fetchNativeBalance Call ---')
  const balanceResult = await fetchNativeBalance({
    address: DEAD_ADDRESS,
    chain: 'ethereum',
  })

  console.log('fetchNativeBalance Result:', JSON.stringify(balanceResult, null, 2))

  console.log('\n--- Summary Outputs ---')
  console.log('eth_chainId:', rawChainId)
  console.log('eth_blockNumber:', blockNumber, `(${rawBlockHex})`)
  console.log('Wei Value:', rawWei)
  console.log('Formatted ETH Value:', balanceResult.formatted, balanceResult.symbol)
  console.log('Endpoint Used:', balanceResult.endpointUsed)
  console.log('Latency:', balanceResult.latencyMs, 'ms')
}

main().catch((err) => {
  console.error('Check failed:', err)
  process.exit(1)
})
