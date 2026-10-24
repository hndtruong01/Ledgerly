// scripts/test-balance-persist.ts — End-to-end balance persistence verification against live RPC and /api/addresses

import { fetchErc20BalanceDetails, fetchNativeBalance } from '../lib/rpc'
import { DEFAULT_PRELOADED_TOKENS } from '../lib/wallet-store-helpers'
import type { PersistedBalanceSnapshot, RemoteAddressDto } from '../types/wallet'

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api/addresses'

const NAMED_TARGETS = [
  { id: '58aa25a0-7ea1-40f7-a5ae-e775d6a73cf2', label: '161 ETH', chain: 'ethereum', address: '0xD47a1BDc6872AD2fD16E50149BAa9924C653e624' },
  { id: '88523fc0-ea73-4110-ade8-190261f8ee4b', label: '0.01 ETH', chain: 'ethereum', address: '0xEc4614C945a093a70FEfb13Bd137Ee8D626329C0' },
  { id: '0a9d7ac1-4d8c-4a46-ba09-41586bf95b5a', label: '5m u', chain: 'ethereum', address: '0xd5Bf7D472bb031AC22a536D881e21e6965d08A93' },
  { id: '64229c0d-641d-4726-bff5-5520cdbf6a19', label: '0.33 ETH', chain: 'ethereum', address: '0xD5385965b644A209f25a8622FE487B65a471bc2E' },
  { id: 'fbf6af16-8b25-4ebe-85a8-85ba9b526907', label: '34 ETH', chain: 'ethereum', address: '0x93ab7CA84b7210B0bA30ccc9B555D48ADB9518bD' },
]

async function checkAddressAndBuildSnapshot(address: string, chain: string): Promise<PersistedBalanceSnapshot> {
  const usdtToken = DEFAULT_PRELOADED_TOKENS.find((t) => t.symbol === 'USDT')!
  const usdcToken = DEFAULT_PRELOADED_TOKENS.find((t) => t.symbol === 'USDC')!
  const [nativeRes, usdtRes, usdcRes] = await Promise.all([
    fetchNativeBalance({ address, chain, symbol: 'ETH' }),
    fetchErc20BalanceDetails({ walletAddress: address, token: usdtToken }),
    fetchErc20BalanceDetails({ walletAddress: address, token: usdcToken }),
  ])
  const isFunded =
    (parseFloat(nativeRes.formatted) || 0) > 0 ||
    (parseFloat(usdtRes.formatted) || 0) > 0 ||
    (parseFloat(usdcRes.formatted) || 0) > 0
  return {
    eth: { raw: nativeRes.rawWei, formatted: nativeRes.formatted },
    usdt: { raw: usdtRes.raw, formatted: usdtRes.formatted },
    usdc: { raw: usdcRes.raw, formatted: usdcRes.formatted },
    status: isFunded ? 'ok' : 'zero',
    endpoint: nativeRes.endpointUsed ?? nativeRes.rpcUrl,
    blockNumber: nativeRes.blockNumber ?? null,
    checkedAt: nativeRes.fetchedAt,
  }
}

async function patchAddressBalance(payload: {
  id: string
  chain: string
  address: string
  label: string
  balance: PersistedBalanceSnapshot
}): Promise<{ status: number; body: { address?: RemoteAddressDto; upserted?: boolean; error?: string } }> {
  const res = await fetch(API_URL, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = (await res.json()) as { address?: RemoteAddressDto; upserted?: boolean; error?: string }
  return { status: res.status, body }
}

async function main(): Promise<void> {
  console.log('=== Step 3: End-to-End Balance Persistence Test ===')
  const primary = NAMED_TARGETS[0]
  console.log(`\n1. Checking live on-chain balance for "${primary.label}" (${primary.address})...`)
  const snapshot = await checkAddressAndBuildSnapshot(primary.address, primary.chain)
  console.log('   Live RPC Snapshot:', JSON.stringify(snapshot, null, 2))

  console.log(`\n2. Writing balance snapshot via PATCH ${API_URL}...`)
  const patchRes = await patchAddressBalance({
    id: primary.id,
    chain: primary.chain,
    address: primary.address,
    label: primary.label,
    balance: snapshot,
  })
  console.log(`   PATCH HTTP Status: ${patchRes.status}`)

  for (const extra of NAMED_TARGETS.slice(1)) {
    try {
      const snap = await checkAddressAndBuildSnapshot(extra.address, extra.chain)
      await patchAddressBalance({ id: extra.id, chain: extra.chain, address: extra.address, label: extra.label, balance: snap })
    } catch {}
  }

  console.log(`\n3. Reloading all records via GET ${API_URL}...`)
  const getRes = await fetch(API_URL, { method: 'GET', headers: { Accept: 'application/json' } })
  if (!getRes.ok) {
    console.log(`FAIL: GET /api/addresses returned HTTP ${getRes.status}`)
    process.exit(1)
  }
  const getJson = (await getRes.json()) as { addresses: RemoteAddressDto[] }
  const storedDoc = getJson.addresses.find(
    (a) => a.id === primary.id || a.address.toLowerCase() === primary.address.toLowerCase()
  )

  console.log('\n4. Stored Document Reloaded from GET /api/addresses:')
  console.log(JSON.stringify(storedDoc ?? null, null, 2))

  const hasValidStoredBalance = Boolean(
    storedDoc &&
      storedDoc.balance &&
      storedDoc.balance.eth?.formatted === snapshot.eth.formatted &&
      storedDoc.balance.usdt?.formatted === snapshot.usdt.formatted &&
      storedDoc.balance.usdc?.formatted === snapshot.usdc.formatted &&
      storedDoc.balance.status === snapshot.status &&
      storedDoc.balance.endpoint === snapshot.endpoint &&
      storedDoc.balance.blockNumber === snapshot.blockNumber &&
      storedDoc.balance.checkedAt === snapshot.checkedAt
  )

  if (!hasValidStoredBalance) {
    console.log('\nResult: FAIL')
    process.exit(1)
  }

  console.log('\nResult: PASS')
}

main().catch((err: unknown) => {
  console.error('Error:', err instanceof Error ? err.message : err)
  console.log('\nResult: FAIL')
  process.exit(1)
})
