// scripts/verify-evm-rpcs.ts — Live verification of >=3 public RPC endpoints per seeded EVM chain via eth_chainId and eth_blockNumber

interface CandidateChain {
  id: string
  name: string
  expectedChainId: number
  candidates: string[]
}

const CANDIDATE_CHAINS: CandidateChain[] = [
  {
    id: 'ethereum',
    name: 'Ethereum',
    expectedChainId: 1,
    candidates: [
      'https://ethereum-rpc.publicnode.com',
      'https://eth.drpc.org',
      'https://1rpc.io/eth',
      'https://rpc.mevblocker.io',
      'https://eth-mainnet.public.blastapi.io',
    ],
  },
  {
    id: 'bnb',
    name: 'BNB Chain',
    expectedChainId: 56,
    candidates: [
      'https://bsc-dataseed.binance.org',
      'https://bsc-rpc.publicnode.com',
      'https://bsc.drpc.org',
      'https://1rpc.io/bnb',
      'https://bsc-dataseed1.defibit.io',
    ],
  },
  {
    id: 'polygon',
    name: 'Polygon',
    expectedChainId: 137,
    candidates: [
      'https://polygon-bor-rpc.publicnode.com',
      'https://polygon.drpc.org',
      'https://1rpc.io/matic',
      'https://polygon-rpc.com',
    ],
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum One',
    expectedChainId: 42161,
    candidates: [
      'https://arb1.arbitrum.io/rpc',
      'https://arbitrum-one-rpc.publicnode.com',
      'https://arbitrum.drpc.org',
      'https://1rpc.io/arb',
    ],
  },
  {
    id: 'base',
    name: 'Base',
    expectedChainId: 8453,
    candidates: [
      'https://mainnet.base.org',
      'https://base-rpc.publicnode.com',
      'https://base.drpc.org',
      'https://1rpc.io/base',
    ],
  },
  {
    id: 'optimism',
    name: 'Optimism',
    expectedChainId: 10,
    candidates: [
      'https://mainnet.optimism.io',
      'https://optimism-rpc.publicnode.com',
      'https://optimism.drpc.org',
      'https://1rpc.io/op',
    ],
  },
  {
    id: 'avalanche',
    name: 'Avalanche C-Chain',
    expectedChainId: 43114,
    candidates: [
      'https://api.avax.network/ext/bc/C/rpc',
      'https://avalanche-c-chain-rpc.publicnode.com',
      'https://avalanche.drpc.org',
      'https://1rpc.io/avax/c',
    ],
  },
]

async function verifyEndpoint(url: string, expectedChainId: number): Promise<{
  url: string
  passed: boolean
  chainIdHex: string
  chainIdDec: number
  blockNumber: number
  latencyMs: number
  reason: string
}> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 7000)
  const start = performance.now()
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] },
        { jsonrpc: '2.0', id: 2, method: 'eth_blockNumber', params: [] },
      ]),
      signal: controller.signal,
    })
    const latencyMs = Math.round(performance.now() - start)
    if (!res.ok) {
      return { url, passed: false, chainIdHex: '-', chainIdDec: 0, blockNumber: 0, latencyMs, reason: `HTTP ${res.status}` }
    }
    const data = (await res.json()) as Array<{ id: number; result?: string; error?: { message?: string } }>
    if (!Array.isArray(data)) {
      return { url, passed: false, chainIdHex: '-', chainIdDec: 0, blockNumber: 0, latencyMs, reason: 'Non-batch response' }
    }
    const cRes = data.find((x) => x.id === 1)?.result
    const bRes = data.find((x) => x.id === 2)?.result
    if (!cRes || !bRes) {
      return { url, passed: false, chainIdHex: cRes ?? '-', chainIdDec: 0, blockNumber: 0, latencyMs, reason: 'Missing result' }
    }
    const chainIdDec = parseInt(cRes, 16)
    const blockNumber = parseInt(bRes, 16)
    const passed = chainIdDec === expectedChainId && Number.isFinite(blockNumber) && blockNumber > 0
    return {
      url,
      passed,
      chainIdHex: cRes,
      chainIdDec,
      blockNumber,
      latencyMs,
      reason: passed ? 'PASS' : `ChainId mismatch (${chainIdDec} !== ${expectedChainId})`,
    }
  } catch (err: unknown) {
    return {
      url,
      passed: false,
      chainIdHex: '-',
      chainIdDec: 0,
      blockNumber: 0,
      latencyMs: Math.round(performance.now() - start),
      reason: err instanceof Error ? err.message : 'Fetch error',
    }
  } finally {
    clearTimeout(timer)
  }
}

async function main(): Promise<void> {
  console.log('| Chain | Expected ID | Endpoint | eth_chainId | eth_blockNumber | Latency | Status |')
  console.log('|---|---|---|---|---|---|---|')
  for (const chain of CANDIDATE_CHAINS) {
    const results = await Promise.all(
      chain.candidates.map((u) => verifyEndpoint(u, chain.expectedChainId))
    )
    for (const r of results) {
      console.log(
        `| ${chain.name} (${chain.id}) | ${chain.expectedChainId} | ${r.url} | ${r.chainIdHex} (${r.chainIdDec}) | ${r.blockNumber} | ${r.latencyMs}ms | ${r.passed ? 'PASS' : `FAIL (${r.reason})`} |`
      )
    }
  }
}

void main()
