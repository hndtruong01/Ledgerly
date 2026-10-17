// lib/db/mongo.ts — Cached MongoDB client for Ledgerly reading MONGODB_URI and MONGODB_DB from env variables only

import { Collection, Db, MongoClient } from 'mongodb'

export interface WalletAddressDocument {
  id: string
  label: string
  chain: string
  address: string
  addressLower: string
  tracked: boolean
  createdAt: string
}

interface GlobalMongoCache {
  clientPromise: Promise<MongoClient> | null
}

const globalForMongo = globalThis as unknown as {
  __ledgerlyMongoCache?: GlobalMongoCache
}

const cache: GlobalMongoCache = globalForMongo.__ledgerlyMongoCache ?? {
  clientPromise: null,
}

globalForMongo.__ledgerlyMongoCache = cache

export const getMongoClient = async (): Promise<MongoClient> => {
  const uri: string | undefined = process.env.MONGODB_URI?.trim()
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not configured')
  }

  if (!cache.clientPromise) {
    const client = new MongoClient(uri)
    cache.clientPromise = client.connect()
  }

  return cache.clientPromise
}

export const getMongoDb = async (): Promise<Db> => {
  const dbName: string | undefined = process.env.MONGODB_DB?.trim()
  if (!dbName) {
    throw new Error('MONGODB_DB environment variable is not configured')
  }

  const client: MongoClient = await getMongoClient()
  return client.db(dbName)
}

export const getWalletAddressesCollection = async (): Promise<
  Collection<WalletAddressDocument>
> => {
  const db: Db = await getMongoDb()
  return db.collection<WalletAddressDocument>('wallet_addresses')
}
