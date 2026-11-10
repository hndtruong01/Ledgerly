// lib/db/lists-db.ts — MongoDB collections and CRUD helpers for persistent wallet_lists and wallet_list_members (Sheet + MongoDB wallets)
import type { Collection } from 'mongodb'
import { getMongoDb, getWalletAddressesCollection } from '@/lib/db/mongo'
import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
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

let listIndexesEnsured = false

export const buildListMemberKey = (chain: string, address: string): string =>
  `${chain.trim().toLowerCase() || 'ethereum'}:${address.trim().toLowerCase()}`

export const getWalletListsCollection = async (): Promise<Collection<WalletListDocument>> => {
  const db = await getMongoDb()
  const col = db.collection<WalletListDocument>('wallet_lists')
  if (!listIndexesEnsured) {
    try {
      const membersCol = db.collection<WalletListMemberDocument>('wallet_list_members')
      await Promise.all([
        col.createIndex({ userId: 1, id: 1 }, { unique: true, name: 'idx_wallet_lists_user_id_unique' }),
        membersCol.createIndex(
          { userId: 1, listId: 1, memberKey: 1 },
          { unique: true, name: 'idx_wallet_list_members_user_list_key_unique' },
        ),
        membersCol.createIndex({ userId: 1, memberKey: 1 }, { name: 'idx_wallet_list_members_user_key' }),
      ])
      listIndexesEnsured = true
    } catch {}
  }
  return col
}

export const getWalletListMembersCollection = async (): Promise<Collection<WalletListMemberDocument>> => {
  await getWalletListsCollection()
  const db = await getMongoDb()
  return db.collection<WalletListMemberDocument>('wallet_list_members')
}

export const fetchUserListsAndMembers = async (
  userId: string,
): Promise<{ lists: WalletListDocument[]; memberships: WalletListMemberDocument[] }> => {
  const [listsCol, membersCol] = await Promise.all([
    getWalletListsCollection(),
    getWalletListMembersCollection(),
  ])
  const [lists, memberships] = await Promise.all([
    listsCol.find({ userId }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray(),
    membersCol.find({ userId }, { projection: { _id: 0 } }).toArray(),
  ])
  return { lists, memberships }
}

export const upsertUserWalletList = async (
  userId: string,
  input: { id: string; name: string; color: NamedListColor },
): Promise<WalletListDocument> => {
  const col = await getWalletListsCollection()
  const now = new Date().toISOString()
  const doc: WalletListDocument = {
    userId,
    id: input.id.trim(),
    name: input.name.trim().slice(0, 32),
    color: input.color,
    createdAt: now,
    updatedAt: now,
  }
  await col.updateOne(
    { userId, id: doc.id },
    {
      $set: { name: doc.name, color: doc.color, updatedAt: now },
      $setOnInsert: { userId, id: doc.id, createdAt: now },
    },
    { upsert: true },
  )
  return doc
}

export const deleteUserWalletList = async (userId: string, listId: string): Promise<void> => {
  const [listsCol, membersCol] = await Promise.all([
    getWalletListsCollection(),
    getWalletListMembersCollection(),
  ])
  await Promise.all([
    listsCol.deleteOne({ userId, id: listId }),
    membersCol.deleteMany({ userId, listId }),
  ])
}

export const assignUserWalletListMembers = async (
  userId: string,
  params: { listId: string; mode: 'add' | 'move'; members: readonly ListMemberTargetInput[] },
): Promise<number> => {
  const { listId, mode, members } = params
  const valid = members.filter((m) => m.address.trim().length > 0)
  if (valid.length === 0) return 0
  const membersCol = await getWalletListMembersCollection()
  const now = new Date().toISOString()
  const memberKeys = valid.map((m) => buildListMemberKey(m.chain, m.address))

  if (mode === 'move') {
    await membersCol.deleteMany({
      userId,
      memberKey: { $in: memberKeys },
      listId: { $nin: [listId, 'watchlist', 'address-book'] },
    })
  }

  if (listId !== 'all') {
    await membersCol.bulkWrite(
      valid.map((m) => {
        const address = m.address.trim()
        const addressLower = address.toLowerCase()
        const chain = m.chain.trim().toLowerCase() || 'ethereum'
        const memberKey = buildListMemberKey(chain, address)
        return {
          updateOne: {
            filter: { userId, listId, memberKey },
            update: {
              $set: {
                address,
                addressLower,
                chain,
                ...(m.walletId ? { walletId: m.walletId } : {}),
                updatedAt: now,
              },
              $setOnInsert: { userId, listId, memberKey, createdAt: now },
            },
            upsert: true,
          },
        }
      }),
      { ordered: false },
    )
  }

  try {
    const addrLowers = Array.from(new Set(valid.map((m) => m.address.trim().toLowerCase())))
    const walletCol = await getWalletAddressesCollection()
    if (mode === 'move') {
      await writeWalletAddressRecord(walletCol, {
        actionType: 'metadata-update',
        execute: (c) =>
          c.updateMany(
            { userId, addressLower: { $in: addrLowers } },
            { $set: { listIds: listId === 'all' ? [] : [listId], updatedAt: now } },
          ),
      })
    } else if (listId !== 'all') {
      await writeWalletAddressRecord(walletCol, {
        actionType: 'metadata-update',
        execute: (c) =>
          c.updateMany(
            { userId, addressLower: { $in: addrLowers } },
            { $addToSet: { listIds: listId }, $set: { updatedAt: now } },
          ),
      })
    }
  } catch {}

  return valid.length
}
