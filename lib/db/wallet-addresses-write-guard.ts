// lib/db/wallet-addresses-write-guard.ts — Runtime guard and single canonical server write entrypoint for wallet_addresses collection
import type {
  AnyBulkWriteOperation,
  BulkWriteOptions,
  Collection,
  Document,
  Filter,
  FindOneAndReplaceOptions,
  FindOneAndUpdateOptions,
  InsertManyResult,
  InsertOneOptions,
  InsertOneResult,
  OptionalUnlessRequiredId,
  ReplaceOptions,
  UpdateFilter,
  UpdateOptions,
  UpdateResult,
  WithId,
} from 'mongodb'
import type { WalletAddressDocument } from '@/lib/db/mongo'

export type WalletWriteActionType = 'manual-save' | 'auto-save-on-match' | 'metadata-update'

let activeAuthorizedWriteDepth = 0

const FORBIDDEN_WRITE_METHODS = new Set<string>([
  'insertOne',
  'insertMany',
  'updateOne',
  'updateMany',
  'replaceOne',
  'findOneAndUpdate',
  'findOneAndReplace',
  'bulkWrite',
])

export const assertAuthorizedWalletAddressesWrite = (methodName: string): void => {
  if (activeAuthorizedWriteDepth <= 0) {
    throw new Error(
      `Runtime Guard Violation: Direct wallet_addresses.${methodName}() call is forbidden. All writes must route through writeWalletAddressRecord().`
    )
  }
}

export const wrapWalletAddressesCollectionWithGuard = <TCol extends object>(
  rawCol: TCol
): TCol => {
  return new Proxy(rawCol, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && FORBIDDEN_WRITE_METHODS.has(prop)) {
        return (...args: unknown[]) => {
          assertAuthorizedWalletAddressesWrite(prop)
          const fn: unknown = Reflect.get(target, prop, receiver)
          if (typeof fn === 'function') {
            return fn.apply(target, args)
          }
          return undefined
        }
      }
      const value: unknown = Reflect.get(target, prop, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

export interface AuthorizedWalletAddressWriteInput<TCol extends object, TResult> {
  actionType: WalletWriteActionType
  autoSaveEnabled?: boolean
  execute: (col: TCol) => Promise<TResult>
}

/**
 * Single server-side function capable of executing a write against the `wallet_addresses` MongoDB collection.
 * Enforces explicit actionType and live Auto-Save state before unlocking the collection Proxy for the operation.
 */
export const writeWalletAddressRecord = async <TCol extends object, TResult>(
  col: TCol,
  input: AuthorizedWalletAddressWriteInput<TCol, TResult>
): Promise<TResult> => {
  if (input.actionType === 'auto-save-on-match' && input.autoSaveEnabled !== true) {
    throw new Error('Runtime Guard Violation: Refusing auto-save-on-match write when Auto-Save is OFF.')
  }
  activeAuthorizedWriteDepth += 1
  try {
    return await input.execute(col)
  } finally {
    activeAuthorizedWriteDepth = Math.max(0, activeAuthorizedWriteDepth - 1)
  }
}

export type GuardedCollectionMethods = {
  insertOne: (
    doc: OptionalUnlessRequiredId<WalletAddressDocument>,
    options?: InsertOneOptions
  ) => Promise<InsertOneResult<WalletAddressDocument>>
  insertMany: (
    docs: ReadonlyArray<OptionalUnlessRequiredId<WalletAddressDocument>>,
    options?: BulkWriteOptions
  ) => Promise<InsertManyResult<WalletAddressDocument>>
  updateOne: (
    filter: Filter<WalletAddressDocument>,
    update: UpdateFilter<WalletAddressDocument> | Document[],
    options?: UpdateOptions
  ) => Promise<UpdateResult<WalletAddressDocument>>
  replaceOne: (
    filter: Filter<WalletAddressDocument>,
    replacement: WalletAddressDocument,
    options?: ReplaceOptions
  ) => Promise<UpdateResult<WalletAddressDocument> | Document>
  findOneAndUpdate: (
    filter: Filter<WalletAddressDocument>,
    update: UpdateFilter<WalletAddressDocument>,
    options: FindOneAndUpdateOptions
  ) => Promise<WithId<WalletAddressDocument> | null>
  findOneAndReplace: (
    filter: Filter<WalletAddressDocument>,
    replacement: WalletAddressDocument,
    options: FindOneAndReplaceOptions
  ) => Promise<WithId<WalletAddressDocument> | null>
  bulkWrite: (
    operations: ReadonlyArray<AnyBulkWriteOperation<WalletAddressDocument>>,
    options?: BulkWriteOptions
  ) => Promise<unknown>
}
