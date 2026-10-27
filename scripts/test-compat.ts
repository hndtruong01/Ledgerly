// scripts/test-compat.ts — Official vector verification across all supported chains for Prompt 167
import { CHAIN_COMPATIBILITY_SPECS, deriveFirstAddressForCompat } from '../lib/chains/compatibility'

const TEST_PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

function runCompatibilityTests(): void {
  console.log('=============================================================================================')
  console.log('PROMPT 167: MULTI-CHAIN COMPATIBILITY & OFFICIAL VECTOR VERIFICATION')
  console.log(`Mnemonic: "${TEST_PHRASE}"`)
  console.log('=============================================================================================\n')

  let passCount = 0
  let failCount = 0

  for (const [chainId, spec] of Object.entries(CHAIN_COMPATIBILITY_SPECS)) {
    const derived = deriveFirstAddressForCompat(chainId, TEST_PHRASE)
    const matches = derived.address === spec.officialVectorIndex0
    if (matches) passCount += 1
    else failCount += 1

    const verifiedWallets = spec.wallets
      .map((w) => `${w.name}${w.verified ? '' : ' (Unverified)'}`)
      .join(', ')

    console.log(`[${matches ? 'PASS' : 'MISMATCH'}] ${spec.name} (${spec.symbol})`)
    console.log(`  Curve:            ${spec.curve}`)
    console.log(`  Path Template:    ${derived.path}`)
    console.log(`  Address Format:   ${spec.addressFormat}`)
    console.log(`  Derived Address:  ${derived.address}`)
    console.log(`  Official Vector:  ${spec.officialVectorIndex0}`)
    console.log(`  Known Wallets:    ${verifiedWallets}`)
    console.log(`  Documentation:    ${spec.officialDocUrl}`)
    if (spec.multiPathWarning) {
      console.log(`  Multi-Path Note:  ${spec.multiPathWarning}`)
    }
    console.log('')
  }

  console.log('=============================================================================================')
  console.log(`SUMMARY: ${passCount} PASSED, ${failCount} MISMATCHES`)
  console.log('=============================================================================================')

  if (failCount > 0) {
    process.exit(1)
  }
}

runCompatibilityTests()
