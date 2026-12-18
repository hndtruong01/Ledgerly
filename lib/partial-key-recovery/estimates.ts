// lib/partial-key-recovery/estimates.ts — Live combination count formatting and speed-based time estimation (information only, non-blocking)
import type { KeyRecoverySpeedEstimate } from './recovery-types'

const ZERO_BIGINT = BigInt(0)
const MILLION_BIGINT = BigInt(1000000)

export const formatCombinationCount = (count: bigint): string => {
  if (count < ZERO_BIGINT) return '0'
  if (count < MILLION_BIGINT) {
    return Number(count).toLocaleString('en-US')
  }

  const countStr = count.toString()
  const len = countStr.length

  if (len <= 9) {
    const val = Number(count) / 1e6
    return `${val.toFixed(2)}M`
  }
  if (len <= 12) {
    const val = Number(count) / 1e9
    return `${val.toFixed(2)}B`
  }
  if (len <= 15) {
    const val = Number(count) / 1e12
    return `${val.toFixed(2)}T`
  }

  // Scientific notation for very large spaces (e.g. 16^16 = 1.84e19)
  const exp = len - 1
  const leadDigits = countStr.slice(0, 3)
  const formattedLead = `${leadDigits[0]}.${leadDigits.slice(1)}`
  return `${formattedLead} × 10^${exp}`
}

export const formatRecoveryDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return 'Estimating…'
  }
  if (seconds === 0) return '0s'
  if (seconds < 1) return '< 1s'
  if (seconds < 60) return `~${Math.ceil(seconds)}s`

  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60)
    const secs = Math.round(seconds % 60)
    return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`
  }

  if (seconds < 86400) {
    const hours = (seconds / 3600).toFixed(1)
    return `~${hours} hrs`
  }

  const days = Math.floor(seconds / 86400)
  if (days < 365) {
    return `~${days} days`
  }

  const years = seconds / (86400 * 365.25)
  if (years > 1000) {
    return '> 1,000 years'
  }
  return `~${years.toFixed(1)} years`
}

export const computeSpeedEstimate = (
  totalCombinations: bigint,
  currentOffset: bigint,
  keysPerSec: number,
): KeyRecoverySpeedEstimate => {
  const remainingCombinations =
    totalCombinations > currentOffset ? totalCombinations - currentOffset : ZERO_BIGINT

  let estimatedSeconds = 0

  if (remainingCombinations === ZERO_BIGINT) {
    estimatedSeconds = 0
  } else if (keysPerSec <= 0) {
    estimatedSeconds = Number.POSITIVE_INFINITY
  } else {
    const speedBigInt = BigInt(Math.max(1, Math.floor(keysPerSec)))
    const wholeSeconds = remainingCombinations / speedBigInt
    if (wholeSeconds > BigInt(Number.MAX_SAFE_INTEGER)) {
      estimatedSeconds = Number.POSITIVE_INFINITY
    } else {
      estimatedSeconds = Number(wholeSeconds)
    }
  }

  return {
    totalCombinations,
    remainingCombinations,
    keysPerSec: Math.max(0, keysPerSec),
    estimatedSeconds,
    formattedDuration: formatRecoveryDuration(estimatedSeconds),
    formattedCombinations: formatCombinationCount(totalCombinations),
  }
}
