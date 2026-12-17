// lib/addresses/contract-type-merge.ts — Safe classification precedence and watch-safe upsert helpers
import type { WalletAddressDocument } from '@/lib/db/mongo'
import type { StoredContractType } from '@/types/wallet'

export type ClassifiedContractType = 'EOA' | 'Contract' | 'Address' | 'Unknown'

export const isClassifiedContractType = (
  value: StoredContractType | null | undefined,
): value is ClassifiedContractType =>
  value === 'EOA' || value === 'Contract' || value === 'Address' || value === 'Unknown'

export const isUncheckedContractType = (value: unknown): value is 'pending' | 'Unchecked' =>
  value === 'pending' || value === 'Unchecked'

export const resolveMergedContractType = (
  existing?: StoredContractType | null,
  incoming?: StoredContractType | null,
): StoredContractType | undefined => {
  if (isClassifiedContractType(incoming)) return incoming
  if (isClassifiedContractType(existing)) return existing
  return incoming ?? existing ?? undefined
}

export interface WalletUpsertUpdate {
  $set?: Partial<WalletAddressDocument>
  $setOnInsert?: Partial<WalletAddressDocument>
}

export const buildWalletUpsertUpdate = (
  doc: WalletAddressDocument,
  hasExisting: boolean,
): WalletUpsertUpdate => {
  if ((doc.type ?? 'watch') === 'watch') {
    if (!hasExisting) return { $setOnInsert: doc }
    const classifiedChainTypes = doc.chainTypes
      ? Object.entries(doc.chainTypes).filter(([, v]) => isClassifiedContractType(v))
      : []
    const watchSet: Partial<WalletAddressDocument> = {
      chains: doc.chains,
      tags: doc.tags,
      listIds: doc.listIds,
      seenIn: doc.seenIn,
      updatedAt: doc.updatedAt,
      ...(doc.tracked ? { tracked: true, ...(doc.trackedAt ? { trackedAt: doc.trackedAt } : {}) } : {}),
      ...(doc.note ? { note: doc.note } : {}),
      ...(isClassifiedContractType(doc.contractType) ? { contractType: doc.contractType } : {}),
      ...(classifiedChainTypes.length > 0 ? { chainTypes: Object.fromEntries(classifiedChainTypes) } : {}),
    }
    return { $set: watchSet }
  }
  const setFields: Partial<WalletAddressDocument> = { ...doc }
  const setOnInsertFields: Partial<WalletAddressDocument> = {}
  if (!hasExisting) {
    setOnInsertFields.createdAt = doc.createdAt
    delete setFields.createdAt
  }
  if (isUncheckedContractType(setFields.contractType)) {
    if (!hasExisting) setOnInsertFields.contractType = setFields.contractType
    delete setFields.contractType
  }
  if (setFields.chainTypes) {
    const classifiedEntries: Array<[string, StoredContractType]> = []
    const uncheckedEntries: Array<[string, StoredContractType]> = []
    for (const [k, v] of Object.entries(setFields.chainTypes)) {
      if (isUncheckedContractType(v)) uncheckedEntries.push([k, v])
      else classifiedEntries.push([k, v])
    }
    if (uncheckedEntries.length > 0) {
      if (classifiedEntries.length > 0) setFields.chainTypes = Object.fromEntries(classifiedEntries)
      else delete setFields.chainTypes
      if (!hasExisting && classifiedEntries.length === 0) {
        setOnInsertFields.chainTypes = Object.fromEntries(uncheckedEntries)
      }
    }
  }
  return {
    $set: setFields,
    ...(Object.keys(setOnInsertFields).length > 0 ? { $setOnInsert: setOnInsertFields } : {}),
  }
}
