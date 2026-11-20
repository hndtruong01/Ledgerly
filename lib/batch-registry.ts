// lib/batch-registry.ts — Canonical "<prefix>-<batchId>-<index>" label formatter, Batches registry helpers (carrying chainFamily & addressType), and Watch-only batch cleanup

import { toVietnamDateKey } from '@/lib/vietnam-time'
import { hasPositiveBalance, type BitcoinAddressType, type ChainFamily, type RowBalanceState, type UnifiedWalletRow, type WalletBatchRecord, type WalletType } from '@/types/wallet'

const sanitizeToken = (raw: string, fallback: string): string => {
  const cleaned = raw.trim().replace(/[-_\s]+$/g, '').replace(/\s+/g, '-')
  return cleaned || fallback
}

export const createBatchId = (seed?: string): string => {
  if (seed && /^[A-Za-z0-9]{3,16}$/.test(seed.trim())) return seed.trim()
  const stamp = Date.now().toString(36).slice(-5)
  const rand = Math.random().toString(36).slice(2, 5)
  return `b${stamp}${rand}`
}

export const formatCanonicalWalletLabel = (
  prefix: string,
  batchId: string,
  index: number
): string => {
  const cleanPrefix = sanitizeToken(prefix, 'Wallet')
  const cleanBatchId = sanitizeToken(batchId, 'b01').replace(/^-+/, '')
  const safeIndex = Math.max(1, Math.floor(index) || 1)
  return `${cleanPrefix}-${cleanBatchId}-${safeIndex}`
}

export const parseCanonicalLabel = (
  label: string
): { prefix: string; batchId: string; index: number } | null => {
  const trimmed = label.trim()
  const match = trimmed.match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
  if (!match) return null
  return {
    prefix: match[1].trim(),
    batchId: match[2].trim(),
    index: Math.max(1, parseInt(match[3], 10) || 1),
  }
}

export const ensureCanonicalWalletLabel = (params: {
  label?: string
  labelPrefix?: string
  batchId?: string
  batchTag?: string
  index?: number
  existingCount?: number
}): { label: string; batchId: string; batchName: string; index: number } => {
  const rawLabel = (params.label ?? '').trim()
  const parsed = rawLabel ? parseCanonicalLabel(rawLabel) : null
  if (parsed && !params.labelPrefix && !params.batchId) {
    return {
      label: formatCanonicalWalletLabel(parsed.prefix, parsed.batchId, parsed.index),
      batchId: parsed.batchId,
      batchName: parsed.prefix,
      index: parsed.index,
    }
  }
  const prefix = sanitizeToken(
    params.labelPrefix || params.batchTag || rawLabel.replace(/[-_#\s]+\d+$/, '') || 'Wallet',
    'Wallet'
  )
  const batchId = sanitizeToken(params.batchId || prefix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'b01', 'b01')
  const index = params.index ?? (params.existingCount !== undefined ? params.existingCount + 1 : 1)
  return {
    label: formatCanonicalWalletLabel(prefix, batchId, index),
    batchId,
    batchName: (params.batchTag ?? '').trim() || prefix,
    index: Math.max(1, index),
  }
}

export const upsertBatchRecord = (
  batches: WalletBatchRecord[],
  params: {
    batchId: string
    batchName: string
    secretType: WalletType
    chainFamily?: ChainFamily
    addressType?: BitcoinAddressType
    createdAt: string
    countDelta?: number
  }
): WalletBatchRecord[] => {
  const { batchId, batchName, secretType, chainFamily = 'evm', addressType, createdAt, countDelta = 1 } = params
  const idx = batches.findIndex((b) => b.id === batchId)
  if (idx >= 0) {
    const existing = batches[idx]
    const existingFamily = existing.chainFamily ?? 'evm'
    if (existingFamily !== chainFamily || (chainFamily === 'bitcoin' && existing.addressType && addressType && existing.addressType !== addressType)) {
      throw new Error(`Refusing to mix address formats in batch ${batchId} (${existingFamily}${existing.addressType ? `:${existing.addressType}` : ''} vs ${chainFamily}${addressType ? `:${addressType}` : ''})`)
    }
    const updated: WalletBatchRecord = {
      ...existing,
      name: batchName || existing.name,
      chainFamily,
      ...(addressType ? { addressType } : {}),
      count: Math.max(0, existing.count + countDelta),
      backupStatus: 'not_backed_up',
      exportedAt: null,
    }
    const next = [...batches]
    next[idx] = updated
    return next
  }
  const created: WalletBatchRecord = {
    id: batchId,
    name: batchName || batchId,
    createdAt,
    count: Math.max(1, countDelta),
    secretType,
    chainFamily,
    ...(addressType ? { addressType } : {}),
    backupStatus: 'not_backed_up',
    exportedAt: null,
  }
  return [created, ...batches]
}

export const isBatchLabelledWallet = (label: string, batchTag?: string, batchId?: string | null): boolean => {
  if (batchId) return true
  const l = label.trim()
  if (parseCanonicalLabel(l) !== null) return true
  if (/^(Batch-Wallet|Batch|Vanity|Import|Key|Seed)[-_#\s]/i.test(l)) return true
  if (batchTag && /^(Batch-Wallet|Batch|Vanity)/i.test(batchTag.trim())) return true
  return false
}

export interface CleanupBatchGroup {
  batchKey: string
  batchName: string
  rows: UnifiedWalletRow[]
}

export const groupWatchOnlyBatchCleanupCandidates = (
  rows: UnifiedWalletRow[],
  balances: Record<string, RowBalanceState>
): CleanupBatchGroup[] => {
  const groups = new Map<string, CleanupBatchGroup>()
  for (const row of rows) {
    if (row.hasSecret) continue
    const bal = balances[row.rowKey]
    if (hasPositiveBalance(bal)) continue
    if (row.walletType !== 'watch' && row.secretState !== 'watch-only' && row.secretState !== 'missing') continue
    if (!isBatchLabelledWallet(row.label, row.batchTag, row.batchId)) continue

    const parsed = parseCanonicalLabel(row.label)
    const batchKey = row.batchId || parsed?.batchId || row.batchTag || 'Batch-Wallet'
    const batchName = parsed ? `${parsed.prefix} (${parsed.batchId})` : row.batchTag || batchKey
    const existing = groups.get(batchKey)
    if (existing) existing.rows.push(row)
    else groups.set(batchKey, { batchKey, batchName, rows: [row] })
  }
  return Array.from(groups.values()).sort((a, b) => b.rows.length - a.rows.length)
}

export const downloadCleanupAddressesCsv = (rows: UnifiedWalletRow[]): void => {
  if (typeof window === 'undefined' || rows.length === 0) return
  const escapeCell = (val: string): string => `"${val.replace(/"/g, '""')}"`
  const header = 'label,batch,chain,chain_family,address_type,address,type,secret_state,created_at'
  const lines = rows.map((r) =>
    [
      escapeCell(r.label),
      escapeCell(r.batchId ?? r.batchTag),
      escapeCell(r.chain),
      escapeCell(r.chainFamily),
      escapeCell(r.addressType ?? 'evm'),
      escapeCell(r.address),
      escapeCell(r.walletType),
      escapeCell(r.secretState),
      escapeCell(r.createdAt),
    ].join(',')
  )
  const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `ledgerly-cleanup-watch-addresses-${toVietnamDateKey()}.csv`
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}
