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
const activeActionTypeStack: WalletWriteActionType[] = []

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

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const hasUncheckedContractSet = ($set: Record<string, unknown>): boolean => {
  if ($set.contractType === 'pending' || $set.contractType === 'Unchecked') return true
  if (isPlainRecord($set.chainTypes)) {
    for (const val of Object.values($set.chainTypes)) {
      if (val === 'pending' || val === 'Unchecked') return true
    }
  }
  return false
}

const assertUpdatePayloadSafe = (
  methodName: string,
  update: unknown,
  isUpsert: boolean,
  actionType?: WalletWriteActionType,
): void => {
  if (!isPlainRecord(update)) return
  const $set = isPlainRecord(update.$set) ? update.$set : undefined
  if (!$set) return
  if ($set.type === 'watch' && (actionType !== 'metadata-update' || isUpsert)) {
    throw new Error(
      `Runtime Guard Violation: wallet_addresses.${methodName}() cannot $set type "watch" (watch is insert-only; use $setOnInsert or skip existing).`,
    )
  }
  if (actionType !== 'metadata-update' && hasUncheckedContractSet($set)) {
    throw new Error(
      `Runtime Guard Violation: wallet_addresses.${methodName}() cannot $set unclassified contractType ("pending"/"Unchecked"); use $setOnInsert for new rows.`,
    )
  }
}

export const assertSafeWalletAddressesWriteOperation = (
  methodName: string,
  args: readonly unknown[],
  actionType: WalletWriteActionType | undefined = activeActionTypeStack[activeActionTypeStack.length - 1],
): void => {
  if (methodName === 'bulkWrite' && Array.isArray(args[0])) {
    for (const op of args[0]) {
      if (!isPlainRecord(op)) continue
      if (isPlainRecord(op.updateOne)) {
        assertUpdatePayloadSafe(methodName, op.updateOne.update, Boolean(op.updateOne.upsert), actionType)
      } else if (isPlainRecord(op.updateMany)) {
        assertUpdatePayloadSafe(methodName, op.updateMany.update, Boolean(op.updateMany.upsert), actionType)
      } else if (isPlainRecord(op.replaceOne) && isPlainRecord(op.replaceOne.replacement)) {
        if (op.replaceOne.replacement.type === 'watch' && actionType !== 'metadata-update') {
          throw new Error('Runtime Guard Violation: wallet_addresses.bulkWrite() cannot replaceOne with type "watch".')
        }
      }
    }
    return
  }
  if (methodName === 'updateOne' || methodName === 'updateMany' || methodName === 'findOneAndUpdate') {
    const opts = isPlainRecord(args[2]) ? args[2] : undefined
    assertUpdatePayloadSafe(methodName, args[1], Boolean(opts?.upsert), actionType)
    return
  }
  if ((methodName === 'replaceOne' || methodName === 'findOneAndReplace') && isPlainRecord(args[1])) {
    if (args[1].type === 'watch' && actionType !== 'metadata-update') {
      throw new Error(`Runtime Guard Violation: wallet_addresses.${methodName}() cannot replace with type "watch".`)
    }
  }
}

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
          assertSafeWalletAddressesWriteOperation(prop, args)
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

export const writeWalletAddressRecord = async <TCol extends object, TResult>(
  col: TCol,
  input: AuthorizedWalletAddressWriteInput<TCol, TResult>
): Promise<TResult> => {
  if (input.actionType === 'auto-save-on-match' && input.autoSaveEnabled !== true) {
    throw new Error('Runtime Guard Violation: Refusing auto-save-on-match write when Auto-Save is OFF.')
  }
  activeAuthorizedWriteDepth += 1
  activeActionTypeStack.push(input.actionType)
  try {
    return await input.execute(col)
  } finally {
    activeActionTypeStack.pop()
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
