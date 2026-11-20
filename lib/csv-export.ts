// lib/csv-export.ts — Client-side CSV export helpers for balances and transaction history
import { toVietnamDateKey } from '@/lib/vietnam-time'
import type { AddressChainBalanceRow } from '@/types/wallet'

const escapeCsvCell = (value: string | number | null | undefined): string => {
  const raw = value === null || value === undefined ? '' : String(value)
  if (raw.includes(',') || raw.includes('"') || raw.includes('\n')) {
    return `"${raw.replace(/"/g, '""')}"`
  }
  return raw
}

export const triggerCsvDownload = (csvContent: string, filename: string): void => {
  if (typeof window === 'undefined') return
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export interface BalanceCsvExportItem {
  label: string
  chain: string
  address: string
  nativeSymbol: string
  nativeFormatted: string
  tokensSummary: string
  blockNumber: number | string
  updatedAt: string
}

export const exportBalancesToCsv = (
  items: BalanceCsvExportItem[],
  filename = `ledgerly-balances-${toVietnamDateKey()}.csv`
): void => {
  const headers = ['Label', 'Chain', 'Address', 'Native Symbol', 'Native Balance', 'Tokens', 'Block Number', 'Updated At']
  const lines = [
    headers.join(','),
    ...items.map((item) =>
      [
        escapeCsvCell(item.label),
        escapeCsvCell(item.chain),
        escapeCsvCell(item.address),
        escapeCsvCell(item.nativeSymbol),
        escapeCsvCell(item.nativeFormatted),
        escapeCsvCell(item.tokensSummary),
        escapeCsvCell(item.blockNumber),
        escapeCsvCell(item.updatedAt),
      ].join(',')
    ),
  ]
  triggerCsvDownload(lines.join('\n'), filename)
}

export const buildBalanceCsvItemsFromRows = (
  targets: Array<{ rowKey: string; label: string; chain: string; address: string }>,
  rowsState: Record<string, AddressChainBalanceRow>,
  defaultNativeSymbol = 'ETH'
): BalanceCsvExportItem[] => {
  return targets.map((t) => {
    const r = rowsState[t.rowKey]
    const tokensSummary = (r?.tokenBalances ?? [])
      .map((tb) => `${tb.formatted ?? '0.0000'} ${tb.symbol}`)
      .join(' | ')
    return {
      label: t.label,
      chain: t.chain,
      address: t.address,
      nativeSymbol: r?.nativeSymbol ?? defaultNativeSymbol,
      nativeFormatted: r?.nativeFormatted ?? '0.0000',
      tokensSummary,
      blockNumber: r?.blockNumber ?? '',
      updatedAt: r?.updatedAt ?? '',
    }
  })
}

export interface TransactionCsvExportItem {
  timestampIso: string
  chain: string
  walletLabel: string
  direction: string
  counterparty: string
  assetSymbol: string
  amountFormatted: string
  hash: string
}

export const exportTransactionsToCsv = (
  items: TransactionCsvExportItem[],
  filename = `ledgerly-transactions-${toVietnamDateKey()}.csv`
): void => {
  const headers = ['Timestamp', 'Chain', 'Wallet Label', 'Direction', 'Counterparty', 'Asset', 'Amount', 'Tx Hash']
  const lines = [
    headers.join(','),
    ...items.map((tx) =>
      [
        escapeCsvCell(tx.timestampIso),
        escapeCsvCell(tx.chain),
        escapeCsvCell(tx.walletLabel),
        escapeCsvCell(tx.direction),
        escapeCsvCell(tx.counterparty),
        escapeCsvCell(tx.assetSymbol),
        escapeCsvCell(tx.amountFormatted),
        escapeCsvCell(tx.hash),
      ].join(',')
    ),
  ]
  triggerCsvDownload(lines.join('\n'), filename)
}
