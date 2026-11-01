// components/layout/header.tsx — Zero-overflow responsive top navigation bar with ResizeObserver More dropdown, priority price-chip hiding, and <1024px hamburger drawer
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronDown, CloudOff, Menu, RefreshCw, TrendingUp, X } from 'lucide-react'
import { CommandPalette } from '@/components/layout/command-palette'
import { HeaderGasChip } from '@/components/layout/header-gas-chip'
import { fetchMarketDataClient, formatUsdPrice, subscribeMarketSnapshot } from '@/lib/market-client'
import { useWalletStore } from '@/store/wallets'

const MORE_BTN_WIDTH_PX = 76
const GAS_CHIP_EST_WIDTH_PX = 98
const ETH_CHIP_EST_WIDTH_PX = 164
const NAV_GAP_PX = 16

export const Header = (): React.ReactElement => {
  const pathname: string = usePathname()
  const syncStatus = useWalletStore((state) => state.syncStatus)
  const syncError = useWalletStore((state) => state.syncError)
  const syncWithMongo = useWalletStore((state) => state.syncWithMongo)
  const lastSyncedPathRef = useRef<string | null>(null)

  const [ethTicker, setEthTicker] = useState<{ price: number; change24h: number } | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false)
  const [visibleNavCount, setVisibleNavCount] = useState<number>(9)
  const [showGasChip, setShowGasChip] = useState<boolean>(true)
  const [showEthChip, setShowEthChip] = useState<boolean>(true)

  const rowRef = useRef<HTMLDivElement | null>(null)
  const leftRef = useRef<HTMLDivElement | null>(null)
  const baseRightRef = useRef<HTMLDivElement | null>(null)
  const measureNavRef = useRef<HTMLDivElement | null>(null)
  const moreMenuRef = useRef<HTMLDivElement | null>(null)

  const navItems = useMemo(
    () => [
      { label: 'Home', href: '/', active: pathname === '/' },
      { label: 'Markets', href: '/markets', active: pathname.startsWith('/markets') },
      { label: 'Wallets', href: '/wallets', active: pathname.startsWith('/wallets') },
      { label: 'Activity', href: '/activity', active: pathname.startsWith('/activity') },
      { label: 'Safe Wizard', href: '/safe-wallet', active: pathname.startsWith('/safe-wallet') },
      { label: 'Wordlist', href: '/wordlist', active: pathname.startsWith('/wordlist') },
      { label: 'Vanity', href: '/vanity', active: pathname.startsWith('/vanity') },
      { label: 'Recover', href: '/recover', active: pathname.startsWith('/recover') },
      { label: 'Settings', href: '/settings', active: pathname.startsWith('/settings') },
    ],
    [pathname]
  )

  useEffect(() => {
    setMobileMenuOpen(false)
    setMoreMenuOpen(false)
    if (pathname === '/' || lastSyncedPathRef.current === pathname) return
    lastSyncedPathRef.current = pathname
    void syncWithMongo()
  }, [pathname, syncWithMongo])

  useEffect(() => {
    const unsub = subscribeMarketSnapshot((snap) => {
      const eth = snap?.coins.find((c) => c.symbol === 'ETH')
      if (eth) setEthTicker({ price: eth.price, change24h: eth.change24h })
    })
    if (pathname !== '/') void fetchMarketDataClient(false).catch(() => {})
    return unsub
  }, [pathname])

  useEffect(() => {
    if (!moreMenuOpen) return
    const onDocClick = (e: MouseEvent): void => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) setMoreMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [moreMenuOpen])

  const recomputeOverflow = useCallback((): void => {
    const rowEl = rowRef.current
    const leftEl = leftRef.current
    const rightEl = baseRightRef.current
    const measureEl = measureNavRef.current
    if (!rowEl || !leftEl || !rightEl || !measureEl) return

    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280
    if (viewportW < 1024) {
      setShowEthChip(false)
      setShowGasChip(false)
      setVisibleNavCount(0)
      return
    }

    const rowWidth = rowEl.clientWidth
    const leftWidth = leftEl.offsetWidth
    const baseRightWidth = rightEl.offsetWidth
    const itemEls = Array.from(measureEl.children) as HTMLElement[]
    const itemWidths = itemEls.map((el) => Math.ceil(el.getBoundingClientRect().width))
    const totalAllNavWidth = itemWidths.reduce((acc, w, idx) => acc + w + (idx > 0 ? NAV_GAP_PX : 0), 0)
    const freeWithoutChips = Math.max(0, rowWidth - leftWidth - baseRightWidth - 40)

    // Priority rule: hide ETH and Gas price chips FIRST when space is tight, before hiding any nav items
    const canFitAllWithBothChips = totalAllNavWidth + GAS_CHIP_EST_WIDTH_PX + ETH_CHIP_EST_WIDTH_PX + 16 <= freeWithoutChips
    const canFitAllWithGasOnly = totalAllNavWidth + GAS_CHIP_EST_WIDTH_PX + 8 <= freeWithoutChips

    const nextShowEth = Boolean(ethTicker) && canFitAllWithBothChips
    const nextShowGas = canFitAllWithBothChips || canFitAllWithGasOnly
    setShowEthChip(nextShowEth)
    setShowGasChip(nextShowGas)

    const reservedChipW = (nextShowGas ? GAS_CHIP_EST_WIDTH_PX : 0) + (nextShowEth ? ETH_CHIP_EST_WIDTH_PX : 0)
    const navBudget = Math.max(0, freeWithoutChips - reservedChipW)

    if (totalAllNavWidth <= navBudget) {
      setVisibleNavCount(itemWidths.length)
      return
    }

    const budgetWithMore = Math.max(0, navBudget - MORE_BTN_WIDTH_PX)
    let used = 0
    let count = 0
    for (let i = 0; i < itemWidths.length; i += 1) {
      const add = itemWidths[i] + (i > 0 ? NAV_GAP_PX : 0)
      if (used + add <= budgetWithMore) {
        used += add
        count += 1
      } else {
        break
      }
    }
    setVisibleNavCount(Math.max(1, count))
  }, [ethTicker])

  useEffect(() => {
    recomputeOverflow()
    const rowEl = rowRef.current
    if (!rowEl || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', recomputeOverflow)
      return () => window.removeEventListener('resize', recomputeOverflow)
    }
    const obs = new ResizeObserver(() => recomputeOverflow())
    obs.observe(rowEl)
    window.addEventListener('resize', recomputeOverflow)
    return () => {
      obs.disconnect()
      window.removeEventListener('resize', recomputeOverflow)
    }
  }, [recomputeOverflow])

  const primaryItems = navItems.slice(0, visibleNavCount)
  const overflowItems = navItems.slice(visibleNavCount)
  const hasActiveOverflow = overflowItems.some((item) => item.active)

  return (
    <header className="sticky top-0 z-30 w-full max-w-full border-b border-slate-800 bg-slate-950/95 backdrop-blur-md">
      {/* Offscreen measurement strip for ResizeObserver dynamic nav cutoff */}
      <div
        ref={measureNavRef}
        aria-hidden="true"
        className="fixed -top-96 left-0 invisible pointer-events-none flex items-center gap-4 text-xs xl:text-sm font-medium"
      >
        {navItems.map((item) => (
          <span key={item.href} className="whitespace-nowrap py-1 font-semibold">
            {item.label}
          </span>
        ))}
      </div>

      <div ref={rowRef} className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <div ref={leftRef} className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4 text-sky-400" /> : <Menu className="w-4 h-4 text-sky-400" />}
          </button>

          <Link href="/" className="text-base sm:text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            Ledgerly
          </Link>
        </div>

        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-4 text-xs xl:text-sm font-medium text-slate-400 min-w-0 flex-1 justify-center">
          {primaryItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                item.active ? 'text-slate-100 border-b-2 border-sky-400 font-semibold' : 'hover:text-slate-200'
              }`}
            >
              {item.label}
            </Link>
          ))}

          {overflowItems.length > 0 && (
            <div ref={moreMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs xl:text-sm font-medium transition-colors cursor-pointer ${
                  hasActiveOverflow || moreMenuOpen
                    ? 'bg-slate-800 text-sky-300 border border-sky-500/40 font-semibold'
                    : 'text-slate-300 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
                }`}
              >
                <span>More</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="wallets-popover-enter absolute right-0 mt-1.5 w-44 rounded-lg border border-slate-700 bg-slate-900 py-1.5 shadow-xl z-40"
                >
                  {overflowItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setMoreMenuOpen(false)}
                      className={`block px-3.5 py-2 text-xs font-medium transition-colors ${
                        item.active ? 'bg-sky-500/15 text-sky-300 font-semibold' : 'text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <HeaderGasChip visible={showGasChip} />

          {ethTicker && showEthChip && (
            <Link
              href="/markets/ETH"
              title="Live ETH/USDT market price"
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono tabular-nums hover:border-slate-700 shrink-0 whitespace-nowrap"
            >
              <TrendingUp className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-slate-300 font-semibold">ETH</span>
              <span className="text-slate-100 font-bold">{formatUsdPrice(ethTicker.price)}</span>
              <span className={ethTicker.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {ethTicker.change24h >= 0 ? '+' : ''}
                {ethTicker.change24h.toFixed(2)}%
              </span>
            </Link>
          )}

          <div ref={baseRightRef} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <CommandPalette />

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
              onClick={() => void syncWithMongo({ force: true })}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Manual write-through sync with MongoDB"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{syncStatus === 'syncing' ? 'Syncing...' : 'Sync'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Expandable hamburger drawer on screens under 1024px */}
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
        </div>
      )}
    </header>
  )
}
