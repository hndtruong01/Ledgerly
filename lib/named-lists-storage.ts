// lib/named-lists-storage.ts — Local storage persistence and map serialization for named wallet lists
import { z } from 'zod'
import {
  CustomListSchema,
  LIST_MEMBERS_STORAGE_KEY,
  NAMED_LISTS_STORAGE_KEY,
  type NamedListDefinition,
} from '@/lib/named-lists-definitions'

export const makeMemberKey = (chain: string | undefined, address: string): string =>
  `${(chain ?? 'ethereum').trim().toLowerCase() || 'ethereum'}:${address.trim().toLowerCase()}`

export const loadLocalMembersMap = (): Map<string, Set<string>> => {
  const map = new Map<string, Set<string>>()
  if (typeof window === 'undefined') return map
  try {
    const raw = window.localStorage.getItem(LIST_MEMBERS_STORAGE_KEY)
    if (!raw) return map
    const parsed = z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw))
    if (!parsed.success) return map
    for (const [k, ids] of Object.entries(parsed.data)) {
      map.set(k, new Set(ids))
    }
  } catch {}
  return map
}

export const persistLocalMembersMap = (memberListsByKey: ReadonlyMap<string, ReadonlySet<string>>): void => {
  if (typeof window === 'undefined') return
  try {
    const obj: Record<string, string[]> = {}
    for (const [k, set] of memberListsByKey.entries()) {
      if (set.size > 0) obj[k] = Array.from(set)
    }
    window.localStorage.setItem(LIST_MEMBERS_STORAGE_KEY, JSON.stringify(obj))
  } catch {}
}

export const loadCustomListsFromStorage = (): NamedListDefinition[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(NAMED_LISTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = z.array(CustomListSchema).safeParse(JSON.parse(raw))
    if (!parsed.success) return []
    return parsed.data.map((d) => ({ ...d, builtIn: false }))
  } catch {
    return []
  }
}

export const saveCustomListsToStorage = (lists: readonly NamedListDefinition[]): void => {
  if (typeof window === 'undefined') return
  try {
    const customOnly = lists.filter((l) => !l.builtIn)
    window.localStorage.setItem(NAMED_LISTS_STORAGE_KEY, JSON.stringify(customOnly))
  } catch {}
}
