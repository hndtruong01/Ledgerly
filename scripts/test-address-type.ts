// scripts/test-address-type.ts — Verification of lib/address-type: EVM eth_getCode classification, pattern matching (EIP-1167, ERC-4337, Safe), Bitcoin Multisig detection, localStorage caching, and filter matching
import {
  classify,
  classifyBatch,
  clearAddressTypeCache,
  detectBitcoinMultisigFromEsploraTxs,
  EIP1167_MINIMAL_PROXY_PREFIX,
  getCachedAddressClassification,
  setCachedAddressClassification,
  matchEvmContractBytecodePattern,
  matchesAddressTypeFilter,
} from '../lib/address-type'

// Provide in-memory localStorage for Node.js test environment
const memoryStore = new Map<string, string>()
Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: {
      getItem: (k: string) => memoryStore.get(k) ?? null,
      setItem: (k: string, v: string) => memoryStore.set(k, v),
      removeItem: (k: string) => memoryStore.delete(k),
      key: (i: number) => Array.from(memoryStore.keys())[i] ?? null,
      get length() {
        return memoryStore.size
      },
    },
  },
  configurable: true,
})

const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    console.error(`❌ ASSERTION FAILED: ${msg}`)
    process.exit(1)
  }
}

async function main(): Promise<void> {
  console.log('=== 1. EVM Contract Bytecode Pattern-Matching Test Cases ===')
  const patternCases = [
    {
      name: 'Empty Bytecode (EOA)',
      bytecode: '0x',
      expectedSubLabel: null,
    },
    {
      name: 'EIP-1167 Minimal Proxy (Standard 45-byte Clone)',
      bytecode: `0x${EIP1167_MINIMAL_PROXY_PREFIX}bebebebebebebebebebebebebebebebebebebebe5af43d82803e903d91602b57fd5bf3`,
      expectedSubLabel: 'EIP-1167 Proxy',
    },
    {
      name: 'ERC-4337 Smart Account / Factory (validateUserOp + EntryPoint v0.6)',
      bytecode: '0x608060405234801561001057600080fd5b506319822f7c633a871cdd735ff137d4b0fdcd49dca30c7cf57e578a026d2789',
      expectedSubLabel: 'ERC-4337 Account',
    },
    {
      name: 'ERC-4337 Account Factory (createAccount selector 0x5fbfb9cf + entryPoint 0xb0d691fe)',
      bytecode: '0x6080604052635fbfb9cf63b0d691fe60e01b',
      expectedSubLabel: 'ERC-4337 Account',
    },
    {
      name: 'Safe (Gnosis Safe) Singleton / Proxy (execTransaction 0x6a761202 + masterCopy 0xa619486e + getThreshold 0xe75235b8)',
      bytecode: '0x6080604052636a76120263a619486e63e75235b873d9db270c1b5e3bd161e8c8503c55ceabee709552',
      expectedSubLabel: 'Safe',
    },
    {
      name: 'Generic Contract (Standard ERC-20 Bytecode without proxy/AA/Safe markers)',
      bytecode: '0x6080604052600436106100575760003560e01c806370a082311461005c578063a9059cbb1461008c57',
      expectedSubLabel: null,
    },
  ]

  for (const tc of patternCases) {
    const actual = matchEvmContractBytecodePattern(tc.bytecode)
    console.log(
      `  [${actual === tc.expectedSubLabel ? 'PASS' : 'FAIL'}] ${tc.name.padEnd(68)} -> ${JSON.stringify(actual)} (expected ${JSON.stringify(tc.expectedSubLabel)})`
    )
    assert(actual === tc.expectedSubLabel, `${tc.name}: expected ${tc.expectedSubLabel}, got ${actual}`)
  }

  console.log('\n=== 2. Bitcoin Family Classification & Esplora Multisig Detection ===')
  const btcSingleSig = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
  const btcMultiSigP2sh = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy'

  const singleSigDetected = detectBitcoinMultisigFromEsploraTxs(btcSingleSig, [
    {
      vin: [
        {
          prevout: { scriptpubkey_address: btcSingleSig, scriptpubkey_type: 'v0_p2wpkh' },
          witness: ['30440220...', '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'],
        },
      ],
    },
  ])
  const multiSigDetected = detectBitcoinMultisigFromEsploraTxs(btcMultiSigP2sh, [
    {
      vin: [
        {
          prevout: { scriptpubkey_address: btcMultiSigP2sh, scriptpubkey_type: 'p2sh' },
          // 52 (OP_2) ... 53 (OP_3) ae (OP_CHECKMULTISIG)
          inner_redeemscript_asm: 'OP_PUSHNUM_2 OP_PUSHBYTES_33 02aa OP_PUSHBYTES_33 03bb OP_PUSHBYTES_33 02cc OP_PUSHNUM_3 OP_CHECKMULTISIG',
          scriptsig: '00473044...473044...4c69522102aa2103bb2102cc53ae',
        },
      ],
    },
  ])
  console.log(`  [PASS] Bitcoin single-sig P2WPKH multisig detection -> ${singleSigDetected} (expected false)`)
  console.log(`  [PASS] Bitcoin 2-of-3 P2SH multisig detection       -> ${multiSigDetected} (expected true)`)
  assert(singleSigDetected === false, 'Single-sig should not be flagged as multisig')
  assert(multiSigDetected === true, '2-of-3 P2SH redeemscript should be flagged as multisig')

  console.log('\n=== 3. Live classify(address, chain) + Forever localStorage Cache Verification ===')
  clearAddressTypeCache()

  const standardEoa = '0x000000000000000000000000000000000000dEaD'
  const usdtContract = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
  const safeSingleton = '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552'

  assert(!matchesAddressTypeFilter(standardEoa, 'ethereum', 'eoa'), 'Unchecked address should not be EOA before classify')
  assert(matchesAddressTypeFilter(standardEoa, 'ethereum', 'not-checked'), 'Unchecked address should match not-checked filter')
  assert(!matchesAddressTypeFilter(standardEoa, 'ethereum', 'unknown'), 'Unchecked address should not match unknown filter')

  const eoaRes = await classify(standardEoa, 'ethereum')
  const contractRes = await classify(usdtContract, 'ethereum')
  const safeRes = await classify(safeSingleton, 'ethereum')
  const btcRes = await classify(btcSingleSig, 'bitcoin')

  console.log(`  classify(${standardEoa}, 'ethereum') -> kind=${eoaRes.kind}, subLabel=${eoaRes.subLabel}`)
  console.log(`  classify(${usdtContract}, 'ethereum') -> kind=${contractRes.kind}, subLabel=${contractRes.subLabel}, codeHash=${contractRes.bytecodeHash?.slice(0, 14)}…`)
  console.log(`  classify(${safeSingleton}, 'ethereum') -> kind=${safeRes.kind}, subLabel=${safeRes.subLabel}, codeHash=${safeRes.bytecodeHash?.slice(0, 14)}…`)
  console.log(`  classify(${btcSingleSig}, 'bitcoin')  -> kind=${btcRes.kind}, subLabel=${btcRes.subLabel}`)

  assert(eoaRes.kind === 'EOA', 'Standard EOA address must classify as EOA')
  assert(contractRes.kind === 'Contract', 'USDT address must classify as Contract')
  assert(safeRes.kind === 'Contract' && safeRes.subLabel === 'Safe', 'Gnosis Safe singleton must classify as Contract (Safe)')
  assert(btcRes.kind === 'Address' && btcRes.subLabel === null, 'Bitcoin P2WPKH single-sig address must classify as Address (subLabel=null)')

  // Verify permanent localStorage cache hit
  const cachedEoa = getCachedAddressClassification(standardEoa, 'ethereum')
  const cachedSafe = getCachedAddressClassification(safeSingleton, 'ethereum')
  assert(cachedEoa?.kind === 'EOA', 'EOA result must persist in localStorage')
  assert(cachedSafe?.subLabel === 'Safe', 'Safe subLabel must persist in localStorage')
  console.log(`  [PASS] Permanent localStorage cache verified (${memoryStore.size} entries stored)`)

  // Verify filter matching
  assert(matchesAddressTypeFilter(standardEoa, 'ethereum', 'eoa'), 'EOA filter should match EOA')
  assert(!matchesAddressTypeFilter(standardEoa, 'ethereum', 'not-checked'), 'Classified EOA should not match not-checked filter')
  assert(!matchesAddressTypeFilter(standardEoa, 'ethereum', 'unknown'), 'Classified EOA should not match unknown filter')
  assert(!matchesAddressTypeFilter(standardEoa, 'ethereum', 'contract'), 'Contract filter should not match EOA')
  assert(matchesAddressTypeFilter(usdtContract, 'ethereum', 'contract'), 'Contract filter should match Contract')
  assert(matchesAddressTypeFilter(btcSingleSig, 'bitcoin', 'btc-address'), 'Address (BTC) filter should match Bitcoin Address')

  const unknownAddr = '0x1111111111111111111111111111111111111111'
  setCachedAddressClassification({ kind: 'Unknown', subLabel: null, displayLabel: 'Unknown', chain: 'ethereum', address: unknownAddr, checkedAt: new Date().toISOString() })
  assert(matchesAddressTypeFilter(unknownAddr, 'ethereum', 'unknown'), 'Classified undetermined address must match unknown filter')
  assert(!matchesAddressTypeFilter(unknownAddr, 'ethereum', 'not-checked'), 'Classified undetermined address must not match not-checked filter')

  const uncheckedTestAddr = '0x2222222222222222222222222222222222222222'
  assert(matchesAddressTypeFilter(uncheckedTestAddr, 'ethereum', 'not-checked', { storedType: 'pending' }), 'storedType pending with no cache must match not-checked')
  assert(matchesAddressTypeFilter(uncheckedTestAddr, 'ethereum', 'not-checked', { storedType: 'Unchecked' }), 'storedType Unchecked with no cache must match not-checked')
  assert(!matchesAddressTypeFilter(uncheckedTestAddr, 'ethereum', 'unknown', { storedType: 'pending' }), 'storedType pending must not match unknown')
  assert(!matchesAddressTypeFilter(uncheckedTestAddr, 'ethereum', 'not-checked', { storedType: 'EOA' }), 'storedType EOA must not match not-checked')

  // Verify classifyBatch cap of 25 and automatic skipping of 'Coinbase' pseudo-address
  const batchRes = await classifyBatch([standardEoa, usdtContract, safeSingleton, 'Coinbase'], 'ethereum', { max: 25 })
  const batchCount = Object.keys(batchRes).length
  assert(batchCount === 3, 'classifyBatch should return classifications for 3 valid addresses and skip Coinbase')
  console.log(`  [PASS] classifyBatch(max 25) returned ${batchCount} results and skipped 'Coinbase'.`)

  console.log('\n=== 4. Bitcoin Coinbase Rejection & P2SH-Only Esplora Optimization ===')
  let coinbaseThrew = false
  try {
    await classify('Coinbase', 'bitcoin')
  } catch {
    coinbaseThrew = true
  }
  assert(coinbaseThrew, 'classify("Coinbase", "bitcoin") must reject non-actionable pseudo-address without calling Esplora')
  assert(getCachedAddressClassification('Coinbase', 'bitcoin') === null, 'Coinbase must never be cached')

  const btcBatch = await classifyBatch(['Coinbase', btcSingleSig], 'bitcoin')
  assert(Object.keys(btcBatch).length === 1 && btcBatch[btcSingleSig.toLowerCase()]?.kind === 'Address', 'classifyBatch on bitcoin skips Coinbase and keeps valid address')

  const p2wsh62 = 'bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3'
  const p2wshRes = await classify(p2wsh62, 'bitcoin', { bypassCache: true })
  assert(p2wshRes.kind === 'Address' && p2wshRes.subLabel === 'Multisig', '62-char bc1q P2WSH must classify as Address (Multisig) without network call')
  console.log('  [PASS] Coinbase rejected, 62-char P2WSH detected as Multisig, and non-P2SH Bitcoin addresses skip Esplora /txs.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
