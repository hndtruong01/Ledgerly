// lib/sheets/in-flight-dedup.ts — Canonical request key and typed in-flight Promise deduplication for read-only Sheet calls
import type { SheetStoreAction } from './client'

const READ_ONLY_ACTIONS: ReadonlySet<SheetStoreAction> = new Set([
  'ping',
  'listIndex',
  'list',
  'listRuns',
  'listByRun',
  'listForCheck',
  'loadProgress',
  'revealSecret',
  'revealSecretsBatch',
])

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const canonicalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalizeValue)
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(value).sort()) {
      const v = value[k]
      if (v !== undefined) out[k] = canonicalizeValue(v)
    }
    return out
  }
  return value
}

export const isReadOnlySheetAction = (action: SheetStoreAction): boolean =>
  READ_ONLY_ACTIONS.has(action)

export const buildSheetRequestKey = (
  scope: string,
  action: string,
  payload: unknown = {},
): string => `${scope}:${action}:${JSON.stringify(canonicalizeValue(payload))}`

export interface InFlightDeduplicator<T> {
  run: (key: string, runner: () => Promise<T>) => Promise<T>
  clear: () => void
  size: () => number
}

export const createInFlightDeduplicator = <T>(): InFlightDeduplicator<T> => {
  const active = new Map<string, Promise<T>>()
  return {
    run: (key: string, runner: () => Promise<T>): Promise<T> => {
      const existing = active.get(key)
      if (existing) return existing
      const nextPromise = runner().finally(() => {
        if (active.get(key) === nextPromise) {
          active.delete(key)
        }
      })
      active.set(key, nextPromise)
      return nextPromise
    },
    clear: (): void => {
      active.clear()
    },
    size: (): number => active.size,
  }
}
