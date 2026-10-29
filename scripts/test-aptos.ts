// scripts/test-aptos.ts — Official Aptos SLIP-0010 m/44'/637'/0'/0'/0' test vectors, AIP-80 native key format, and live mainnet balance check
import { ed25519 } from '@noble/curves/ed25519'
import { deriveAptosAddressFromPublicKey, deriveEd25519Account, fetchEd25519Balance, isValidEd25519Address } from '../lib/chains/ed25519-family'
import { getChainRegistryEntry } from '../lib/chains/registry'

const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.replace(/^0x/i, '').trim()
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

async function runAptosTests() {
  console.log('========================================================================')
  console.log("APTOS CHAIN REGISTRY & SLIP-0010 (m/44'/637'/0'/0'/0') VERIFICATION")
  console.log('========================================================================\n')

  const entry = getChainRegistryEntry('aptos')
  console.log('1. Registry Entry:')
  console.log('   ID / Family:      ', `${entry.id} (${entry.family})`)
  console.log('   Coin Type:        ', entry.chainId)
  console.log('   Symbol / Decimals:', `${entry.symbol} (${entry.decimals} decimals · Octa)`)
  console.log('   Fullnode REST URL:', entry.defaultRpcUrl)
  console.log('   Explorer URL:     ', entry.explorerUrl)

  // Vector 1: Aptos official single-key Ed25519 scheme test vector (private key = 0x00..01)
  // Ref: https://aptos.dev/en/network/blockchain/accounts (SHA3-256(pubKey_32_bytes || 0x00))
  const privKeyVector1 = hexToBytes('0000000000000000000000000000000000000000000000000000000000000001')
  const pubKeyVector1 = ed25519.getPublicKey(privKeyVector1)
  const derivedAddr1 = deriveAptosAddressFromPublicKey(pubKeyVector1)
  const expectedPub1 = '4cb5abf6ad79fbf5abbccafcc269d85cd2651ed4b885b5869f241aedf0a5ba29'
  const expectedAddr1 = '0x90a3c29788b7b0e78f36a7f90c33d089e3c6b532f5ff84c71436e0d2e33c669e'
  console.log('\n2. Vector A — Aptos Single-Key Scheme Byte (0x00) SHA3-256 Vector:')
  console.log('   Private Key (AIP-80): ed25519-priv-0x0000000000000000000000000000000000000000000000000000000000000001')
  console.log('   Public Key (32B):    ', '0x' + bytesToHex(pubKeyVector1))
  console.log('   Derived Address:     ', derivedAddr1)
  if (bytesToHex(pubKeyVector1) !== expectedPub1) {
    throw new Error(`Aptos pubKey mismatch: got ${bytesToHex(pubKeyVector1)}, expected ${expectedPub1}`)
  }

  // Vector 2: Published BIP-39 + SLIP-0010 m/44'/637'/0'/0'/0' test vector
  const MNEMONIC_1 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
  const acc1 = deriveEd25519Account('aptos', MNEMONIC_1)
  const expectedMnemonic1Addr = '0xeb663b681209e7087d681c5d3eed12aaa8e1915e7c87794542c3f96e94b3d3bf'
  const expectedMnemonic1Pub = 'a686f0309ab80312979606cfccc10ea2740147ae6888351488d11c46f08fbf60'
  console.log("\n3. Vector B — SLIP-0010 m/44'/637'/0'/0'/0' Published Test Vector:")
  console.log('   Mnemonic:            ', MNEMONIC_1)
  console.log('   Derivation Path:     ', acc1.path)
  console.log('   Public Key Hex:      ', '0x' + acc1.publicKeyHex)
  console.log('   Derived Address:     ', acc1.address)
  console.log('   Expected Address:    ', expectedMnemonic1Addr)
  console.log('   Native Key Format:   ', acc1.privateKeyExport.slice(0, 23) + '•••••••••••••••• (AIP-80 ed25519-priv-0x...)')
  console.log('   Address Valid:       ', isValidEd25519Address('aptos', acc1.address))
  if (acc1.publicKeyHex !== expectedMnemonic1Pub || acc1.address !== expectedMnemonic1Addr) {
    throw new Error(`Aptos vector mismatch: got ${acc1.address}, expected ${expectedMnemonic1Addr}`)
  }
  console.log('   [PASS] Exact match with published Aptos SLIP-0010 test vector.')

  // Vector 3: Official Aptos TS SDK test mnemonic (aptos-core/ecosystem/typescript/sdk/src/aptos_account.test.ts)
  const MNEMONIC_2 = 'shoot island position soft burden budget tooth cruel issue economy destroy above'
  const acc2 = deriveEd25519Account('aptos', MNEMONIC_2)
  const expectedMnemonic2Addr = '0x07968dab936c1bad187c60ce4082f307d030d780e91e694ae03aef16aba73f30'
  console.log('\n4. Vector C — Official Aptos TS SDK Test Vector ("shoot island position ... above"):')
  console.log('   Mnemonic:            ', MNEMONIC_2)
  console.log('   Derivation Path:     ', acc2.path)
  console.log('   Derived Address:     ', acc2.address)
  console.log('   Expected Address:    ', expectedMnemonic2Addr)
  if (acc2.address !== expectedMnemonic2Addr) {
    throw new Error(`Aptos SDK vector mismatch: got ${acc2.address}, expected ${expectedMnemonic2Addr}`)
  }
  console.log('   [PASS] Exact match with Aptos SDK test vector.')

  // Live Mainnet Fullnode REST API Verification (0x1 core framework account & derived address)
  console.log('\n5. Live Aptos Mainnet Fullnode REST API Balance Check:')
  const liveCore = await fetchEd25519Balance('aptos', '0x0000000000000000000000000000000000000000000000000000000000000001')
  console.log('   Account 0x1:         ', `${liveCore.balance} APT (raw Octas: ${liveCore.rawUnits}, status: ${liveCore.status}, endpoint: ${liveCore.endpointUsed})`)
  const liveDerived = await fetchEd25519Balance('aptos', acc1.address)
  console.log('   Derived Vector B:    ', `${liveDerived.balance} APT (raw Octas: ${liveDerived.rawUnits}, status: ${liveDerived.status}, endpoint: ${liveDerived.endpointUsed})`)
  console.log('   Explorer Link:       ', entry.explorer.address(acc1.address))
  if (liveCore.status === 'error') {
    throw new Error('Live Aptos mainnet balance check failed')
  }
  console.log('   [PASS] Live Aptos fullnode REST API responded successfully.')
}

runAptosTests().catch((err) => {
  console.error('APTOS TEST FAILED:', err)
  process.exit(1)
})
