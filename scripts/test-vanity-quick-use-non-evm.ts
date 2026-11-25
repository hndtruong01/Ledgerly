// scripts/test-vanity-quick-use-non-evm.ts — Regression tests for non-EVM Quick Use → Vanity detection, candidates, Bech32 derivation, and URL round-trips
import assert from 'node:assert/strict'
import {
  deriveBase58CandidateFromBytes,
  matchBase58Address,
  validateBase58Pattern,
  verifyBase58MatchByRederivation,
} from '@/lib/vanity-base58'
import {
  buildNonEvmVanityQuickUseUrl,
  deriveNonEvmQuickUseCandidates,
  detectNonEvmVanityAddress,
  parseNonEvmVanityQueryParams,
} from '@/lib/vanity-quick-use-non-evm'

const testKey = new Uint8Array(32)
testKey[31] = 7

// 1. EVM returns null so existing EVM Quick Use flow is untouched
assert.equal(detectNonEvmVanityAddress('0xdeadbeef00001111222233334444555566667777'), null)

// 2. Bitcoin bc1q (P2WPKH) & bc1p (P2TR) real derivation + detection + verification
const btcBech32 = deriveBase58CandidateFromBytes(testKey, 'bitcoin-p2wpkh')
assert.ok(btcBech32.address.startsWith('bc1q'), `Expected bc1q address, got ${btcBech32.address}`)
const bech32Info = detectNonEvmVanityAddress(btcBech32.address)
assert.ok(bech32Info && bech32Info.vanityChain === 'bitcoin-p2wpkh' && bech32Info.encoding === 'bech32')
assert.equal(bech32Info.fixedPrefix, 'bc1q')

const btcTaproot = deriveBase58CandidateFromBytes(testKey, 'bitcoin-p2tr')
assert.ok(btcTaproot.address.startsWith('bc1p'), `Expected bc1p address, got ${btcTaproot.address}`)
const taprootInfo = detectNonEvmVanityAddress(btcTaproot.address)
assert.ok(taprootInfo && taprootInfo.vanityChain === 'bitcoin-p2tr' && taprootInfo.encoding === 'bech32')

// 3. Bech32 prefix validation strips fixed bc1q prefix & computes exact 1/32^n odds
const valBech32 = validateBase58Pattern({
  rawPattern: `bc1q${bech32Info.variableBody.slice(0, 3)}`,
  chain: 'bitcoin-p2wpkh',
  mode: 'prefix',
  caseSensitive: false,
  effectiveSpeed: 1800,
})
assert.equal(valBech32.valid, true)
assert.equal(valBech32.effectiveVariablePattern, bech32Info.variableBody.slice(0, 3))
assert.equal(valBech32.oddsOneIn, 32 ** 3)

const hit = matchBase58Address({
  address: btcBech32.address,
  chain: 'bitcoin-p2wpkh',
  mode: 'prefix',
  effectivePattern: valBech32.effectiveVariablePattern,
  caseSensitive: false,
})
assert.ok(hit && hit[0] === 4 && hit[1] === 7)

const verified = verifyBase58MatchByRederivation({
  secretHex: btcBech32.secretHex,
  reportedAddress: btcBech32.address,
  chain: 'bitcoin-p2wpkh',
  mode: 'prefix',
  effectivePattern: valBech32.effectiveVariablePattern,
  caseSensitive: false,
})
assert.equal(verified.address, btcBech32.address)

// 4. Non-EVM candidates produce chain-native patterns (never 0x hex)
const btcCandidates = deriveNonEvmQuickUseCandidates(bech32Info)
assert.ok(btcCandidates.length >= 6)
assert.ok(btcCandidates.every((c) => c.chain === 'bitcoin-p2wpkh' && !c.pattern.startsWith('0x') && c.oddsOneIn > 0))
const repeatBtc = detectNonEvmVanityAddress('bc1q7777qpzry9x8gf2tvdw0s3jn54khce6mua7l99')
assert.ok(repeatBtc)
const repeatCands = deriveNonEvmQuickUseCandidates(repeatBtc)
assert.ok(repeatCands.some((c) => c.isSpecialTrait && c.pattern === '7777' && c.mode === 'prefix'))

// 5. Legacy BTC (1...), P2SH BTC (3...), Solana, Tron, and unsupported chains
const btcLegacy = deriveBase58CandidateFromBytes(testKey, 'bitcoin-p2pkh')
assert.equal(detectNonEvmVanityAddress(btcLegacy.address)?.vanityChain, 'bitcoin-p2pkh')
const btcP2sh = deriveBase58CandidateFromBytes(testKey, 'bitcoin-p2sh')
assert.equal(detectNonEvmVanityAddress(btcP2sh.address)?.vanityChain, 'bitcoin-p2sh')
const sol = deriveBase58CandidateFromBytes(testKey, 'solana')
assert.equal(detectNonEvmVanityAddress(sol.address)?.vanityChain, 'solana')
const trx = deriveBase58CandidateFromBytes(testKey, 'tron')
assert.equal(detectNonEvmVanityAddress(trx.address)?.vanityChain, 'tron')
const unsupported = detectNonEvmVanityAddress('ltc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh')
assert.ok(unsupported && unsupported.vanityChain === null && Boolean(unsupported.unsupportedReason))

// 6. Deep-link URL build <-> parse round-trip
const url = buildNonEvmVanityQuickUseUrl({
  chain: 'bitcoin-p2wpkh',
  mode: 'prefix',
  pattern: 'sat',
  caseSensitive: false,
})
assert.ok(url.startsWith('/vanity?') && url.includes('chainMode=base58') && url.includes('b58Chain=bitcoin-p2wpkh'))
const parsed = parseNonEvmVanityQueryParams(url.split('?')[1] ?? '')
assert.deepEqual(parsed, { chain: 'bitcoin-p2wpkh', mode: 'prefix', pattern: 'sat', caseSensitive: false, secretMode: 'raw-key' })

process.stdout.write('PASS: test-vanity-quick-use-non-evm (6 suites)\n')
