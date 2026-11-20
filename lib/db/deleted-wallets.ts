// lib/db/deleted-wallets.ts — MongoDB deleted_wallet_ids registry and address route helpers to prevent recreating deleted or migrated wallets
import type { Collection } from 'mongodb'
import { getMongoDb, type WalletAddressDocument } from '@/lib/db/mongo'
import { nowVietnamIsoString } from '@/lib/time-vn'

export type DeletedWalletReason = 'deleted' | 'migrated_to_sheet'

export interface DeletedWalletIdDocument {
  id: string
  addressLower?: string
  reason: DeletedWalletReason
  deletedAt: string
}

export interface DeletedWalletKeySets {
  deletedIds: Set<string>
  deletedAddresses: Set<string>
  hardDeletedIds: string[]
  migratedIds: string[]
}

let indexesEnsured = false

export const getDeletedWalletIdsCollection = async (): Promise<Collection<DeletedWalletIdDocument>> => {
  const db = await getMongoDb()
  const col = db.collection<DeletedWalletIdDocument>('deleted_wallet_ids')
  if (!indexesEnsured) {
    try {
      await Promise.all([
        col.createIndex({ id: 1 }, { unique: true, name: 'idx_deleted_wallet_ids_id_unique' }),
        col.createIndex({ addressLower: 1 }, { name: 'idx_deleted_wallet_ids_addressLower' }),
      ])
      indexesEnsured = true
    } catch {}
  }
  return col
}

export const recordDeletedWalletIds = async (params: {
  ids?: readonly string[]
  addresses?: readonly string[]
  reason?: DeletedWalletReason
}): Promise<void> => {
  const cleanIds = Array.from(new Set((params.ids ?? []).map((i) => i.trim()).filter(Boolean)))
  const cleanAddrs = Array.from(new Set((params.addresses ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean)))
  if (cleanIds.length === 0 && cleanAddrs.length === 0) return

  const col = await getDeletedWalletIdsCollection()
  const nowIso = nowVietnamIsoString()
  const reason: DeletedWalletReason = params.reason ?? 'deleted'
  const ops = [
    ...cleanIds.map((id, idx) => {
      const addrLower = cleanAddrs[idx]
      return {
        updateOne: {
          filter: { id },
          update: {
            $set: {
              id,
              ...(addrLower ? { addressLower: addrLower } : {}),
              reason,
              deletedAt: nowIso,
            },
          },
          upsert: true,
        },
      }
    }),
    ...cleanAddrs.map((addrLower) => ({
      updateOne: {
        filter: { id: `addr:${addrLower}` },
        update: {
          $set: {
            id: `addr:${addrLower}`,
            addressLower: addrLower,
            reason,
            deletedAt: nowIso,
          },
        },
        upsert: true,
      },
    })),
  ]

  if (ops.length > 0) {
    await col.bulkWrite(ops, { ordered: false }).catch(() => {})
  }
}

export const getDeletedWalletKeySets = async (): Promise<DeletedWalletKeySets> => {
  try {
    const col = await getDeletedWalletIdsCollection()
    const docs = await col.find({}, { projection: { _id: 0, id: 1, addressLower: 1, reason: 1 } }).toArray()
    const deletedIds = new Set<string>()
    const deletedAddresses = new Set<string>()
    const hardDeletedSet = new Set<string>()
    const migratedSet = new Set<string>()
    for (const d of docs) {
      const cleanId = d.id.trim()
      const cleanAddr = d.addressLower?.trim().toLowerCase() ?? ''
      if (cleanId) {
        deletedIds.add(cleanId.toLowerCase())
        const rawKey = cleanId.startsWith('addr:') ? cleanId.slice(5) : cleanId
        if (d.reason === 'migrated_to_sheet') migratedSet.add(rawKey)
        else hardDeletedSet.add(rawKey)
      }
      if (cleanAddr) {
        deletedAddresses.add(cleanAddr)
        if (d.reason === 'migrated_to_sheet') migratedSet.add(cleanAddr)
        else hardDeletedSet.add(cleanAddr)
      }
    }
    return {
      deletedIds,
      deletedAddresses,
      hardDeletedIds: Array.from(hardDeletedSet),
      migratedIds: Array.from(migratedSet),
    }
  } catch {
    return { deletedIds: new Set<string>(), deletedAddresses: new Set<string>(), hardDeletedIds: [], migratedIds: [] }
  }
}

export const isDeletedOrNonMongoTarget = (
  sets: DeletedWalletKeySets,
  params: { id?: string | null; address?: string | null; storageOrigin?: string | null; ownerStore?: string | null },
): boolean => {
  if (params.storageOrigin === 'sheet' || params.ownerStore === 'sheet') return true
  const cleanId = (params.id ?? '').trim().toLowerCase()
  if (cleanId && sets.deletedIds.has(cleanId)) return true
  const cleanAddr = (params.address ?? '').trim().toLowerCase()
  if (cleanAddr && (sets.deletedAddresses.has(cleanAddr) || sets.deletedIds.has(`addr:${cleanAddr}`))) return true
  return false
}

export const filterActiveMongoAddressDocs = async (
  docs: readonly WalletAddressDocument[],
): Promise<{ activeDocs: WalletAddressDocument[]; deletedIds: string[]; migratedIds: string[] }> => {
  const sets = await getDeletedWalletKeySets()
  const activeDocs = docs.filter(
    (d) => !isDeletedOrNonMongoTarget(sets, { id: d.id, address: d.addressLower || d.address }),
  )
  return { activeDocs, deletedIds: sets.hardDeletedIds, migratedIds: sets.migratedIds }
}
