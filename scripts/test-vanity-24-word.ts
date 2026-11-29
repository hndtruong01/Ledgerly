// scripts/test-vanity-24-word.ts — Official BIP39 24-word test vectors, persistence checks, and 12 vs 24 speed benchmark
import assert from 'node:assert/strict'
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { mnemonicToAccount } from 'viem/accounts'
import { createAddressSchema } from '@/lib/address-api-schema'
import { derive } from '@/lib/derive'
import { verifySecretMatchesAddress } from '@/lib/derive-verify'
import { toRemoteAddressDto, toSheetWalletPayload } from '@/lib/sheets/payload-mappers'
import { toSheetRunPayload, toSheetRunRecord } from '@/lib/sheets/runs-mappers'
import { parseUrlStateForPage, serializeUrlStateForPage, validateSchemasAgainstSecretDenylist } from '@/lib/url-state/parser'
import { matchAddressAgainstRules } from '@/lib/vanity-matcher'
import { compileVanityConfig, type VanityPatternInput } from '@/lib/vanity-rules'
import { sanitizeAndClampPreset, sanitizeAndClampRun, toPresetDto, toRunDto } from '@/lib/vanity-db'
import { sanitizeVanityMatchMetaDoc } from '@/lib/vanity-matches-bulk'
import { VANITY_DEFAULT_SEED_WORD_COUNT } from '@/lib/vanity-reset'
import {
  createSeedDeriverState, deriveSeedAccounts, deriveSeedBatchPipelined, deriveSeedFromMnemonic,
  generateRandomMnemonic, getMaxIndexForScanMode, verifySeedMatchWithViem, type Bip44DerivationPath, type VanitySeedScanMode,
} from '@/lib/vanity-seed-core'
import { inferSeedWordCountFromSecret, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import { hasSecretFieldsInPlanPayload, sanitizeVanitySharedPlanPayload } from '@/lib/vanity-shared-plan'
import { buildVanityShareQuery, parseVanitySearchParams } from '@/lib/vanity-url'

interface Bip39Vector24 { name: string; entropyHex: string; mnemonic: string; trezorSeedHex: string }

const OFFICIAL_BIP39_24_VECTORS: readonly Bip39Vector24[] = [
  {
    name: '256-bit all-zero (00..00)',
    entropyHex: '0000000000000000000000000000000000000000000000000000000000000000',
    mnemonic: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art',
    trezorSeedHex: 'bda85446c68413707090a52022edd26a1c9462295029f2e60cd7c4f2bbd3097170af7a4d73245cafa9c3cca8d561a7c3de6f5d4a10be8ed2a5e608d68f92fcc8',
  },
  {
    name: '256-bit 7f..7f',
    entropyHex: '7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f',
    mnemonic: 'legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth title',
    trezorSeedHex: 'bc09fca1804f7e69da93c2f2028eb238c227f2e9dda30cd63699232578480a4021b146ad717fbb7e451ce9eb835f43620bf5c514db0f8add49f5d121449d3e87',
  },
  {
    name: '256-bit 80..80',
    entropyHex: '8080808080808080808080808080808080808080808080808080808080808080',
    mnemonic: 'letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic bless',
    trezorSeedHex: 'c0c519bd0e91a2ed54357d9d1ebef6f5af218a153624cf4f2da911a0ed8f7a09e2ef61af0aca007096df430022f7a2b6fb91661a9589097069720d015e4e982f',
  },
  {
    name: '256-bit all-ff (ff..ff)',
    entropyHex: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    mnemonic: 'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo vote',
    trezorSeedHex: 'dd48c104698c30cfe2b6142103248622fb7bb0ff692eebb00089b32d22484e1613912f0a5b694407be899ffd31ed3992c456cdf60f5d4564b8ba3f05a69890ad',
  },
  {
    name: '256-bit mixed (f585..9d8f)',
    entropyHex: 'f585c11aec520db57dd353c69554b21a89b20fb0650966fa0a9d6f74fd989d8f',
    mnemonic: 'void come effort suffer camp survey warrior heavy shoot primary clutch crush open amazing screen patrol group space point ten exist slush involve unfold',
    trezorSeedHex: '01f5bced59dec48e362f2c45b5de68b9fd6c92c6634f44d6d40aab69056506f0e35524a518034ddc1192e1dacd32c1ed3eaa3c3b131c88ed8e7e54c49a5d0998',
  },
]

const hexToBytes = (hex: string): Uint8Array => {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}
const bytesToHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

const verifyOfficialBip39Vectors = async (): Promise<void> => {
  const state = createSeedDeriverState()
  console.log('=== 1. Official BIP39 24-Word Test Vectors ===')
  for (const vec of OFFICIAL_BIP39_24_VECTORS) {
    const entropy = hexToBytes(vec.entropyHex)
    assert.equal(entropy.length, 32)
    const generated = entropyToMnemonic(entropy, wordlist)
    assert.equal(generated, vec.mnemonic)
    assert.equal(validateMnemonic(generated, wordlist), true)
    assert.equal(inferSeedWordCountFromSecret(generated), 24)
    assert.equal(bytesToHex(mnemonicToSeedSync(generated, 'TREZOR')), vec.trezorSeedHex)
    const emptyPassSeed = await deriveSeedFromMnemonic(generated)
    assert.equal(bytesToHex(emptyPassSeed), bytesToHex(mnemonicToSeedSync(generated, '')))
    const accounts = deriveSeedAccounts(emptyPassSeed, 19, state)
    for (const idx of [0, 1, 19]) {
      const path: Bip44DerivationPath = `m/44'/60'/0'/0/${idx}`
      const expectedAddr = mnemonicToAccount(generated, { path }).address.toLowerCase()
      const derivedAddr = accounts[idx].address.toLowerCase()
      assert.equal(derivedAddr, expectedAddr)
      assert.equal(verifySeedMatchWithViem(generated, path, derivedAddr).toLowerCase(), expectedAddr)
    }
    const addr0 = accounts[0].address.toLowerCase()
    assert.equal(derive(generated, "m/44'/60'/0'/0/0").toLowerCase(), addr0)
    assert.equal(verifySecretMatchesAddress({ secret: generated, type: 'seed', expectedAddress: addr0, chainFamily: 'evm', derivationPath: "m/44'/60'/0'/0/0" }).matches, true)
    console.log(`PASS [${vec.name}] words=24 trezorSeed=ok m/44'/60'/0'/0/{0,1,19}=${addr0.slice(0, 10)}...`)
  }
}

const verifyRandomAndPipelined = async (): Promise<void> => {
  console.log('\n=== 2. Random 12/24 Generation & Pipelined Derivation (no seeds logged) ===')
  const state = createSeedDeriverState()
  for (const wc of [12, 24] satisfies readonly VanitySeedWordCount[]) {
    for (let i = 0; i < 4; i += 1) {
      const m = generateRandomMnemonic(state, wc)
      assert.equal(m.split(' ').length, wc)
      assert.equal(validateMnemonic(m, wordlist), true)
    }
    const batch = await deriveSeedBatchPipelined(8, state, wc)
    assert.equal(batch.length, 8)
    for (const item of batch) {
      assert.equal(item.mnemonic.split(' ').length, wc)
      assert.equal(validateMnemonic(item.mnemonic, wordlist), true)
      const accs = deriveSeedAccounts(item.seed64, 1, state)
      const expected0 = mnemonicToAccount(item.mnemonic, { path: "m/44'/60'/0'/0/0" }).address.toLowerCase()
      assert.equal(accs[0].address.toLowerCase(), expected0)
    }
    console.log(`PASS [random+pipelined ${wc}-word] generated=12 verified=8/8 viem-match=true`)
  }
}

const verifyPersistenceAndCompat = (): void => {
  console.log('\n=== 3. Persistence, Share-Plan, URL, Reset & Legacy 12-Word Compatibility ===')
  assert.equal(VANITY_DEFAULT_SEED_WORD_COUNT, 12)
  assert.equal(validateSchemasAgainstSecretDenylist().ok, true)
  const pat: VanityPatternInput[] = [{ id: 'p0', mode: 'prefix', prefix: 'cafe', suffix: '' }]
  const plan24 = sanitizeVanitySharedPlanPayload({ patterns: pat, options: { generationMode: 'seed-12', seedScanMode: 'fast', seedWordCount: 24 } })
  assert.equal(plan24.ok && plan24.payload.options.seedWordCount === 24, true)
  const legacyPlan = sanitizeVanitySharedPlanPayload({ patterns: pat, options: { generationMode: 'seed-12', seedScanMode: 'main' } })
  assert.equal(legacyPlan.ok && legacyPlan.payload.options.seedWordCount === 12, true)
  assert.equal(hasSecretFieldsInPlanPayload({ note: OFFICIAL_BIP39_24_VECTORS[0].mnemonic }), true)
  const q24 = serializeUrlStateForPage('vanity', { gen: 'seed-12', scan: 'fast', wc: 24 })
  assert.equal(q24.includes('wc=24') && parseUrlStateForPage('vanity', q24).state.wc === 24, true)
  assert.equal(serializeUrlStateForPage('vanity', { gen: 'seed-12', scan: 'main', wc: 12 }).includes('wc='), false)
  const badWc = parseUrlStateForPage('vanity', 'v=1&gen=seed-12&wc=18')
  assert.equal(badWc.state.wc === 12 && badWc.ignoredParts.some((s) => s.startsWith('wc=')), true)
  const shareQ = buildVanityShareQuery({ patterns: pat, workerCount: 4, stopMode: 'matches', targetMatches: 5, maxRunMinutes: 10, maxAttemptsCap: 50_000_000, generationMode: 'seed-12', seedScanMode: 'wide', seedWordCount: 24 })
  const parsedShare = parseVanitySearchParams(new URLSearchParams(shareQ))
  assert.equal(parsedShare.generationMode === 'seed-12' && parsedShare.seedScanMode === 'wide' && parsedShare.seedWordCount === 24, true)
  const pr24 = sanitizeAndClampPreset({ id: 'pr-24', name: 'Seed24', patterns: pat, generationMode: 'seed-12', seedScanMode: 'fast', seedWordCount: 24 }, 'u1')
  const prLegacy = sanitizeAndClampPreset({ id: 'pr-12', name: 'Legacy', patterns: pat }, 'u1')
  assert.equal(Boolean(pr24 && toPresetDto(pr24).seedWordCount === 24), true)
  assert.equal(Boolean(prLegacy && toPresetDto(prLegacy).seedWordCount === undefined), true)
  const run24 = sanitizeAndClampRun({ id: 'run-24', mode: 'seed', generationMode: 'seed-12', seedScanMode: 'fast', seedWordCount: 24, patterns: pat }, 'u1')
  const runLegacy = sanitizeAndClampRun({ id: 'run-12', mode: 'seed', patterns: pat }, 'u1')
  assert.equal(Boolean(run24 && toRunDto(run24).seedWordCount === 24), true)
  assert.equal(Boolean(runLegacy && toRunDto(runLegacy).seedWordCount === undefined), true)
  const addrSample = '0x000000000000000000000000000000000000dead'
  assert.equal(createAddressSchema.safeParse({ label: 'V24', chain: 'ethereum', address: addrSample, type: 'seed', wordCount: 24 }).success, true)
  assert.equal(createAddressSchema.safeParse({ label: 'V12', chain: 'ethereum', address: addrSample, type: 'seed' }).success, true)
  assert.equal(createAddressSchema.safeParse({ label: 'Bad', chain: 'ethereum', address: addrSample, type: 'seed', wordCount: 15 }).success, false)
  assert.equal(sanitizeVanityMatchMetaDoc({ id: 'm1', address: addrSample, matchedPattern: 'dead', wordCount: 24 }, 'u1')?.wordCount, 24)
  assert.equal(sanitizeVanityMatchMetaDoc({ id: 'm2', address: addrSample, matchedPattern: 'dead' }, 'u1')?.wordCount, undefined)
  const sheetWallet = toSheetWalletPayload({ id: 'w1', walletId: 'w1', label: 'V24', chain: 'ethereum', family: 'evm', address: addrSample, type: 'seed', wordCount: 24 })
  assert.equal(sheetWallet.wordCount === 24 && toRemoteAddressDto(sheetWallet)?.wordCount === 24, true)
  assert.equal(toRemoteAddressDto({ id: 'w2', label: 'Legacy12', chain: 'ethereum', family: 'evm', address: addrSample, type: 'seed' })?.wordCount, undefined)
  const sheetRun = toSheetRunPayload({ id: 'run-24', source: 'vanity', timestamp: '2026-01-01T00:00:00Z', mode: 'seed', seedWordCount: 24, attempts: 100, durationMs: 1000 })
  assert.equal(sheetRun.seedWordCount === 24 && toSheetRunRecord({ ...sheetRun })?.seedWordCount === 24, true)
  console.log('PASS [persistence/url/shared-plan/mongo/sheet/legacy-12-compat] all assertions passed')
}

const measureSpeed = async (scanMode: VanitySeedScanMode, wordCount: VanitySeedWordCount, durationMs: number): Promise<{ seedsPerSec: number; attemptsPerSec: number }> => {
  const state = createSeedDeriverState(), maxIndex = getMaxIndexForScanMode(scanMode)
  const compiled = compileVanityConfig({ patterns: [{ id: 'b0', mode: 'prefix', prefix: 'deadbeef', suffix: '' }] }).compiledPatterns
  const t0 = performance.now()
  let seeds = 0, attempts = 0
  while (performance.now() - t0 < durationMs) {
    const batch = await deriveSeedBatchPipelined(32, state, wordCount)
    for (let i = 0; i < batch.length; i += 1) {
      const accounts = deriveSeedAccounts(batch[i].seed64, maxIndex, state)
      for (let j = 0; j < accounts.length; j += 1) {
        const body = accounts[j].address.slice(2)
        matchAddressAgainstRules(body, compiled, () => body)
      }
      seeds += 1; attempts += accounts.length
    }
  }
  const elapsedSec = Math.max(0.001, (performance.now() - t0) / 1000)
  return { seedsPerSec: Math.round(seeds / elapsedSec), attemptsPerSec: Math.round(attempts / elapsedSec) }
}

const main = async (): Promise<void> => {
  await verifyOfficialBip39Vectors()
  await verifyRandomAndPipelined()
  verifyPersistenceAndCompat()
  console.log('\n=== 4. Single-Worker Throughput Benchmark: 12-Word vs 24-Word (1500ms each, post-warmup) ===')
  await measureSpeed('main', 12, 300); await measureSpeed('main', 24, 300)
  for (const scanMode of ['main', 'fast', 'wide'] satisfies readonly VanitySeedScanMode[]) {
    const r12 = await measureSpeed(scanMode, 12, 1500), r24 = await measureSpeed(scanMode, 24, 1500)
    const deltaPct = (((r24.attemptsPerSec - r12.attemptsPerSec) / Math.max(1, r12.attemptsPerSec)) * 100).toFixed(1)
    console.log(`MODE=${scanMode.padEnd(4)} | 12w: ${String(r12.seedsPerSec).padStart(5)} seeds/s, ${String(r12.attemptsPerSec).padStart(7)} attempts/s | 24w: ${String(r24.seedsPerSec).padStart(5)} seeds/s, ${String(r24.attemptsPerSec).padStart(7)} attempts/s | delta=${deltaPct}%`)
  }
}

main().catch((err: unknown) => { console.error(err); process.exit(1) })
