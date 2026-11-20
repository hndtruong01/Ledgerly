// lib/sheets/wallets-migrate.ts — 200-batch MongoDB-to-Sheet wallet migration with per-date index verification
import { resolveSheetSpecialScore, sheetListIndex, sheetUpsertWallets, type SheetWalletItem } from '@/lib/sheets/client'
import { isWalletOwnedByStore, recordWalletOrigins } from '@/lib/sheets/wallet-origin'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { Wallet } from '@/types/wallet'

export interface SheetMigrationRefusedWallet { id: string; label: string; address: string; chain: string }
export interface SheetDateCountComparison { date: string; sentCount: number; sheetCount: number; matched: boolean }
export interface SheetMigrationProgress {
  processed: number; total: number; succeeded: number; failed: number
  refusedNoSecret: SheetMigrationRefusedWallet[]; dateComparisons: SheetDateCountComparison[]
  migratedIds?: string[]
  verifiedSheetTotal: number | null; status: 'idle' | 'running' | 'verifying' | 'completed' | 'failed'; message: string
}

const HCMC_PARTS_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
export const toHoChiMinhDateKey = (isoOrDate?: string): string => {
  const trimmed = (isoOrDate ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const parsed = trimmed ? new Date(trimmed) : new Date(), safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const parts = HCMC_PARTS_FMT.formatToParts(safeDate)
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970', m = parts.find((p) => p.type === 'month')?.value ?? '01', d = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${d}`
}

export const selectTestBatchWallets = (
  wallets: readonly Wallet[],
  revealSecretFn: (id: string) => { secret?: string; privateKey?: string; seedPhrase?: string; wif?: string } | null,
  limit: number = 5,
): Wallet[] => {
  const withSecret: Wallet[] = [], withoutSecret: Wallet[] = []
  for (const w of wallets) {
    if (!isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb')) continue
    const p = revealSecretFn(w.id), s = (p?.wif ?? p?.privateKey ?? p?.seedPhrase ?? p?.secret ?? '').trim()
    if (s) withSecret.push(w); else withoutSecret.push(w)
    if (withSecret.length >= limit) break
  }
  return [...withSecret, ...withoutSecret].slice(0, limit)
}

export const migrateMongoWalletsToSheet = async (
  wallets: readonly Wallet[],
  revealSecretFn: (id: string) => { type?: 'watch' | 'seed' | 'key'; secret?: string; privateKey?: string; seedPhrase?: string; wif?: string } | null,
  onProgress?: (progress: SheetMigrationProgress) => void,
): Promise<SheetMigrationProgress> => {
  const mongoOwnedWallets = wallets.filter((w) =>
    isWalletOwnedByStore({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin }, 'mongodb'),
  )
  const total = mongoOwnedWallets.length, refusedNoSecret: SheetMigrationRefusedWallet[] = [], eligibleItems: SheetWalletItem[] = []
  for (const w of mongoOwnedWallets) {
    const secretPayload = revealSecretFn(w.id)
    const secretStr = (secretPayload?.wif ?? secretPayload?.privateKey ?? secretPayload?.seedPhrase ?? secretPayload?.secret ?? '').trim()
    if (!secretStr) {
      refusedNoSecret.push({ id: w.id, label: w.label, address: w.address, chain: w.chain })
      continue
    }
    const secretType: 'seed' | 'key' | 'wif' = secretPayload?.wif ? 'wif' : secretPayload?.type === 'key' || w.type === 'key' ? 'key' : 'seed'
    const createdAt = formatVietnamIsoTimestamp(w.createdAt && w.createdAt.trim() ? w.createdAt.trim() : undefined)
    eligibleItems.push({
      id: w.id, walletId: w.id, label: w.label, chain: w.chain, family: w.chainFamily, address: w.address,
      type: secretType === 'seed' ? 'seed' : 'key', secretType, secret: secretStr,
      ...(w.addressType ? { addressType: w.addressType } : {}), derivationPath: w.derivationPath,
      ...(w.batchId ? { batchId: w.batchId } : {}), ...(w.runId ? { runId: w.runId } : {}),
      tracked: false, ...(w.tags ? { tags: w.tags } : {}), ...(w.listIds ? { listIds: w.listIds } : {}),
      ...(w.notes ? { note: w.notes } : {}), balance: w.balance ?? null, source: 'migration',
      specialScore: resolveSheetSpecialScore({ address: w.address, family: w.chainFamily, specialScore: w.specialScore }),
      createdAt,
    })
  }

  const migratedIds: string[] = []
  const progress: SheetMigrationProgress = {
    processed: refusedNoSecret.length, total, succeeded: 0, failed: refusedNoSecret.length,
    refusedNoSecret, dateComparisons: [], migratedIds, verifiedSheetTotal: null,
    status: eligibleItems.length === 0 ? 'completed' : 'running',
    message: total === 0 ? 'No MongoDB-owned wallets to migrate' : eligibleItems.length === 0 ? `Refused ${refusedNoSecret.length} wallet(s) with no secret; 0 sent.` : `Starting migration of ${eligibleItems.length} wallets (${refusedNoSecret.length} refused without secret)...`,
  }
  onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [], migratedIds: [...migratedIds] })
  if (eligibleItems.length === 0) return progress

  const BATCH_SIZE = 200, sentByDate = new Map<string, number>()
  for (let offset = 0; offset < eligibleItems.length; offset += BATCH_SIZE) {
    const chunk = eligibleItems.slice(offset, offset + BATCH_SIZE), bulkRes = await sheetUpsertWallets(chunk)
    const failedKeys = new Set(bulkRes.failures.map((f) => (f.address ?? '').toLowerCase()).filter(Boolean))
    if (bulkRes.succeeded > 0) {
      for (const item of chunk) {
        if (!failedKeys.has(item.walletId.toLowerCase()) && !failedKeys.has(item.address.toLowerCase())) {
          const dateKey = toHoChiMinhDateKey(item.createdAt)
          sentByDate.set(dateKey, (sentByDate.get(dateKey) ?? 0) + 1)
          migratedIds.push(item.walletId)
          recordWalletOrigins([item.walletId, item.address], 'sheet')
        }
      }
    }
    progress.processed += chunk.length; progress.succeeded += bulkRes.succeeded; progress.failed += bulkRes.failed
    progress.migratedIds = [...migratedIds]
    progress.message = `Uploaded ${progress.processed}/${total} (${progress.succeeded} ok, ${refusedNoSecret.length} refused, ${progress.failed - refusedNoSecret.length} errors)`
    onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [], migratedIds: [...migratedIds] })
  }

  progress.status = 'verifying'; progress.message = 'Verifying Sheet counts per date (Asia/Ho_Chi_Minh)...'
  onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [], migratedIds: [...migratedIds] })
  try {
    const idx = await sheetListIndex()
    if (!idx.ok) throw new Error(idx.error || `HTTP ${idx.status}`)
    const indexByDate = new Map<string, number>(idx.items.map((i) => [toHoChiMinhDateKey(i.date), i.wallets]))
    const allDates = Array.from(new Set([...sentByDate.keys(), ...indexByDate.keys()])).sort()
    const dateComparisons: SheetDateCountComparison[] = allDates.map((date) => {
      const sentCount = sentByDate.get(date) ?? 0, sheetCount = indexByDate.get(date) ?? 0
      return { date, sentCount, sheetCount, matched: sheetCount === sentCount }
    })
    const matchedDates = dateComparisons.filter((d) => d.matched).length
    const verifiedTotal = idx.items.reduce((acc, i) => acc + Math.max(0, i.wallets), 0)
    progress.dateComparisons = dateComparisons; progress.migratedIds = [...migratedIds]; progress.verifiedSheetTotal = verifiedTotal; progress.status = 'completed'
    progress.message = `Completed: ${progress.succeeded} sent, ${refusedNoSecret.length} refused (no secret). Verified ${matchedDates}/${dateComparisons.length} date(s) (${verifiedTotal} total in Sheet).`
  } catch (err: unknown) {
    progress.status = 'completed'
    progress.message = `Sent ${progress.succeeded} (${refusedNoSecret.length} refused), but Sheet verification failed: ${err instanceof Error ? err.message : 'Unknown'}`
  }
  onProgress?.({ ...progress, refusedNoSecret: [...progress.refusedNoSecret], dateComparisons: [...progress.dateComparisons], migratedIds: [...migratedIds] })
  return progress
}
