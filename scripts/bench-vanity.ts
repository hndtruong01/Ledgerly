// scripts/bench-vanity.ts — Per-stage benchmark over 5 seconds for secp256k1 vanity search
import { secp256k1 } from '@noble/curves/secp256k1'
import { keccak_256 } from '@noble/hashes/sha3'
import { getAddress } from 'viem'
import { privateKeyToAddress } from 'viem/accounts'

const DURATION_MS = 5000
const CURVE_N = secp256k1.CURVE.n
const GENERATOR_POINT = secp256k1.ProjectivePoint.BASE
const HEX_TABLE = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

function main() {
  console.log(`Starting 5-second per-stage vanity benchmark (1 worker simulation)...`)

  let attempts = 0
  let tBaseKeyTotal = 0
  let tPointAddTotal = 0
  let tKeccakTotal = 0
  let tPatternCompTotal = 0
  let tEip55Total = 0
  let tMsgPassTotal = 0

  const startBenchmark = performance.now()
  let currentPoint = GENERATOR_POINT
  let baseScalar = BigInt(0)
  const targetPrefix = 'dead'
  const targetSuffix = 'beef'

  // Pre-seed base key
  const buf = new Uint8Array(32)
  globalThis.crypto.getRandomValues(buf)
  baseScalar = BigInt('0x' + Buffer.from(buf).toString('hex')) % CURVE_N
  currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(buf)

  while (performance.now() - startBenchmark < DURATION_MS) {
    // 1. Base key setup (periodically, or simulated)
    const t0 = performance.now()
    if (attempts % 10000 === 0) {
      globalThis.crypto.getRandomValues(buf)
      baseScalar = BigInt('0x' + Buffer.from(buf).toString('hex')) % CURVE_N
      currentPoint = secp256k1.ProjectivePoint.fromPrivateKey(buf)
    }
    const t1 = performance.now()
    tBaseKeyTotal += (t1 - t0)

    // 2. Point addition
    const t2 = performance.now()
    currentPoint = currentPoint.add(GENERATOR_POINT)
    const rawPub = currentPoint.toRawBytes(false).subarray(1)
    const t3 = performance.now()
    tPointAddTotal += (t3 - t2)

    // 3. Keccak
    const t4 = performance.now()
    const digest = keccak_256(rawPub)
    let body = ''
    for (let k = 12; k < 32; k += 1) body += HEX_TABLE[digest[k]]
    const t5 = performance.now()
    tKeccakTotal += (t5 - t4)

    // 4. Pattern compare (prefix/suffix check)
    const t6 = performance.now()
    const matchesPrefix = body.startsWith(targetPrefix)
    const matchesSuffix = body.endsWith(targetSuffix)
    const isCandidate = matchesPrefix || matchesSuffix
    const t7 = performance.now()
    tPatternCompTotal += (t7 - t6)

    // 5. EIP-55 check (test checksum derivation on candidates or sample)
    const t8 = performance.now()
    if (isCandidate || attempts % 200 === 0) {
      getAddress(`0x${body}`)
    }
    const t9 = performance.now()
    tEip55Total += (t9 - t8)

    // 6. Message passing simulation (JSON serialization / postMessage structure clone)
    const t10 = performance.now()
    if (attempts % 500 === 0) {
      const msg = {
        type: 'progress',
        attempts,
        elapsed: performance.now() - startBenchmark,
        sample: { address: `0x${body}`, prefix: body.slice(0, 4) },
      }
      JSON.stringify(msg)
    }
    const t11 = performance.now()
    tMsgPassTotal += (t11 - t10)

    attempts += 1
  }

  const totalWallTime = performance.now() - startBenchmark
  const measuredStageSum = tBaseKeyTotal + tPointAddTotal + tKeccakTotal + tPatternCompTotal + tEip55Total + tMsgPassTotal
  const attemptsPerSec = Math.round((attempts / totalWallTime) * 1000)

  const pct = (t: number) => ((t / measuredStageSum) * 100).toFixed(2) + '%'
  const perAttemptUs = (t: number) => ((t / attempts) * 1000).toFixed(3) + ' µs'

  console.log(`\n================ VANITY BENCHMARK RESULTS (BASELINE) ================`)
  console.log(`Duration:              ${(totalWallTime / 1000).toFixed(2)} s`)
  console.log(`Attempts:              ${attempts.toLocaleString()}`)
  console.log(`Speed:                 ${attemptsPerSec.toLocaleString()} attempts/sec (1 worker)`)
  console.log(`---------------------------------------------------------------------`)
  console.log(`Stage Breakdown:`)
  console.log(`  1. Base key setup:   ${pct(tBaseKeyTotal).padStart(7)} (${perAttemptUs(tBaseKeyTotal)}/attempt)`)
  console.log(`  2. Point addition:   ${pct(tPointAddTotal).padStart(7)} (${perAttemptUs(tPointAddTotal)}/attempt)`)
  console.log(`  3. Keccak:           ${pct(tKeccakTotal).padStart(7)} (${perAttemptUs(tKeccakTotal)}/attempt)`)
  console.log(`  4. Pattern compare:  ${pct(tPatternCompTotal).padStart(7)} (${perAttemptUs(tPatternCompTotal)}/attempt)`)
  console.log(`  5. EIP-55 check:     ${pct(tEip55Total).padStart(7)} (${perAttemptUs(tEip55Total)}/attempt)`)
  console.log(`  6. Message passing:  ${pct(tMsgPassTotal).padStart(7)} (${perAttemptUs(tMsgPassTotal)}/attempt)`)
  console.log(`=====================================================================\n`)
}

main()
