// lib/batch-export.ts — Export helpers for generated batch wallets (seed phrases and raw private keys)
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'

export const downloadBatchCsv = (items: GeneratedWalletResult[]): void => {
  const rows = items
    .map((i) => `${i.index},"${i.secretType === 'private-key' ? 'Raw Private Key' : 'Seed Phrase'}","${i.address}","${i.phrase}"`)
    .join('\n')
  const content = `Index,Type,Address,Secret\n${rows}`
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
      const typeLabel = i.secretType === 'private-key' ? 'Raw Private Key' : 'Seed Phrase'
      const secretLabel = i.secretType === 'private-key' ? 'Private Key' : 'Seed'
      return `#${i.index} (${typeLabel})\nAddress: ${i.address}\n${secretLabel}: ${i.phrase}\n`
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
