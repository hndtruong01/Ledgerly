// lib/db/secrets-db.ts — Typed MongoDB collections for wallet_secrets (upserted by userId+family+address) and wallet_secret_audit
import type { Collection, Db } from 'mongodb'
import { getMongoDb } from '@/lib/db/mongo'
import { nowVietnamIsoString } from '@/lib/time-vn'
import type { ChainFamily } from '@/types/wallet'

export interface WalletSecretDocument {
  walletId: string
  userId: string
  family?: ChainFamily
  address?: string
  type: 'seed' | 'key' | 'wif'
  wordCount?: 12 | 24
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
        col.createIndex({ userId: 1, family: 1, address: 1 }, { name: 'idx_wallet_secrets_user_family_address' }),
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
  return db.collection<WalletSecretAuditDocument>('wallet_secret_audit')
}

export const recordSecretAudit = async (walletId: string, ip: string): Promise<void> => {
  try {
    const col = await getWalletSecretAuditCollection()
    await col.insertOne({
      time: nowVietnamIsoString(),
      walletId: walletId.trim(),
      ip: ip.trim().slice(0, 80) || 'unknown',
    })
  } catch {}
}
