// types/wallet-lists.ts — Types for wallet lists and list memberships
import type { NamedListColor } from '@/types/wallet'

export interface WalletListDocument {
  userId: string
  id: string
  name: string
  color: NamedListColor
  createdAt: string
  updatedAt: string
}

export interface WalletListMemberDocument {
  userId: string
  listId: string
  memberKey: string
  walletId?: string
  address: string
  addressLower: string
  chain: string
  createdAt: string
  updatedAt: string
}

export interface ListMemberTargetInput {
  walletId?: string
  address: string
  chain: string
}
