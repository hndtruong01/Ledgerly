// lib/batch-export.ts — Export helpers for generated batch wallets
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'

export const downloadBatchCsv = (items: GeneratedWalletResult[]): void => {
  const rows = items.map((i) => `${i.index},"${i.address}","${i.phrase}"`).join('\n')
  const content = `Index,Address,SeedPhrase\n${rows}`
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `batch-wallets-${Date.now()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export const downloadBatchTxt = (items: GeneratedWalletResult[]): void => {
  const lines = items.map((i) => `#${i.index}\nAddress: ${i.address}\nSeed: ${i.phrase}\n`).join('\n')
  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `batch-wallets-${Date.now()}.txt`
  a.click()
  URL.revokeObjectURL(url)
}
