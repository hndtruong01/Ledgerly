// lib/db/secrets-db.ts — Typed MongoDB collections for wallet_secrets and wallet_secret_audit
import type { Collection, Db } from 'mongodb'
import { getMongoDb } from '@/lib/db/mongo'

export interface WalletSecretDocument {
  walletId: string
  userId: string
  type: 'seed' | 'key' | 'wif'
  secret: string
  createdAt: string
  updatedAt?: string
}

export interface WalletSecretAuditDocument {
  time: string
  walletId: string
  ip: string
}

let secretsIndexesEnsured = false

export const getWalletSecretsCollection = async (): Promise<Collection<WalletSecretDocument>> => {
  const db: Db = await getMongoDb()
  const col = db.collection<WalletSecretDocument>('wallet_secrets')
  if (!secretsIndexesEnsured) {
    try {
      await Promise.all([
        col.createIndex({ walletId: 1, userId: 1 }, { unique: true, name: 'idx_wallet_secrets_wallet_user_unique' }),
        col.createIndex({ userId: 1 }, { name: 'idx_wallet_secrets_user' }),
        col.createIndex({ walletId: 1 }, { name: 'idx_wallet_secrets_wallet' }),
      ])
      secretsIndexesEnsured = true
    } catch {}
  }
  return col
}

export const getWalletSecretAuditCollection = async (): Promise<Collection<WalletSecretAuditDocument>> => {
  const db: Db = await getMongoDb()
  const col = db.collection<WalletSecretAuditDocument>('wallet_secret_audit')
  return col
}

export const recordSecretAudit = async (walletId: string, ip: string): Promise<void> => {
  try {
    const col = await getWalletSecretAuditCollection()
    const doc: WalletSecretAuditDocument = {
      time: new Date().toISOString(),
      walletId: walletId.trim(),
      ip: ip.trim().slice(0, 80) || 'unknown',
    }
    await col.insertOne(doc)
  } catch {}
}
