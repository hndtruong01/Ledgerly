// lib/vietnam-time.ts — Format timestamps in Vietnam time (UTC+7 / Asia/Ho_Chi_Minh)

export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh'
export const VIETNAM_UTC_OFFSET_HOURS = 7
const VIETNAM_OFFSET_MS = VIETNAM_UTC_OFFSET_HOURS * 60 * 60 * 1000

const pad2 = (value: number): string => String(value).padStart(2, '0')
const pad3 = (value: number): string => String(value).padStart(3, '0')

const toEpochMs = (input?: Date | string | number): number => {
  if (input === undefined) return Date.now()
  if (typeof input === 'number') return Number.isFinite(input) ? input : Date.now()
  if (input instanceof Date) {
    const ms = input.getTime()
    return Number.isFinite(ms) ? ms : Date.now()
  }
  const trimmed = input.trim()
  if (!trimmed) return Date.now()
  const ms = Date.parse(trimmed)
  return Number.isFinite(ms) ? ms : Date.now()
}

const getVietnamParts = (epochMs: number): {
  year: number
  month: number
  day: number
  hours: number
  minutes: number
  seconds: number
  millis: number
} => {
  const shifted = new Date(epochMs + VIETNAM_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
    millis: shifted.getUTCMilliseconds(),
  }
}

/** ISO-8601 timestamp with fixed Vietnam +07:00 offset: YYYY-MM-DDTHH:mm:ss.SSS+07:00 */
export const formatVietnamIsoTimestamp = (input?: Date | string | number): string => {
  const p = getVietnamParts(toEpochMs(input))
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hours)}:${pad2(p.minutes)}:${pad2(p.seconds)}.${pad3(p.millis)}+07:00`
}

/** Vietnam calendar date key: YYYY-MM-DD */
export const toVietnamDateKey = (input?: Date | string | number): string => {
  const p = getVietnamParts(toEpochMs(input))
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
}

/** Human-readable Vietnam datetime: DD/MM/YYYY HH:mm:ss */
export const formatVietnamDisplayDateTime = (input: Date | string | number): string => {
  const p = getVietnamParts(toEpochMs(input))
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year} ${pad2(p.hours)}:${pad2(p.minutes)}:${pad2(p.seconds)}`
}
