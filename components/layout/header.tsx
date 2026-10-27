// components/layout/header.tsx — Top navigation bar with Home, Wallets, Activity, Approvals, Send, Wordlist, Vanity, Settings, Gas chip, Ctrl+K, and Sync
'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CloudOff, RefreshCw, TrendingUp } from 'lucide-react'
import { CommandPalette } from '@/components/layout/command-palette'
import { HeaderGasChip } from '@/components/layout/header-gas-chip'
import { fetchMarketDataClient, formatUsdPrice, subscribeMarketSnapshot } from '@/lib/market-client'
import { useWalletStore } from '@/store/wallets'

export const Header = (): React.ReactElement => {
  const pathname: string = usePathname()
  const syncStatus = useWalletStore((state) => state.syncStatus)
  const syncError = useWalletStore((state) => state.syncError)
  const syncWithMongo = useWalletStore((state) => state.syncWithMongo)
  const lastSyncedPathRef = useRef<string | null>(null)
  const [ethTicker, setEthTicker] = useState<{ price: number; change24h: number } | null>(null)

  useEffect(() => {
    if (pathname === '/' || lastSyncedPathRef.current === pathname) return
    lastSyncedPathRef.current = pathname
    void syncWithMongo()
  }, [pathname, syncWithMongo])

  useEffect(() => {
    const unsub = subscribeMarketSnapshot((snap) => {
      const eth = snap?.coins.find((c) => c.symbol === 'ETH')
      if (eth) setEthTicker({ price: eth.price, change24h: eth.change24h })
    })
    if (pathname !== '/') {
      void fetchMarketDataClient(false).catch(() => {})
    }
    return unsub
  }, [pathname])

  const navItems: Array<{ label: string; href: string; active: boolean }> = [
    { label: 'Home', href: '/', active: pathname === '/' },
    { label: 'Markets', href: '/markets', active: pathname.startsWith('/markets') },
    { label: 'Wallets', href: '/wallets', active: pathname.startsWith('/wallets') },
    { label: 'Balances', href: '/balances', active: pathname.startsWith('/balances') },
    { label: 'Activity', href: '/activity', active: pathname.startsWith('/activity') },
    { label: 'Approvals', href: '/approvals', active: pathname.startsWith('/approvals') },
    { label: 'Send', href: '/send', active: pathname.startsWith('/send') },
    { label: 'Safe Wizard', href: '/safe-wallet', active: pathname.startsWith('/safe-wallet') },
    { label: 'Wordlist', href: '/wordlist', active: pathname.startsWith('/wordlist') },
    { label: 'Vanity', href: '/vanity', active: pathname.startsWith('/vanity') },
    { label: 'Settings', href: '/settings', active: pathname.startsWith('/settings') },
  ]

  return (
    <header className="flex items-center justify-between gap-3 sm:gap-5 px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-950/90 backdrop-blur-sm sticky top-0 z-30">
      <Link
        href="/"
        className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
      >
        Ledgerly
      </Link>

      <nav className="flex items-center gap-3.5 sm:gap-5 text-xs sm:text-sm font-medium text-slate-400 overflow-x-auto">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
              item.active
                ? 'text-slate-100 border-b-2 border-sky-400'
                : 'hover:text-slate-200'
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <CommandPalette />
        <HeaderGasChip />

        {ethTicker && (
          <Link
            href="/markets/ETH"
            title="Live ETH/USDT market price"
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono tabular-nums hover:border-slate-700"
          >
            <TrendingUp className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-slate-300 font-semibold">ETH</span>
            <span className="text-slate-100 font-bold">{formatUsdPrice(ethTicker.price)}</span>
            <span className={ethTicker.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {ethTicker.change24h >= 0 ? '+' : ''}{ethTicker.change24h.toFixed(2)}%
            </span>
          </Link>
        )}

        {syncStatus === 'offline' && (
          <span
            className="hidden sm:inline-flex items-center gap-1.5 text-xs text-amber-400 whitespace-nowrap shrink-0"
            title={syncError ?? 'API unreachable; using localStorage offline cache'}
          >
            <CloudOff className="w-3.5 h-3.5" />
            <span>Offline</span>
          </span>
        )}

        <button
          type="button"
          disabled={syncStatus === 'syncing'}
          onClick={() => void syncWithMongo()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Manual write-through sync with MongoDB"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-sky-400 ${
              syncStatus === 'syncing' ? 'animate-spin' : ''
            }`}
          />
          <span>{syncStatus === 'syncing' ? 'Syncing...' : 'Sync'}</span>
        </button>
      </div>
    </header>
  )
}
