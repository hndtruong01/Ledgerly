// lib/db/lists-db.ts — MongoDB collections and CRUD helpers for persistent wallet_lists and wallet_list_members (single source of truth for list membership)
import type { Collection } from 'mongodb'
import { getMongoDb, getWalletAddressesCollection } from '@/lib/db/mongo'
import { writeWalletAddressRecord } from '@/lib/db/wallet-addresses-write-guard'
import { nowVietnamIsoString } from '@/lib/time-vn'
import type {
  ListMemberTargetInput,
  WalletListDocument,
  WalletListMemberDocument,
} from '@/types/wallet-lists'

export type { ListMemberTargetInput, WalletListDocument, WalletListMemberDocument }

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
  const userFilter = { $or: [{ userId }, { userId: 'site-owner' }, { userId: { $exists: false } }] }
  const [rawLists, rawMemberships] = await Promise.all([
    listsCol.find(userFilter, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray(),
    membersCol.find(userFilter, { projection: { _id: 0 } }).toArray(),
  ])
  const listById = new Map<string, WalletListDocument>()
  for (const l of rawLists) if (l.id) listById.set(l.id, l)
  const memberByKey = new Map<string, WalletListMemberDocument>()
  for (const m of rawMemberships) {
    if (m.listId && (m.memberKey || m.addressLower || m.address)) {
      memberByKey.set(`${m.listId}:${m.memberKey || m.addressLower || m.address}`, m)
    }
  }
  return { lists: Array.from(listById.values()), memberships: Array.from(memberByKey.values()) }
}

export const upsertUserWalletList = async (
  userId: string,
  input: { id: string; name: string; color: WalletListDocument['color'] },
): Promise<WalletListDocument> => {
  const col = await getWalletListsCollection()
  const now = nowVietnamIsoString()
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

const syncDerivedListIdsToWalletAddresses = async (
  _userId: string,
  addrLowers: readonly string[],
): Promise<void> => {
  if (addrLowers.length === 0) return
  const membersCol = await getWalletListMembersCollection()
  const activeMembers = await membersCol
    .find({ addressLower: { $in: Array.from(addrLowers) } }, { projection: { addressLower: 1, listId: 1 } })
    .toArray()
  const derivedMap = new Map<string, string[]>()
  for (const a of addrLowers) derivedMap.set(a, [])
  for (const doc of activeMembers) {
    if (doc.listId && doc.listId !== 'all') {
      const cur = derivedMap.get(doc.addressLower) ?? []
      if (!cur.includes(doc.listId)) cur.push(doc.listId)
      derivedMap.set(doc.addressLower, cur)
    }
  }
  const now = nowVietnamIsoString()
  const walletCol = await getWalletAddressesCollection()
  await writeWalletAddressRecord(walletCol, {
    actionType: 'metadata-update',
    execute: async (c) => {
      for (const [addressLower, listIds] of derivedMap.entries()) {
        await c.updateMany({ addressLower }, { $set: { listIds, updatedAt: now } })
      }
    },
  })
}

export const deleteUserWalletList = async (userId: string, listId: string): Promise<void> => {
  const [listsCol, membersCol] = await Promise.all([
    getWalletListsCollection(),
    getWalletListMembersCollection(),
  ])
  const affected = await membersCol.find({ userId, listId }, { projection: { addressLower: 1 } }).toArray()
  const affectedAddrs = Array.from(new Set(affected.map((m) => m.addressLower).filter(Boolean)))

  await Promise.all([
    listsCol.deleteOne({ userId, id: listId }),
    membersCol.deleteMany({ userId, listId }),
  ])

  if (affectedAddrs.length > 0) {
    try {
      await syncDerivedListIdsToWalletAddresses(userId, affectedAddrs)
    } catch {}
  }
}

export const assignUserWalletListMembers = async (
  userId: string,
  params: { listId: string; mode: 'add' | 'move'; members: readonly ListMemberTargetInput[] },
): Promise<number> => {
  const { listId, mode, members } = params
  const valid = members.filter((m) => m.address.trim().length > 0)
  if (valid.length === 0) return 0
  const membersCol = await getWalletListMembersCollection()
  const now = nowVietnamIsoString()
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
    await syncDerivedListIdsToWalletAddresses(userId, addrLowers)
  } catch {}

  return valid.length
}
