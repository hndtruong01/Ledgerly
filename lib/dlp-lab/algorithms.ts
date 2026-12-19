// lib/dlp-lab/algorithms.ts — Live toy-curve implementations of Linear, BSGS, Pollard's Kangaroo, Pollard's Rho, Pohlig-Hellman + CRT, and secp256k1 complexity calculator
import {
  ecAdd, ecEq, ecMul, ecNeg, gcd, mod, modInv, pointKey,
  type NullableToyPoint, type ToyCurvePreset,
} from './toy-curve'

const ZERO = BigInt(0)
const ONE = BigInt(1)
const TWO = BigInt(2)

export interface DlpAlgorithmResult {
  readonly id: 'linear' | 'bsgs' | 'kangaroo' | 'rho' | 'pohlig-hellman'
  readonly name: string
  readonly complexity: string
  readonly memoryClass: string
  readonly steps: number
  readonly memoryEntries: number
  readonly recoveredK: bigint | null
  readonly verified: boolean
  readonly status: 'solved' | 'not-applicable' | 'cap-reached'
  readonly note: string
}

export interface PohligSubgroupStep {
  readonly prime: string
  readonly exponent: number
  readonly modulus: string
  readonly remainder: string
  readonly steps: number
}

export interface DlpRaceReport {
  readonly curveId: ToyCurvePreset['id']
  readonly targetK: bigint
  readonly results: readonly DlpAlgorithmResult[]
  readonly pohligSteps: readonly PohligSubgroupStep[]
  readonly crtFormula: string | null
}

const ceilSqrtNum = (n: bigint): bigint => {
  if (n <= ONE) return n
  let r = BigInt(Math.ceil(Math.sqrt(Number(n))))
  while (r * r < n) r += ONE
  while ((r - ONE) * (r - ONE) >= n) r -= ONE
  return r
}

export const solveLinearToy = (curve: ToyCurvePreset, target: NullableToyPoint): DlpAlgorithmResult => {
  let cur: NullableToyPoint = curve.generator
  for (let i = 1; i < Number(curve.n); i += 1) {
    if (ecEq(cur, target)) {
      const k = BigInt(i)
      return { id: 'linear', name: 'Linear Search', complexity: 'O(n)', memoryClass: 'O(1)', steps: i, memoryEntries: 1, recoveredK: k, verified: ecEq(ecMul(k, curve.generator, curve.a, curve.p), target), status: 'solved', note: 'Checks 1·G, 2·G, … sequentially' }
    }
    cur = ecAdd(cur, curve.generator, curve.a, curve.p)
  }
  return { id: 'linear', name: 'Linear Search', complexity: 'O(n)', memoryClass: 'O(1)', steps: Number(curve.n), memoryEntries: 1, recoveredK: null, verified: false, status: 'cap-reached', note: 'Exhausted curve order' }
}

export const solveBsgsToy = (curve: ToyCurvePreset, target: NullableToyPoint): DlpAlgorithmResult => {
  const m = ceilSqrtNum(curve.n)
  const table = new Map<string, bigint>()
  let cur: NullableToyPoint = null
  let steps = 0
  for (let j = ZERO; j < m; j += ONE) {
    table.set(pointKey(cur), j)
    cur = ecAdd(cur, curve.generator, curve.a, curve.p)
    steps += 1
  }
  const negMG = ecNeg(ecMul(m, curve.generator, curve.a, curve.p), curve.p)
  let gamma: NullableToyPoint = target
  for (let i = ZERO; i < m; i += ONE) {
    const hit = table.get(pointKey(gamma))
    if (hit !== undefined) {
      const k = mod(i * m + hit, curve.n)
      const ok = ecEq(ecMul(k, curve.generator, curve.a, curve.p), target)
      if (ok) return { id: 'bsgs', name: 'Baby-Step Giant-Step', complexity: 'O(√n)', memoryClass: 'O(√n)', steps: steps + Number(i) + 1, memoryEntries: table.size, recoveredK: k, verified: true, status: 'solved', note: `Deterministic hit · m = ${m.toString()} baby steps` }
    }
    gamma = ecAdd(gamma, negMG, curve.a, curve.p)
    steps += 1
  }
  return { id: 'bsgs', name: 'Baby-Step Giant-Step', complexity: 'O(√n)', memoryClass: 'O(√n)', steps, memoryEntries: table.size, recoveredK: null, verified: false, status: 'cap-reached', note: 'No match within √n table' }
}

export const solveKangarooToy = (curve: ToyCurvePreset, target: NullableToyPoint): DlpAlgorithmResult => {
  const jumpTable = [ONE, TWO, BigInt(4), BigInt(8), BigInt(16), BigInt(3), BigInt(7), BigInt(11)]
  const jumpPts = jumpTable.map((s) => ecMul(s, curve.generator, curve.a, curve.p))
  const pickJump = (pt: NullableToyPoint): number => Number(pt === null ? ZERO : mod(pt.x, BigInt(jumpTable.length)))
  const tameMap = new Map<string, bigint>()
  let tamePt = ecMul(curve.n / TWO, curve.generator, curve.a, curve.p)
  let tameDist = curve.n / TWO
  let wildPt = target
  let wildDist = ZERO
  const maxSteps = Math.max(200, Number(curve.n) * 4)
  let steps = 0

  for (let i = 0; i < maxSteps; i += 1) {
    const ti = pickJump(tamePt)
    tamePt = ecAdd(tamePt, jumpPts[ti], curve.a, curve.p)
    tameDist += jumpTable[ti]
    steps += 1
    if (tamePt !== null && (tamePt.x & BigInt(1)) === ZERO) tameMap.set(pointKey(tamePt), tameDist)

    const wi = pickJump(wildPt)
    wildPt = ecAdd(wildPt, jumpPts[wi], curve.a, curve.p)
    wildDist += jumpTable[wi]
    steps += 1
    if (wildPt !== null && (wildPt.x & BigInt(1)) === ZERO) {
      const tHit = tameMap.get(pointKey(wildPt))
      if (tHit !== undefined) {
        const k = mod(tHit - wildDist, curve.n)
        if (ecEq(ecMul(k, curve.generator, curve.a, curve.p), target)) {
          return { id: 'kangaroo', name: "Pollard's Kangaroo", complexity: 'O(√W)', memoryClass: 'O(1) DP', steps, memoryEntries: tameMap.size, recoveredK: k, verified: true, status: 'solved', note: `Tame/wild DP collision · ${tameMap.size} DPs stored` }
        }
      }
    }
  }
  return { id: 'kangaroo', name: "Pollard's Kangaroo", complexity: 'O(√W)', memoryClass: 'O(1) DP', steps, memoryEntries: tameMap.size, recoveredK: null, verified: false, status: 'cap-reached', note: 'Random walk hit safety cap' }
}

export const solvePollardRhoToy = (curve: ToyCurvePreset, target: NullableToyPoint): DlpAlgorithmResult => {
  const n = curve.n
  const stepFn = (pt: NullableToyPoint, aCoeff: bigint, bCoeff: bigint): [NullableToyPoint, bigint, bigint] => {
    const bucket = pt === null ? 0 : Number(pt.x % BigInt(3))
    if (bucket === 0) return [ecAdd(pt, target, curve.a, curve.p), aCoeff, mod(bCoeff + ONE, n)]
    if (bucket === 1) return [ecAdd(pt, pt, curve.a, curve.p), mod(aCoeff * TWO, n), mod(bCoeff * TWO, n)]
    return [ecAdd(pt, curve.generator, curve.a, curve.p), mod(aCoeff + ONE, n), bCoeff]
  }
  let totalSteps = 0
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const startA = BigInt(attempt * 3 + 1)
    let xPt = ecMul(startA, curve.generator, curve.a, curve.p)
    let a1 = mod(startA, n), b1 = ZERO
    let yPt = xPt, a2 = a1, b2 = b1
    for (let iter = 0; iter < Number(n) * 3; iter += 1) {
      ;[xPt, a1, b1] = stepFn(xPt, a1, b1)
      ;[yPt, a2, b2] = stepFn(yPt, a2, b2)
      ;[yPt, a2, b2] = stepFn(yPt, a2, b2)
      totalSteps += 3
      if (ecEq(xPt, yPt)) {
        const db = mod(b1 - b2, n)
        const da = mod(a2 - a1, n)
        if (db === ZERO) break
        const g = gcd(db, n)
        if (g === ONE) {
          const k = mod(da * modInv(db, n), n)
          if (ecEq(ecMul(k, curve.generator, curve.a, curve.p), target)) {
            return { id: 'rho', name: "Pollard's Rho", complexity: 'O(√n)', memoryClass: 'O(1)', steps: totalSteps, memoryEntries: 2, recoveredK: k, verified: true, status: 'solved', note: `Floyd cycle detection (attempt #${attempt})` }
          }
        }
        break
      }
    }
  }
  return { id: 'rho', name: "Pollard's Rho", complexity: 'O(√n)', memoryClass: 'O(1)', steps: totalSteps, memoryEntries: 2, recoveredK: null, verified: false, status: 'cap-reached', note: 'Cycle hit trivial divisor / cap' }
}

const solveSmallSubgroup = (base: NullableToyPoint, target: NullableToyPoint, order: bigint, a: bigint, p: bigint): { val: bigint; steps: number } => {
  let cur: NullableToyPoint = null
  for (let i = ZERO; i < order; i += ONE) {
    if (ecEq(cur, target)) return { val: i, steps: Number(i) + 1 }
    cur = ecAdd(cur, base, a, p)
  }
  return { val: ZERO, steps: Number(order) }
}

export const solvePohligHellmanToy = (curve: ToyCurvePreset, target: NullableToyPoint): { result: DlpAlgorithmResult; steps: PohligSubgroupStep[]; crtFormula: string | null } => {
  if (curve.isPrimeOrder) {
    return {
      result: { id: 'pohlig-hellman', name: 'Pohlig-Hellman + CRT', complexity: 'O(∑ eᵢ√pᵢ)', memoryClass: 'O(√pᵢ)', steps: 0, memoryEntries: 0, recoveredK: null, verified: false, status: 'not-applicable', note: '0× speedup · prime order has no small subgroups' },
      steps: [],
      crtFormula: null,
    }
  }
  const subSteps: PohligSubgroupStep[] = []
  let totalSteps = 0
  let crtMod = ONE
  let crtVal = ZERO

  for (const fac of curve.factors) {
    const { prime, exponent, primePower } = fac
    const cofactor = curve.n / primePower
    const g0 = ecMul(primePower / prime, ecMul(cofactor, curve.generator, curve.a, curve.p), curve.a, curve.p)
    const gBase = ecMul(cofactor, curve.generator, curve.a, curve.p)
    const qBase = ecMul(cofactor, target, curve.a, curve.p)
    let x = ZERO
    let pPow = ONE
    let facSteps = 0
    for (let e = 0; e < exponent; e += 1) {
      const rem = ecAdd(qBase, ecNeg(ecMul(x, gBase, curve.a, curve.p), curve.p), curve.a, curve.p)
      const h = ecMul(primePower / (pPow * prime), rem, curve.a, curve.p)
      const dlog = solveSmallSubgroup(g0, h, prime, curve.a, curve.p)
      x += dlog.val * pPow
      pPow *= prime
      facSteps += dlog.steps
    }
    totalSteps += facSteps
    subSteps.push({ prime: prime.toString(), exponent, modulus: primePower.toString(), remainder: x.toString(), steps: facSteps })
    const inv = modInv(crtMod, primePower)
    const t = mod((x - crtVal) * inv, primePower)
    crtVal += crtMod * t
    crtMod *= primePower
  }

  const k = mod(crtVal, curve.n)
  const verified = ecEq(ecMul(k, curve.generator, curve.a, curve.p), target)
  const crtFormula = subSteps.map((s) => `k ≡ ${s.remainder} (mod ${s.modulus})`).join('  ·  ') + `  ⇒  k = ${k.toString()}`
  return {
    result: { id: 'pohlig-hellman', name: 'Pohlig-Hellman + CRT', complexity: 'O(∑ eᵢ√pᵢ)', memoryClass: 'O(√pᵢ)', steps: totalSteps, memoryEntries: 1, recoveredK: k, verified, status: verified ? 'solved' : 'cap-reached', note: `Solved ${subSteps.length} tiny subgroups + CRT` },
    steps: subSteps,
    crtFormula,
  }
}

export const runDlpToyRace = (curve: ToyCurvePreset, secretK: bigint): DlpRaceReport => {
  const k = mod(secretK, curve.n) || ONE
  const target = ecMul(k, curve.generator, curve.a, curve.p)
  const linear = solveLinearToy(curve, target)
  const bsgs = solveBsgsToy(curve, target)
  const kangaroo = solveKangarooToy(curve, target)
  const rho = solvePollardRhoToy(curve, target)
  const ph = solvePohligHellmanToy(curve, target)
  return {
    curveId: curve.id,
    targetK: k,
    results: [linear, bsgs, kangaroo, rho, ph.result],
    pohligSteps: ph.steps,
    crtFormula: ph.crtFormula,
  }
}

export interface Secp256k1ComplexityRow {
  readonly algorithm: string
  readonly opsLabel: string
  readonly memoryLabel: string
  readonly statusLabel: string
}

const fmtPow2 = (exp: number): string => {
  if (exp <= 20) return Math.round(Math.pow(2, exp)).toLocaleString()
  return `~2^${exp.toFixed(1)}`
}

const fmtRam = (bytes: number): string => {
  if (bytes < 1024) return `${Math.max(1, Math.round(bytes))} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes < 1024 ** 4) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  return `~2^${(Math.log2(bytes) - 40).toFixed(0)} TB`
}

export const computeSecp256k1Complexity = (rangeBits: number): readonly Secp256k1ComplexityRow[] => {
  const b = Math.max(8, Math.min(256, Math.floor(rangeBits)))
  const half = b / 2
  const bsgsRam = b <= 64 ? fmtRam(Math.pow(2, half) * 96) : `~2^${Math.round(half)} entries`
  return [
    { algorithm: 'Linear Search', opsLabel: `${fmtPow2(b)} keys`, memoryLabel: 'O(1)', statusLabel: b <= 24 ? 'Feasible' : 'Slow / infeasible' },
    { algorithm: 'Baby-Step Giant-Step', opsLabel: `${fmtPow2(half + 1)} ops (max)`, memoryLabel: bsgsRam, statusLabel: b <= 32 ? 'Auto-selected (deterministic)' : 'Exceeds 32-bit RAM cap' },
    { algorithm: "Pollard's Kangaroo", opsLabel: `${fmtPow2(half + 1.07)} jumps`, memoryLabel: 'O(1) DP points', statusLabel: b > 32 && b <= 56 ? 'Auto-selected' : b <= 32 ? 'Superseded by BSGS' : 'Exceeds browser budget' },
    { algorithm: "Pollard's Rho", opsLabel: '2^128 ops (ignores range)', memoryLabel: 'O(1)', statusLabel: 'No range advantage' },
    { algorithm: 'Pohlig-Hellman', opsLabel: '2^256 (0× speedup)', memoryLabel: 'O(1)', statusLabel: 'Blocked (prime order, h=1)' },
  ]
}
