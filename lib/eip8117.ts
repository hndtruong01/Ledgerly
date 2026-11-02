// lib/eip8117.ts — ERC-8117 / EIP-8117 leading-zero nibble counter, compressed address formatter (0x0‹n›...), and reactive display toggle state
export const EIP8117_STORAGE_KEY = 'ledgerly.eip8117_compressed.v1'
export const EIP8117_MIN_LEADING_ZEROS = 4

export interface Eip8117AddressParts {
  prefix: string
  zeroCount: number
  remainder: string
  isCompressed: boolean
}

const listeners = new Set<(enabled: boolean) => void>()
let cachedEnabled: boolean | null = null

export const getEip8117Enabled = (): boolean => {
  if (cachedEnabled !== null) return cachedEnabled
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(EIP8117_STORAGE_KEY)
    if (raw === null) {
      cachedEnabled = true
      return true
    }
    cachedEnabled = raw === '1' || raw === 'true'
    return cachedEnabled
  } catch {
    return true
  }
}

export const setEip8117Enabled = (enabled: boolean): void => {
  cachedEnabled = enabled
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(EIP8117_STORAGE_KEY, enabled ? '1' : '0')
    } catch {}
  }
  for (const fn of listeners) fn(enabled)
}

export const subscribeEip8117Enabled = (fn: (enabled: boolean) => void): (() => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export const countLeadingZeroNibbles = (address: string): number => {
  const trimmed = address.trim()
  if (!/^0x[0-9a-fA-F]{10,}$/.test(trimmed)) return 0
  const body = trimmed.slice(2)
  let count = 0
  while (count < body.length && body[count] === '0') {
    count += 1
  }
  return count
}

export const splitEip8117Address = (
  address: string,
  enabled: boolean = true,
  minZeros: number = EIP8117_MIN_LEADING_ZEROS
): Eip8117AddressParts => {
  const trimmed = address.trim()
  const zeroCount = countLeadingZeroNibbles(trimmed)
  if (!enabled || zeroCount < minZeros || !trimmed.toLowerCase().startsWith('0x')) {
    return {
      prefix: trimmed.slice(0, 2),
      zeroCount,
      remainder: trimmed.slice(2),
      isCompressed: false,
    }
  }
  return {
    prefix: '0x0',
    zeroCount,
    remainder: trimmed.slice(2 + zeroCount),
    isCompressed: true,
  }
}

export const formatAddressEip8117 = (
  address: string,
  enabled: boolean = true,
  minZeros: number = EIP8117_MIN_LEADING_ZEROS
): string => {
  const parts = splitEip8117Address(address, enabled, minZeros)
  if (!parts.isCompressed) return address.trim()
  return `${parts.prefix}‹${parts.zeroCount}›${parts.remainder}`
}

export const formatShortAddressEip8117 = (
  address: string,
  enabled: boolean = true,
  headChars: number = 6,
  tailChars: number = 4,
  minZeros: number = EIP8117_MIN_LEADING_ZEROS
): string => {
  const trimmed = address.trim()
  const parts = splitEip8117Address(trimmed, enabled, minZeros)
  if (!parts.isCompressed) {
    if (trimmed.length <= headChars + tailChars + 2) return trimmed
    return `${trimmed.slice(0, headChars)}…${trimmed.slice(-tailChars)}`
  }
  const rem = parts.remainder
  const remHead = Math.max(4, headChars - 2)
  if (rem.length <= remHead + tailChars) {
    return `${parts.prefix}‹${parts.zeroCount}›${rem}`
  }
  return `${parts.prefix}‹${parts.zeroCount}›${rem.slice(0, remHead)}…${rem.slice(-tailChars)}`
}

export const buildLeadingZeroGasContext = (zeroNibbles: number): string => {
  const zeroBytes = Math.floor(zeroNibbles / 2)
  const byteContext =
    zeroBytes > 0
      ? ` (${zeroBytes} zero byte${zeroBytes === 1 ? '' : 's'}, saves ~${zeroBytes * 12} calldata gas per reference)`
      : ''
  return `${zeroNibbles} leading zero nibble${zeroNibbles === 1 ? '' : 's'} — recognized gas-optimization pattern used by contracts like Uniswap V4's deployment address style, saves calldata gas on repeated byte reads${byteContext}`
}
