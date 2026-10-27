// scripts/test-alt-utxo.ts
async function testUtxo() {
  // Dogechain
  try {
    const res = await fetch('https://dogechain.info/api/v1/address/balance/DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000),
    })
    const json = await res.json()
    console.log('Dogechain:', res.status, json)
  } catch (e: any) {
    console.log('Dogechain failed:', e.message)
  }

  // BlockCypher Doge
  try {
    const res = await fetch('https://api.blockcypher.com/v1/doge/main/addrs/DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC/balance', {
      signal: AbortSignal.timeout(6000),
    })
    const json = await res.json()
    console.log('BlockCypher Doge:', res.status, json)
  } catch (e: any) {
    console.log('BlockCypher Doge failed:', e.message)
  }

  // BlockCypher LTC
  try {
    const res = await fetch('https://api.blockcypher.com/v1/ltc/main/addrs/ltc1qjmxnz78nmc8nq77wuxh25n2es7rzm5c2rkk4wh/balance', {
      signal: AbortSignal.timeout(6000),
    })
    const json = await res.json()
    console.log('BlockCypher LTC:', res.status, json)
  } catch (e: any) {
    console.log('BlockCypher LTC failed:', e.message)
  }

  // Haskoin / Tokenview BCH
  try {
    const res = await fetch('https://api.haskoin.com/bch/address/1mW6fDEMjKrDHvLvoEsaeLxSCzZBf3Bfg/balance', {
      signal: AbortSignal.timeout(6000),
    })
    const json = await res.json()
    console.log('Haskoin BCH:', res.status, json)
  } catch (e: any) {
    console.log('Haskoin BCH failed:', e.message)
  }
}

testUtxo()
