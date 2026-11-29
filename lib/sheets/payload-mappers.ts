// lib/sheets/payload-mappers.ts — Payload mappers, source/specialScore enrichment, and migration scope filtering for Sheet store
import { markSecretsPresentInCache } from '@/lib/secret-status-client'
import { computeAddressSpecialnessScore } from '@/lib/storage-management'
import { nowVietnamIsoString, toVietnamIsoString } from '@/lib/time-vn'
import type { ChainFamily, PersistedBalanceSnapshot, RemoteAddressDto, Wallet } from '@/types/wallet'
import type { SheetCheckItem, SheetIndexItem, SheetPriceItem, SheetWalletItem } from './client'

export type SheetWalletSource = 'vanity' | 'wordlist' | 'import' | 'recover' | 'migration'
export type MigrationWalletScope = 'vanity-wordlist' | 'all'

const isChainFamily = (v: unknown): v is ChainFamily =>
  v === 'evm' || v === 'bitcoin' || v === 'solana' || v === 'tron' || v === 'ed25519' || v === 'cosmos' || v === 'xrp'

const inferFamilyFromChain = (c: string): ChainFamily =>
  c === 'bitcoin' || c === 'litecoin' || c === 'dogecoin' || c === 'bitcoincash' ? 'bitcoin' : c === 'solana' ? 'solana' : c === 'tron' ? 'tron' : 'evm'

export const resolveSheetWalletSource = (item: {
  source?: string; label?: string; batchId?: string; batchTag?: string; runId?: string; derivationPath?: string; isVaultRecovery?: boolean
}): SheetWalletSource => {
  const s = (item.source ?? '').trim().toLowerCase()
  if (s === 'vanity' || s === 'wordlist' || s === 'import' || s === 'recover' || s === 'migration') return s
  if (item.isVaultRecovery) return 'recover'
  const path = (item.derivationPath ?? '').trim().toLowerCase(), label = (item.label ?? '').trim().toLowerCase()
  const batchTag = (item.batchTag ?? '').trim().toLowerCase(), batchId = (item.batchId ?? '').trim().toLowerCase(), runId = (item.runId ?? '').trim().toLowerCase()
  if (path.startsWith('vanity/') || label.startsWith('v-') || label.startsWith('vanity') || label.startsWith('base58') || batchTag.startsWith('v-') || batchTag.startsWith('vanity') || batchTag.startsWith('base58') || runId.startsWith('run-') || runId.startsWith('b58-run-')) {
    return 'vanity'
  }
  if (label.startsWith('r-') || label.startsWith('recover') || batchTag.startsWith('r-') || batchTag.startsWith('recover') || batchId.startsWith('rec')) {
    return 'recover'
  }
  if (label.startsWith('i-') || label.startsWith('import') || batchTag.startsWith('i-') || batchTag.startsWith('import')) {
    return 'import'
  }
  return 'wordlist'
}

export const resolveSheetSpecialScore = (item: {
  address: string; family?: ChainFamily | string; specialScore?: number
}): number => {
  if (typeof item.specialScore === 'number' && Number.isFinite(item.specialScore)) return item.specialScore
  const fam = item.family === 'evm' || !item.family ? 'evm' : item.family
  return computeAddressSpecialnessScore(item.address, fam).score
}

export const isVanityOrWordlistWallet = (w: Wallet): boolean => {
  if (w.isVaultRecovery) return false
  const src = (w.source ?? '').trim().toLowerCase()
  if (src === 'vanity' || src === 'wordlist') return true
  if (src === 'import' || src === 'recover' || src === 'manual' || src === 'derive' || src === 'safe-wallet') return false
  const label = (w.label ?? '').trim().toLowerCase(), batchTag = (w.batchTag ?? '').trim().toLowerCase()
  const path = (w.derivationPath ?? '').trim().toLowerCase(), runId = (w.runId ?? '').trim().toLowerCase(), id = (w.id ?? '').trim().toLowerCase()
  if (
    label.startsWith('i-') || label.startsWith('import') || label.startsWith('r-') || label.startsWith('recover') ||
    label.startsWith('safe wallet') || label.startsWith('seed-vault') || label.startsWith('derived') ||
    batchTag.startsWith('i-') || batchTag.startsWith('import') || batchTag.startsWith('r-') || batchTag.startsWith('recover') ||
    batchTag.startsWith('safe wallet') || batchTag.startsWith('seed-vault') || batchTag.startsWith('derived')
  ) {
    return false
  }
  return (
    path.startsWith('vanity/') || id.startsWith('wlt-') || id.startsWith('match-') ||
    runId.startsWith('run-') || runId.startsWith('wl-run-') || runId.startsWith('b58-run-') ||
    label.startsWith('v-') || label.startsWith('vanity') || label.startsWith('base58') ||
    label.startsWith('w-') || label.startsWith('wordlist') || label.startsWith('batch-wallet') || label.startsWith('matched-') ||
    batchTag.startsWith('v-') || batchTag.startsWith('vanity') || batchTag.startsWith('w-') || batchTag.startsWith('wordlist') || batchTag.startsWith('batch-wallet')
  )
}

export const filterMigrationWallets = (
  wallets: readonly Wallet[],
  scope: MigrationWalletScope,
  prefixFilter: string = '',
): Wallet[] => {
  const cleanPrefix = prefixFilter.trim().toLowerCase()
  return wallets.filter((w) => {
    if (w.storageOrigin === 'sheet') return false
    if (cleanPrefix) {
      const lbl = w.label.toLowerCase(), tag = (w.batchTag ?? '').toLowerCase(), bid = (w.batchId ?? '').toLowerCase(), src = (w.source ?? '').toLowerCase()
      if (!lbl.startsWith(cleanPrefix) && !tag.startsWith(cleanPrefix) && !bid.startsWith(cleanPrefix) && src !== cleanPrefix) return false
    }
    return scope === 'all' ? true : isVanityOrWordlistWallet(w)
  })
}

export const toSheetWalletPayload = (it: SheetWalletItem): Record<string, unknown> => {
  const walletId = (it.walletId || it.id).trim(), secretType = it.secretType ?? (it.type === 'key' ? 'key' : it.type === 'seed' ? 'seed' : undefined)
  const source: SheetWalletSource = resolveSheetWalletSource({ source: it.source, label: it.label, batchId: it.batchId, derivationPath: it.derivationPath })
  const specialScore: number = resolveSheetSpecialScore({ address: it.address, family: it.family, specialScore: it.specialScore })
  return {
    walletId, id: walletId, label: it.label, chain: it.chain, family: it.family, address: it.address, type: it.type,
    source, specialScore,
    ...(secretType ? { secretType } : {}), ...(it.wordCount ? { wordCount: it.wordCount } : {}), ...(it.secret ? { secret: it.secret.trim() } : {}),
    ...(it.addressType ? { addressType: it.addressType } : {}), ...(it.derivationPath ? { derivationPath: it.derivationPath } : {}),
    ...(it.batchId ? { batchId: it.batchId } : {}), ...(it.runId ? { runId: it.runId } : {}), tracked: Boolean(it.tracked),
    ...(it.tags ? { tags: it.tags } : {}), ...(it.listIds ? { listIds: it.listIds } : {}), ...(it.note ? { note: it.note } : {}), createdAt: toVietnamIsoString(it.createdAt),
  }
}

export const toRemoteAddressDto = (r: Record<string, unknown>): RemoteAddressDto | null => {
  const address = typeof r.address === 'string' ? r.address.trim() : ''
  const walletId = typeof r.walletId === 'string' && r.walletId.trim() ? r.walletId.trim() : typeof r.id === 'string' && r.id.trim() ? r.id.trim() : address
  if (!address || !walletId) return null
  const chain = typeof r.chain === 'string' && r.chain.trim() ? r.chain.trim().toLowerCase() : 'ethereum'
  const chainFamily = isChainFamily(r.family) ? r.family : isChainFamily(r.chainFamily) ? r.chainFamily : inferFamilyFromChain(chain)
  const rawType = typeof r.type === 'string' ? r.type : typeof r.secretType === 'string' ? (r.secretType === 'wif' ? 'key' : r.secretType) : 'watch'
  const type: 'watch' | 'seed' | 'key' = rawType === 'key' || rawType === 'seed' ? rawType : 'watch'
  const derivationPath = typeof r.derivationPath === 'string' && r.derivationPath.trim() ? r.derivationPath.trim() : undefined
  if (type === 'key' || type === 'seed' || r.hasSecret === true || typeof r.secretType === 'string') markSecretsPresentInCache([walletId, address])
  const nowIso = nowVietnamIsoString(), balStr = typeof r.balance === 'number' ? String(r.balance) : typeof r.balance === 'string' ? r.balance.trim() : ''
  const rawCheckedAt = typeof r.lastCheckedAt === 'string' ? r.lastCheckedAt.trim() : '', rawStatus = typeof r.checkStatus === 'string' ? r.checkStatus.trim() : ''
  const isErrStatus = rawStatus === 'rate_limited' || rawStatus === 'timeout' || rawStatus === 'bad_rpc'
  const hasBeenChecked = rawCheckedAt.length > 0 || rawStatus === 'ok' || isErrStatus
  const checkedAt = rawCheckedAt || nowIso, usdtStr = typeof r.usdt === 'number' || typeof r.usdt === 'string' ? String(r.usdt).trim() : '', usdcStr = typeof r.usdc === 'number' || typeof r.usdc === 'string' ? String(r.usdc).trim() : ''
  const ethVal = isErrStatus ? balStr : (balStr || '0'), usdtVal = isErrStatus ? usdtStr : (usdtStr || '0'), usdcVal = isErrStatus ? usdcStr : (usdcStr || '0')
  const balance: PersistedBalanceSnapshot | undefined = hasBeenChecked
    ? { eth: { raw: ethVal, formatted: ethVal }, usdt: { raw: usdtVal, formatted: usdtVal }, usdc: { raw: usdcVal, formatted: usdcVal }, chain, ...(typeof r.symbol === 'string' && r.symbol ? { symbol: r.symbol } : {}), status: rawStatus === 'rate_limited' ? 'rate_limited' : rawStatus === 'timeout' || rawStatus === 'bad_rpc' ? 'error' : (parseFloat(balStr || '0') || 0) > 0 ? 'ok' : 'zero', endpoint: 'sheet', blockNumber: null, checkedAt, ...(isErrStatus ? { lastErrorAt: checkedAt } : {}) }
    : undefined
  const wordCount = r.wordCount === 24 || r.wordCount === '24' ? 24 : r.wordCount === 12 || r.wordCount === '12' ? 12 : undefined
  return {
    id: walletId, label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : walletId,
    chain, chainFamily, address, type, ...(wordCount ? { wordCount } : {}), ...(derivationPath ? { derivationPath } : {}), storageOrigin: 'sheet',
    tracked: Boolean(r.tracked), ...(typeof r.runId === 'string' && r.runId ? { runId: r.runId } : {}),
    ...(typeof r.source === 'string' && r.source ? { source: r.source } : {}), ...(typeof r.specialScore === 'number' ? { specialScore: r.specialScore } : {}),
    ...(balance ? { balance } : {}), createdAt: typeof r.createdAt === 'string' ? r.createdAt : nowIso, updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : checkedAt,
  }
}

export const toSheetIndexItem = (r: Record<string, unknown>): SheetIndexItem | null => {
  const date = typeof r.date === 'string' ? r.date.trim() : ''; if (!date) return null
  return {
    date, fileId: typeof r.fileId === 'string' ? r.fileId.trim() : '', url: typeof r.url === 'string' ? r.url.trim() : '',
    wallets: typeof r.wallets === 'number' ? r.wallets : Number(r.wallets) || 0, runs: typeof r.runs === 'number' ? r.runs : Number(r.runs) || 0,
    checked: typeof r.checked === 'number' ? r.checked : Number(r.checked) || 0, funded: typeof r.funded === 'number' ? r.funded : Number(r.funded) || 0,
  }
}

export const toSheetCheckItem = (r: Record<string, unknown>): SheetCheckItem | null => {
  const walletId = typeof r.walletId === 'string' && r.walletId.trim() ? r.walletId.trim() : typeof r.id === 'string' && r.id.trim() ? r.id.trim() : ''
  const address = typeof r.address === 'string' ? r.address.trim() : ''; if (!walletId || !address) return null
  const chain = typeof r.chain === 'string' && r.chain.trim() ? r.chain.trim().toLowerCase() : 'ethereum'
  return { id: walletId, walletId, address, chain, family: isChainFamily(r.family) ? r.family : inferFamilyFromChain(chain) }
}

export const toSheetPricePayload = (p: SheetPriceItem): { chain: string; price: number; at: string } => ({
  chain: p.chain.trim().toLowerCase(), price: Number.isFinite(p.price) ? p.price : 0, at: toVietnamIsoString(p.at),
})
