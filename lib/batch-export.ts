// lib/batch-export.ts — Export, filtering, and pinned rolling-buffer helpers for generated batch wallets (with chainFamily, addressType, and WIF/Key/Seed format labels)
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'

const describeExportSecretFormat = (item: GeneratedWalletResult): {
  chainFamily: 'evm' | 'bitcoin'
  addressType: string
  derivationPath: string
  secretFormatLabel: string
  shortSecretLabel: string
} => {
  const chainFamily = item.chainFamily ?? 'evm'
  const isPrivateKey = item.secretType === 'private-key'
  if (chainFamily === 'bitcoin') {
    const addrType = item.addressType ?? 'p2wpkh'
    return {
      chainFamily: 'bitcoin',
      addressType: addrType,
      derivationPath: item.derivationPath ?? (isPrivateKey ? `wif/${addrType}` : "m/84'/0'/0'/0/0"),
      secretFormatLabel: isPrivateKey ? 'WIF Private Key' : 'BIP-39 Seed Phrase',
      shortSecretLabel: isPrivateKey ? 'WIF' : 'Seed',
    }
  }
  return {
    chainFamily: 'evm',
    addressType: 'secp256k1',
    derivationPath: item.derivationPath ?? (isPrivateKey ? 'key/secp256k1' : "m/44'/60'/0'/0/0"),
    secretFormatLabel: isPrivateKey ? 'Raw Hex Private Key' : 'BIP-39 Seed Phrase',
    shortSecretLabel: isPrivateKey ? 'Key' : 'Seed',
  }
}

export const downloadBatchCsv = (items: GeneratedWalletResult[]): void => {
  const rows = items
    .map((i) => {
      const meta = describeExportSecretFormat(i)
      return `${i.index},"${meta.chainFamily}","${meta.addressType}","${meta.derivationPath}","${meta.secretFormatLabel}","${i.address}","${i.phrase}"`
    })
    .join('\n')
  const content = `Index,ChainFamily,AddressType,DerivationPath,SecretFormat,Address,Secret\n${rows}`
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `batch-wallets-${Date.now()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export const downloadBatchTxt = (items: GeneratedWalletResult[]): void => {
  const lines = items
    .map((i) => {
      const meta = describeExportSecretFormat(i)
      return `#${i.index} [${meta.chainFamily.toUpperCase()} · ${meta.addressType} · ${meta.secretFormatLabel}]\nDerivation Path: ${meta.derivationPath}\nAddress: ${i.address}\n${meta.shortSecretLabel}: ${i.phrase}\n`
    })
    .join('\n')
  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `batch-wallets-${Date.now()}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

export const formatBatchClipboardText = (items: GeneratedWalletResult[]): string =>
  items
    .map((i) => {
      const meta = describeExportSecretFormat(i)
      return `${i.index}\t${meta.chainFamily}\t${meta.addressType}\t${meta.derivationPath}\t${meta.shortSecretLabel}\t${i.address}\t${i.phrase}`
    })
    .join('\n')

/**
 * Filters generated wallet rows by address text (matches prefix, suffix, or contains, case-insensitive).
 */
export const filterBatchItemsByAddress = (
  items: GeneratedWalletResult[],
  query: string
): GeneratedWalletResult[] => {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter((item) => {
    const addr = item.address.toLowerCase()
    const withoutOx = addr.startsWith('0x') ? addr.slice(2) : addr
    return (
      addr.startsWith(q) ||
      addr.endsWith(q) ||
      addr.includes(q) ||
      withoutOx.startsWith(q) ||
      withoutOx.endsWith(q)
    )
  })
}

/**
 * Retains up to `cap` items in the rolling buffer while guaranteeing that all ticked (`pinnedIndices`) rows
 * are pinned and never evicted. Only unticked older rows are discarded when the buffer exceeds `cap`.
 */
export const retainRollingBufferWithPinned = (
  combined: GeneratedWalletResult[],
  pinnedIndices: ReadonlySet<number>,
  cap: number
): { retained: GeneratedWalletResult[]; evictedCount: number } => {
  if (combined.length <= cap) {
    return { retained: combined, evictedCount: 0 }
  }
  const pinned: GeneratedWalletResult[] = []
  const unpinned: GeneratedWalletResult[] = []
  for (const item of combined) {
    if (pinnedIndices.has(item.index)) pinned.push(item)
    else unpinned.push(item)
  }
  const unpinnedSlots = Math.max(0, cap - pinned.length)
  const keptUnpinned = unpinnedSlots > 0 ? unpinned.slice(unpinned.length - unpinnedSlots) : []
  const evictedCount = unpinned.length - keptUnpinned.length
  const keptSet = new Set<number>([...pinned.map((i) => i.index), ...keptUnpinned.map((i) => i.index)])
  const retained = combined.filter((item) => keptSet.has(item.index))
  return { retained, evictedCount }
}
