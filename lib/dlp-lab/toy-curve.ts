// lib/dlp-lab/toy-curve.ts — Pure finite-field elliptic curve arithmetic and verified prime/smooth toy curve presets
export interface ToyPoint {
  readonly x: bigint
  readonly y: bigint
}

export type NullableToyPoint = ToyPoint | null

export interface PrimePowerFactor {
  readonly prime: bigint
  readonly exponent: number
  readonly primePower: bigint
}

export interface ToyCurvePreset {
  readonly id: 'smooth-240' | 'prime-271'
  readonly label: string
  readonly equationLabel: string
  readonly p: bigint
  readonly a: bigint
  readonly b: bigint
  readonly n: bigint
  readonly generator: ToyPoint
  readonly isPrimeOrder: boolean
  readonly factors: readonly PrimePowerFactor[]
  readonly summary: string
}

const ZERO = BigInt(0)
const ONE = BigInt(1)
const TWO = BigInt(2)
const THREE = BigInt(3)

export const mod = (a: bigint, m: bigint): bigint => {
  const r = a % m
  return r < ZERO ? r + m : r
}

export const modInv = (a: bigint, m: bigint): bigint => {
  let t = ZERO
  let newT = ONE
  let r = m
  let newR = mod(a, m)
  while (newR !== ZERO) {
    const q = r / newR
    const nextT = t - q * newT
    t = newT
    newT = nextT
    const nextR = r - q * newR
    r = newR
    newR = nextR
  }
  if (r !== ONE) throw new Error('Modular inverse does not exist')
  return t < ZERO ? t + m : t
}

export const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < ZERO ? -a : a
  let y = b < ZERO ? -b : b
  while (y !== ZERO) {
    const tmp = x % y
    x = y
    y = tmp
  }
  return x
}

export const ecEq = (p1: NullableToyPoint, p2: NullableToyPoint): boolean => {
  if (p1 === null || p2 === null) return p1 === p2
  return p1.x === p2.x && p1.y === p2.y
}

export const ecNeg = (pt: NullableToyPoint, prime: bigint): NullableToyPoint =>
  pt === null ? null : { x: pt.x, y: mod(-pt.y, prime) }

export const ecAdd = (
  p1: NullableToyPoint,
  p2: NullableToyPoint,
  a: bigint,
  prime: bigint,
): NullableToyPoint => {
  if (p1 === null) return p2
  if (p2 === null) return p1
  if (p1.x === p2.x && mod(p1.y + p2.y, prime) === ZERO) return null
  const slope = p1.x === p2.x && p1.y === p2.y
    ? mod((THREE * p1.x * p1.x + a) * modInv(TWO * p1.y, prime), prime)
    : mod((p2.y - p1.y) * modInv(p2.x - p1.x, prime), prime)
  const x3 = mod(slope * slope - p1.x - p2.x, prime)
  const y3 = mod(slope * (p1.x - x3) - p1.y, prime)
  return { x: x3, y: y3 }
}

export const ecMul = (
  scalar: bigint,
  pt: NullableToyPoint,
  a: bigint,
  prime: bigint,
): NullableToyPoint => {
  let k = scalar
  if (k < ZERO) {
    k = -k
    pt = ecNeg(pt, prime)
  }
  let res: NullableToyPoint = null
  let addend: NullableToyPoint = pt
  while (k > ZERO) {
    if ((k & ONE) === ONE) res = ecAdd(res, addend, a, prime)
    addend = ecAdd(addend, addend, a, prime)
    k >>= ONE
  }
  return res
}

export const pointKey = (pt: NullableToyPoint): string =>
  pt === null ? 'O' : `${pt.x.toString()},${pt.y.toString()}`

export const TOY_CURVE_PRESETS: readonly ToyCurvePreset[] = [
  {
    id: 'smooth-240',
    label: 'Smooth-Order Toy Curve',
    equationLabel: 'y² = x³ + 7 (mod 239)',
    p: BigInt(239),
    a: ZERO,
    b: BigInt(7),
    n: BigInt(240),
    generator: { x: BigInt(5), y: BigInt(111) },
    isPrimeOrder: false,
    factors: [
      { prime: BigInt(2), exponent: 4, primePower: BigInt(16) },
      { prime: BigInt(3), exponent: 1, primePower: BigInt(3) },
      { prime: BigInt(5), exponent: 1, primePower: BigInt(5) },
    ],
    summary: 'Composite order n = 240 = 2⁴ × 3 × 5 · vulnerable to Pohlig-Hellman',
  },
  {
    id: 'prime-271',
    label: 'Prime-Order Toy Curve',
    equationLabel: 'y² = x³ + x + 4 (mod 251)',
    p: BigInt(251),
    a: ONE,
    b: BigInt(4),
    n: BigInt(271),
    generator: { x: BigInt(0), y: BigInt(2) },
    isPrimeOrder: true,
    factors: [{ prime: BigInt(271), exponent: 1, primePower: BigInt(271) }],
    summary: 'Prime order n = 271 (cofactor 1) · resists Pohlig-Hellman like secp256k1',
  },
]

export const getToyCurvePreset = (id: ToyCurvePreset['id']): ToyCurvePreset =>
  TOY_CURVE_PRESETS.find((c) => c.id === id) ?? TOY_CURVE_PRESETS[0]
