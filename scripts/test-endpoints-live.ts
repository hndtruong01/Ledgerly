// scripts/test-endpoints-live.ts
async function testEndpoints() {
  console.log('Testing live balance endpoints...\n')

  // 1. Litecoin Esplora
  try {
    const ltcRes = await fetch('https://litecoinspace.org/api/address/ltc1qjmxnz78nmc8nq77wuxh25n2es7rzm5c2rkk4wh', {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
    console.log('1. Litecoin (litecoinspace.org): status =', ltcRes.status, 'ok =', ltcRes.ok)
  } catch (e: any) {
    console.log('1. Litecoin failed:', e.message)
  }

  // 2. Dogecoin (Blockchair or Dogechain)
  try {
    const dogeRes = await fetch('https://api.blockchair.com/dogecoin/dashboards/address/DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC', {
      signal: AbortSignal.timeout(5000),
    })
    console.log('2. Dogecoin (blockchair.com): status =', dogeRes.status, 'ok =', dogeRes.ok)
  } catch (e: any) {
    console.log('2. Dogecoin failed:', e.message)
  }

  // 3. Bitcoin Cash (Blockchair)
  try {
    const bchRes = await fetch('https://api.blockchair.com/bitcoin-cash/dashboards/address/1mW6fDEMjKrDHvLvoEsaeLxSCzZBf3Bfg', {
      signal: AbortSignal.timeout(5000),
    })
    console.log('3. Bitcoin Cash (blockchair.com): status =', bchRes.status, 'ok =', bchRes.ok)
  } catch (e: any) {
    console.log('3. Bitcoin Cash failed:', e.message)
  }

  // 4. NEAR RPC
  try {
    const nearRes = await fetch('https://rpc.mainnet.near.org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: '1',
        method: 'query',
        params: {
          request_type: 'view_account',
          finality: 'final',
          account_id: '5510e2b44cae6eb807e3e0e45d579dda058c274abcba15e5cb84636f5d1ee412',
        },
      }),
      signal: AbortSignal.timeout(5000),
    })
    const nearJson = await nearRes.json()
    console.log('4. NEAR RPC: status =', nearRes.status, 'hasResultOrError =', Boolean(nearJson.result || nearJson.error))
  } catch (e: any) {
    console.log('4. NEAR failed:', e.message)
  }

  // 5. Aptos Node API
  try {
    const aptosRes = await fetch('https://fullnode.mainnet.aptoslabs.com/v1/accounts/0xeb663b681209e7087d681c5d3eed12aaa8e1915e7c87794542c3f96e94b3d3bf/resource/0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>', {
      signal: AbortSignal.timeout(5000),
    })
    console.log('5. Aptos API: status =', aptosRes.status, '(404 is expected for unfunded account, ok =', aptosRes.status === 404 || aptosRes.ok, ')')
  } catch (e: any) {
    console.log('5. Aptos failed:', e.message)
  }

  // 6. Sui RPC
  try {
    const suiRes = await fetch('https://fullnode.mainnet.sui.io', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'suix_getBalance',
        params: ['0x5e93a736d04fbb25737aa40bee40171ef79f65fae833749e3c089fe7cc2161f1'],
      }),
      signal: AbortSignal.timeout(5000),
    })
    const suiJson = await suiRes.json()
    console.log('6. Sui RPC: status =', suiRes.status, 'hasResult =', Boolean(suiJson.result))
  } catch (e: any) {
    console.log('6. Sui failed:', e.message)
  }

  // 7. Stellar Horizon
  try {
    const xlmRes = await fetch('https://horizon.stellar.org/accounts/GB3JDWCQJCWMJ3IILWIGDTQJJC5567PGVEVXSCVPEQOTDN64VJBDQBYX', {
      signal: AbortSignal.timeout(5000),
    })
    console.log('7. Stellar Horizon: status =', xlmRes.status, '(404 is expected for unfunded account, ok =', xlmRes.status === 404 || xlmRes.ok, ')')
  } catch (e: any) {
    console.log('7. Stellar failed:', e.message)
  }

  // 8. Cosmos Hub Directory
  try {
    const cosmosRes = await fetch('https://rest.cosmos.directory/cosmoshub/cosmos/bank/v1beta1/balances/cosmos19rl4cm2hmr8afy4kldpxz3fka4jguq0auqdal4', {
      signal: AbortSignal.timeout(5000),
    })
    console.log('8. Cosmos Hub: status =', cosmosRes.status, 'ok =', cosmosRes.ok)
  } catch (e: any) {
    console.log('8. Cosmos failed:', e.message)
  }

  // 9. XRP Ledger JSON-RPC
  try {
    const xrpRes = await fetch('https://s1.ripple.com:51234/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: 'account_info',
        params: [{ account: 'rHsMGQEkVNJmpGWs8XUBoTBiAAbwxZN5v3', ledger_index: 'validated' }],
      }),
      signal: AbortSignal.timeout(5000),
    })
    const xrpJson = await xrpRes.json()
    console.log('9. XRP Ledger: status =', xrpRes.status, 'error =', xrpJson.result?.error, '(actNotFound indicates unfunded/inactive account)')
  } catch (e: any) {
    console.log('9. XRP failed:', e.message)
  }
}

testEndpoints()
