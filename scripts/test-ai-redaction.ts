// scripts/test-ai-redaction.ts — Test pre-flight security redaction for AI proxy payloads
import { redactAiPayload } from '../lib/ai-redactor'

async function runRedactionTests() {
  console.log('=== RUNNING AI REDACTION & DENYLIST TESTS ===\n')

  // 1. Should reject 64-hex private key in unlabeled field
  const leakPrivateKeyPayload = {
    userQuery: 'Analyze this transaction',
    payloadData: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
  }
  const res1 = redactAiPayload(leakPrivateKeyPayload)
  const pass1 = !res1.allowed && res1.rejectedReason?.includes('64-hex private key')
  console.log(`  [${pass1 ? 'PASS' : 'FAIL'}] Rejection of 64-hex private key: ${res1.rejectedReason}`)

  // 2. Should reject BIP-39 mnemonic phrase
  const leakMnemonicPayload = {
    message: 'Check if this mnemonic has funds: abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
  }
  const res2 = redactAiPayload(leakMnemonicPayload)
  const pass2 = !res2.allowed && res2.rejectedReason?.includes('BIP-39 mnemonic phrase')
  console.log(`  [${pass2 ? 'PASS' : 'FAIL'}] Rejection of BIP-39 mnemonic phrase: ${res2.rejectedReason}`)

  // 3. Should reject WIF private key
  const leakWifPayload = {
    data: '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ',
  }
  const res3 = redactAiPayload(leakWifPayload)
  const pass3 = !res3.allowed && res3.rejectedReason?.includes('Bitcoin WIF')
  console.log(`  [${pass3 ? 'PASS' : 'FAIL'}] Rejection of Bitcoin WIF key: ${res3.rejectedReason}`)

  // 4. Should reject payload with explicit passphrase field
  const leakPassphrasePayload = {
    seedPhrase: 'my confidential passphrase here',
  }
  const res4 = redactAiPayload(leakPassphrasePayload)
  const pass4 = !res4.allowed && res4.rejectedReason?.includes('forbidden sensitive field')
  console.log(`  [${pass4 ? 'PASS' : 'FAIL'}] Rejection of sensitive field key (seedPhrase): ${res4.rejectedReason}`)

  // 5. Safe payload with EVM addresses should be aliased when anonymize=true
  const safePayload = {
    from: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
    to: '0x00000000219ab540356cBB839Cbe05303d7705Fa',
    value: '1.5 ETH',
  }
  const res5 = redactAiPayload(safePayload, true)
  const pass5 =
    res5.allowed &&
    res5.redactedPayload?.from === 'A1' &&
    res5.redactedPayload?.to === 'A2' &&
    res5.addressMap?.['0xd8da6bf26964af9d7eed9e03e53415d37aa96045'] === 'A1'
  console.log(`  [${pass5 ? 'PASS' : 'FAIL'}] Address aliasing (0xd8dA... -> A1, 0x0000... -> A2): ${pass5}`)

  if (pass1 && pass2 && pass3 && pass4 && pass5) {
    console.log('\n=== ALL SECURITY REDACTION TESTS PASSED ===')
  } else {
    console.error('\n=== SECURITY REDACTION TESTS FAILED ===')
    process.exit(1)
  }
}

runRedactionTests().catch((e) => {
  console.error(e)
  process.exit(1)
})
