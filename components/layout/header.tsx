// components/layout/header.tsx — Responsive top navigation bar with mobile menu drawer, scrollable nav strip, Gas chip, Ctrl+K, and Sync
'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CloudOff, Menu, RefreshCw, TrendingUp, X } from 'lucide-react'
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false)

  useEffect(() => {
    setMobileMenuOpen(false)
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
    { label: 'Activity', href: '/activity', active: pathname.startsWith('/activity') },
    { label: 'Safe Wizard', href: '/safe-wallet', active: pathname.startsWith('/safe-wallet') },
    { label: 'Wordlist', href: '/wordlist', active: pathname.startsWith('/wordlist') },
    { label: 'Vanity', href: '/vanity', active: pathname.startsWith('/vanity') },
    { label: 'Recover', href: '/recover', active: pathname.startsWith('/recover') },
    { label: 'Settings', href: '/settings', active: pathname.startsWith('/settings') },
  ]

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4 text-sky-400" /> : <Menu className="w-4 h-4 text-sky-400" />}
          </button>

          <Link
            href="/"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Ledgerly
          </Link>
        </div>

        <nav className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs xl:text-sm font-medium text-slate-400 overflow-x-auto">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                item.active
                  ? 'text-slate-100 border-b-2 border-sky-400 font-semibold'
                  : 'hover:text-slate-200'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
              className="hidden md:inline-flex items-center gap-1 text-xs text-amber-400 whitespace-nowrap shrink-0"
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
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Manual write-through sync with MongoDB"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-sky-400 ${
                syncStatus === 'syncing' ? 'animate-spin' : ''
              }`}
            />
            <span className="hidden sm:inline">{syncStatus === 'syncing' ? 'Syncing...' : 'Sync'}</span>
          </button>
        </div>
      </div>

      {/* Quick horizontal swipe navigation strip on phone/tablet */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden flex items-center gap-1.5 px-3 py-2 border-t border-slate-800/80 overflow-x-auto no-scrollbar"
      >
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              item.active
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'bg-slate-900/80 text-slate-300 border border-slate-800/80 hover:text-slate-100'
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {/* Expandable full-width mobile drawer when Menu icon is tapped */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-800 bg-slate-950 px-3 py-3 space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                  item.active
                    ? 'bg-sky-400/15 border-sky-400 text-sky-300'
                    : 'bg-slate-900/70 border-slate-800 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
          {ethTicker && (
            <Link
              href="/markets/ETH"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono tabular-nums"
            >
              <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold">
                <TrendingUp className="w-3.5 h-3.5 text-sky-400" />
                <span>ETH / USDT</span>
              </span>
              <span>
                <strong className="text-slate-100 mr-2">{formatUsdPrice(ethTicker.price)}</strong>
                <span className={ethTicker.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {ethTicker.change24h >= 0 ? '+' : ''}{ethTicker.change24h.toFixed(2)}%
                </span>
              </span>
            </Link>
          )}
        </div>
      )}
    </header>
  )
}
