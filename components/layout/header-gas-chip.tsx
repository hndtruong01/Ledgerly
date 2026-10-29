// components/layout/header-gas-chip.tsx — Ethereum gas price chip polled every 30 seconds while document is visible
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Fuel } from 'lucide-react'
import { formatUnits } from 'viem'
import { executeHardenedRpcCall } from '@/lib/rpc'
import { selectRpcUrls, useWalletStore } from '@/store/wallets'

const GAS_POLL_INTERVAL_MS = 30_000

export const HeaderGasChip = ({ visible = true }: { visible?: boolean }): React.ReactElement | null => {
  const rpcUrls = useWalletStore(selectRpcUrls)
  const [gwei, setGwei] = useState<string | null>(null)

  const pollGasPrice = useCallback(async (): Promise<void> => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    try {
      const { resultHex } = await executeHardenedRpcCall({
        chain: 'ethereum',
        method: 'eth_gasPrice',
        rpcParams: [],
        userRpcMap: rpcUrls,
        timeoutMs: 5_000,
      })
      const wei = BigInt(resultHex || '0x0')
      if (wei > BigInt(0)) {
        const val = Number(formatUnits(wei, 9))
        setGwei(val < 1 ? val.toFixed(2) : val.toFixed(1))
      }
    } catch {}
  }, [rpcUrls])

  useEffect(() => {
    void pollGasPrice()
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void pollGasPrice()
      }
    }, GAS_POLL_INTERVAL_MS)

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        void pollGasPrice()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [pollGasPrice])

  if (!visible) return null

  return (
    <div
      title="Ethereum Mainnet gas price (polled every 30s while visible)"
      className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono tabular-nums text-slate-300 shrink-0 whitespace-nowrap"
    >
      <Fuel className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>{gwei ? `${gwei} Gwei` : '— Gwei'}</span>
    </div>
  )
}
