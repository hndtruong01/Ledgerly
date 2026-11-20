// lib/time-vn.ts — Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7) ISO-8601 timestamp helpers for all persisted records

export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh'
export const VN_UTC_OFFSET_HOURS = 7
export const VN_UTC_OFFSET_MS = VN_UTC_OFFSET_HOURS * 60 * 60 * 1000
export const VN_UTC_OFFSET_SUFFIX = '+07:00'

const pad2 = (n: number): string => String(n).padStart(2, '0')
const pad3 = (n: number): string => String(n).padStart(3, '0')

const resolveEpochMs = (input?: Date | number | string): number => {
  if (input instanceof Date) {
    const t = input.getTime()
    return Number.isFinite(t) ? t : Date.now()
  }
  if (typeof input === 'number') {
    return Number.isFinite(input) ? input : Date.now()
  }
  if (typeof input === 'string' && input.trim()) {
    const parsed = Date.parse(input.trim())
    return Number.isFinite(parsed) ? parsed : Date.now()
  }
  return Date.now()
}

export const toVietnamIsoString = (input?: Date | number | string): string => {
  const shifted = new Date(resolveEpochMs(input) + VN_UTC_OFFSET_MS)
  const y = shifted.getUTCFullYear()
  const mo = pad2(shifted.getUTCMonth() + 1)
  const d = pad2(shifted.getUTCDate())
  const h = pad2(shifted.getUTCHours())
  const mi = pad2(shifted.getUTCMinutes())
  const s = pad2(shifted.getUTCSeconds())
  const ms = pad3(shifted.getUTCMilliseconds())
  return `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}${VN_UTC_OFFSET_SUFFIX}`
}

export const nowVietnamIsoString = (): string => toVietnamIsoString(Date.now())

export const toVietnamDateKey = (input?: Date | number | string): string =>
  toVietnamIsoString(input).slice(0, 10)
