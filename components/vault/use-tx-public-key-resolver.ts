// components/vault/use-tx-public-key-resolver.ts — React hook for resolving Ethereum transaction hashes to uncompressed public keys
'use client'

import { useCallback, useState } from 'react'
import { resolvePublicKeyFromTxHash } from '@/lib/partial-key-recovery'

export interface TxPublicKeyResolverState {
  readonly targetPublicKey: string
  readonly setTargetPublicKey: (key: string) => void
  readonly targetTxHash: string
  readonly setTargetTxHash: (tx: string) => void
  readonly isResolvingTx: boolean
  readonly txResolveError: string | null
  readonly resolveTxHash: (txHash?: string) => Promise<boolean>
  readonly clearPublicKey: () => void
}

export const useTxPublicKeyResolver = (): TxPublicKeyResolverState => {
  const [targetPublicKey, setTargetPublicKey] = useState<string>('')
  const [targetTxHash, setTargetTxHash] = useState<string>('')
  const [isResolvingTx, setIsResolvingTx] = useState<boolean>(false)
  const [txResolveError, setTxResolveError] = useState<string | null>(null)

  const resolveTxHash = useCallback(async (customTx?: string): Promise<boolean> => {
    const rawTx = (customTx ?? targetTxHash).trim()
    if (!rawTx) {
      setTxResolveError('Please provide an Ethereum transaction hash (0x...)')
      return false
    }
    setIsResolvingTx(true)
    setTxResolveError(null)
    try {
      const res = await resolvePublicKeyFromTxHash(rawTx)
      if (res.uncompressedHex) {
        setTargetPublicKey(res.uncompressedHex)
        setIsResolvingTx(false)
        return true
      }
      setTxResolveError('Failed to recover public key from transaction')
      setIsResolvingTx(false)
      return false
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setTxResolveError(msg)
      setIsResolvingTx(false)
      return false
    }
  }, [targetTxHash])

  const clearPublicKey = useCallback((): void => {
    setTargetPublicKey('')
    setTargetTxHash('')
    setTxResolveError(null)
  }, [])

  return {
    targetPublicKey,
    setTargetPublicKey,
    targetTxHash,
    setTargetTxHash,
    isResolvingTx,
    txResolveError,
    resolveTxHash,
    clearPublicKey,
  }
}
