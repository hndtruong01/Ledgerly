// lib/backup.ts — Vault backup export, download helper, and Zod schema import carrying wallet type ('seed' | 'key'), chainFamily, and addressType
import { z } from 'zod'
import { detectBitcoinAddressType, isValidBitcoinAddress } from '@/lib/btc'
import { isPublicEvmAddress } from '@/lib/rpc'
import { nowVietnamIsoString, toVietnamIsoString } from '@/lib/time-vn'
import type { BackupPreviewSummary, BitcoinAddressType, ChainFamily, VaultBackupPayload, Wallet, WalletType } from '@/types/wallet'

export const LAST_BACKUP_STORAGE_KEY = 'ledgerly.last_backup_at'

export const getLastBackupDateIso = (): string | null => {
  if (typeof window === 'undefined') return null
  try { return window.localStorage.getItem(LAST_BACKUP_STORAGE_KEY) } catch { return null }
}

export const recordBackupExportedNow = (iso?: string): string => {
  const ts = iso ? toVietnamIsoString(iso) : nowVietnamIsoString()
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(LAST_BACKUP_STORAGE_KEY, ts) } catch {}
  }
  return ts
}

const isValidBackupAddress = (addr: string): boolean =>
  isPublicEvmAddress(addr) || isValidBitcoinAddress(addr)

const encryptedRecordSchema = z.object({
  version: z.literal(1),
  algorithm: z.literal('AES-GCM'),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().positive(),
  salt: z.string().min(8),
  iv: z.string().min(8),
  ciphertext: z.string().min(8),
})

const addressTypeSchema = z.enum(['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh'])

const walletSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  batchId: z.string().optional(),
  batchTag: z.string().optional(),
  chain: z.string().min(1),
  chainFamily: z.enum(['evm', 'bitcoin']).optional(),
  addressType: addressTypeSchema.optional(),
  address: z.string().refine(isValidBackupAddress, 'Invalid EVM or Bitcoin address'),
  derivationPath: z.string().min(1),
  type: z.enum(['seed', 'key']).optional(),
  createdAt: z.string().min(1),
  hasSecret: z.boolean(),
  exportedAt: z.string().nullable().optional(),
  verifiedRestore: z.boolean().optional(),
  isInternalBatch: z.boolean().optional(),
  isVaultRecovery: z.boolean().optional(),
})

const trackedAddressSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  chain: z.string().min(1),
  chainFamily: z.enum(['evm', 'bitcoin']).optional(),
  addressType: addressTypeSchema.optional(),
  address: z.string().refine(isValidBackupAddress, 'Invalid EVM or Bitcoin address'),
  derivationPath: z.string().optional(),
  derivationIndex: z.number().int().nonnegative().optional(),
  sourceWalletId: z.string().optional(),
  tracked: z.boolean(),
  createdAt: z.string().min(1),
  isInternalBatch: z.boolean().optional(),
  isVaultRecovery: z.boolean().optional(),
})

const customChainSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  chainId: z.number().int().positive(),
  symbol: z.string().min(1),
  defaultRpcUrl: z.string().url(),
  isCustom: z.boolean().optional(),
})

const tokenSchema = z.object({
  id: z.string().min(1),
  chain: z.string().min(1),
  contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  symbol: z.string().min(1),
  decimals: z.number().int().min(0).max(36),
  name: z.string().optional(),
})

export const vaultBackupSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string().min(1),
  wallets: z.array(walletSchema),
  trackedAddresses: z.array(trackedAddressSchema),
  customChains: z.array(customChainSchema),
  rpcUrls: z.record(z.string(), z.string()),
  tokens: z.array(tokenSchema),
  encryptedVault: z.object({
    vaultVerifier: encryptedRecordSchema.nullable(),
    encryptedSecrets: z.record(z.string(), encryptedRecordSchema),
  }),
})

const resolveBackupWalletType = (w: { type?: WalletType; derivationPath: string }): WalletType => {
  if (w.type === 'key' || w.type === 'seed') return w.type
  if (w.derivationPath === 'vanity/secp256k1' || w.derivationPath.startsWith('key/')) return 'key'
  return 'seed'
}

const resolveBackupChainFamily = (w: { chainFamily?: ChainFamily; chain: string; address: string }): ChainFamily => {
  if (w.chainFamily === 'bitcoin' || w.chainFamily === 'evm') return w.chainFamily
  if (w.chain.toLowerCase() === 'bitcoin' || isValidBitcoinAddress(w.address)) return 'bitcoin'
  return 'evm'
}

export const buildBackupJson = (
  input: Omit<VaultBackupPayload, 'schemaVersion' | 'exportedAt'>
): string => {
  const exportedAt = recordBackupExportedNow()
  const payload: VaultBackupPayload = {
    schemaVersion: 1,
    exportedAt,
    wallets: input.wallets.map((w) => {
      const wType = resolveBackupWalletType(w)
      const chainFamily = resolveBackupChainFamily(w)
      const addressType: BitcoinAddressType | undefined =
        chainFamily === 'bitcoin' ? w.addressType ?? detectBitcoinAddressType(w.address) ?? 'p2wpkh' : undefined
      return {
        id: w.id, label: w.label, ...(w.batchId ? { batchId: w.batchId } : {}), ...(w.batchTag ? { batchTag: w.batchTag } : {}),
        chain: w.chain, chainFamily, ...(addressType ? { addressType } : {}),
        address: w.address, derivationPath: w.derivationPath,
        type: wType, createdAt: w.createdAt, hasSecret: Boolean(input.encryptedVault.encryptedSecrets[w.id]),
        exportedAt, ...(w.verifiedRestore ? { verifiedRestore: true } : {}),
      }
    }),
    trackedAddresses: input.trackedAddresses,
    customChains: input.customChains,
    rpcUrls: input.rpcUrls,
    tokens: input.tokens,
    encryptedVault: {
      vaultVerifier: input.encryptedVault.vaultVerifier,
      encryptedSecrets: input.encryptedVault.encryptedSecrets,
    },
  }
  return JSON.stringify(payload, null, 2)
}

export const downloadVaultBackupFile = (
  input: Omit<VaultBackupPayload, 'schemaVersion' | 'exportedAt'>,
  filenameSuffix?: string
): string => {
  const jsonString = buildBackupJson(input)
  const exportedAt = getLastBackupDateIso() ?? nowVietnamIsoString()
  if (typeof window !== 'undefined') {
    const blob = new Blob([jsonString], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    const suffix = filenameSuffix ? `-${filenameSuffix.replace(/[^a-zA-Z0-9_-]/g, '')}` : ''
    anchor.download = `ledgerly-backup${suffix}-${exportedAt.slice(0, 10)}.json`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }
  return exportedAt
}

export const parseAndValidateBackup = (
  rawJson: string
): { payload: VaultBackupPayload; summary: BackupPreviewSummary } => {
  let parsedUnknown: unknown
  try { parsedUnknown = JSON.parse(rawJson) } catch { throw new Error('Backup file is not valid JSON') }
  const result = vaultBackupSchema.safeParse(parsedUnknown)
  if (!result.success) {
    const firstIssue = result.error.issues[0]
    throw new Error(`Invalid backup schema at ${firstIssue?.path.join('.') || 'root'}: ${firstIssue?.message ?? 'Validation error'}`)
  }
  const normalizedWallets: Wallet[] = result.data.wallets.map((w) => {
    const chainFamily = resolveBackupChainFamily(w)
    const addressType = chainFamily === 'bitcoin' ? w.addressType ?? detectBitcoinAddressType(w.address) ?? 'p2wpkh' : undefined
    return {
      ...w,
      chainFamily,
      ...(addressType ? { addressType } : {}),
      type: resolveBackupWalletType(w),
    }
  })
  const payload: VaultBackupPayload = { ...result.data, wallets: normalizedWallets }
  const seedWalletCount = normalizedWallets.filter((w) => w.type === 'seed').length
  const keyWalletCount = normalizedWallets.filter((w) => w.type === 'key').length
  return {
    payload,
    summary: {
      walletCount: normalizedWallets.length, seedWalletCount, keyWalletCount,
      trackedAddressCount: payload.trackedAddresses.length, customChainCount: payload.customChains.length,
      tokenCount: payload.tokens.length, encryptedSecretCount: Object.keys(payload.encryptedVault.encryptedSecrets).length,
      isVaultUnprotected: payload.encryptedVault.vaultVerifier === null,
    },
  }
}
