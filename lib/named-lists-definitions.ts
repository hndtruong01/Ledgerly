// lib/named-lists-definitions.ts — Built-in list definitions, identifiers, and validation schemas
import { z } from 'zod'
import type { ChainFamily, NamedListColor } from '@/types/wallet'

export const ALL_WALLETS_LIST_ID = 'all'
export const WATCHLIST_LIST_ID = 'watchlist'
export const ADDRESS_BOOK_LIST_ID = 'address-book'
export const NAMED_LISTS_STORAGE_KEY = 'ledgerly_named_lists_v1'
export const LIST_MEMBERS_STORAGE_KEY = 'ledgerly_named_list_members_v1'
export const LIST_MEMBER_RECORDS_STORAGE_KEY = 'ledgerly_named_list_member_records_v1'

export interface NamedListDefinition {
  id: string
  name: string
  color: NamedListColor
  builtIn: boolean
  createdAt: string
}

export interface NamedListMemberRecord {
  listId: string
  address: string
  chain: string
  walletId?: string | null
  label?: string
}

export interface NamedListTargetItem {
  id?: string | null
  address: string
  chain?: string
  chainFamily?: ChainFamily
  label?: string
  existingListIds?: string[]
}

export const BUILT_IN_NAMED_LISTS: readonly NamedListDefinition[] = [
  { id: WATCHLIST_LIST_ID, name: 'Watchlist', color: 'emerald', builtIn: true, createdAt: '2025-01-01T00:00:00.000Z' },
  { id: ADDRESS_BOOK_LIST_ID, name: 'Address Book', color: 'sky', builtIn: true, createdAt: '2025-01-01T00:00:00.000Z' },
]

export const CustomListSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(32),
  color: z.enum(['emerald', 'sky', 'amber', 'violet', 'rose', 'indigo', 'cyan']),
  createdAt: z.string(),
})

export const ServerListsResponseSchema = z.object({
  ok: z.boolean().optional(),
  lists: z.array(CustomListSchema).optional(),
  memberships: z.array(z.object({
    listId: z.string(),
    memberKey: z.string().optional(),
    walletId: z.string().nullable().optional(),
    address: z.string().optional(),
    addressLower: z.string().optional(),
    chain: z.string().optional(),
  })).optional(),
})
