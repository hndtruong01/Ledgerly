// components/layout/header.tsx — Top navigation bar with Wordlist link, Sync, Logout, and Lock Vault
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CloudOff, Lock, LogOut, RefreshCw } from 'lucide-react'
import { useWalletStore } from '@/store/wallets'

export const Header = (): React.ReactElement => {
  const pathname: string = usePathname()
  const isUnlocked: boolean = useWalletStore((state) => state.isUnlocked)
  const syncStatus = useWalletStore((state) => state.syncStatus)
  const syncError = useWalletStore((state) => state.syncError)
  const syncWithMongo = useWalletStore((state) => state.syncWithMongo)
  const lockVault = useWalletStore((state) => state.lockVault)

  const navItems: Array<{ label: string; href: string; active: boolean }> = [
    {
      label: 'Wallets',
      href: '/wallets',
      active: pathname === '/' || pathname.startsWith('/wallets'),
    },
    {
      label: 'Batch',
      href: '/batch',
      active: pathname.startsWith('/batch'),
    },
    {
      label: 'Derive',
      href: '/derive',
      active: pathname.startsWith('/derive'),
    },
    {
      label: 'Balances',
      href: '/balances',
      active: pathname.startsWith('/balances'),
    },
    {
      label: 'Wordlist',
      href: '/wordlist',
      active: pathname.startsWith('/wordlist'),
    },
    {
      label: 'Vanity',
      href: '/vanity',
      active: pathname.startsWith('/vanity'),
    },
    {
      label: 'Settings',
      href: '/settings',
      active: pathname.startsWith('/settings'),
    },
  ]

  const handleLogout = async (): Promise<void> => {
    try {
      await fetch('/api/auth', { method: 'DELETE', credentials: 'same-origin' })
    } finally {
      lockVault()
    }
  }

  return (
    <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-800 bg-slate-950/90 backdrop-blur-sm sticky top-0 z-30">
      <Link
        href="/wallets"
        className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
      >
        Ledgerly
      </Link>

      <nav className="flex items-center gap-6 text-sm font-medium text-slate-400">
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

      <div className="flex items-center gap-2.5 shrink-0">
        {isUnlocked && syncStatus === 'offline' && (
          <span
            className="inline-flex items-center gap-1.5 text-xs text-amber-400 whitespace-nowrap shrink-0"
            title={syncError ?? 'API unreachable; using localStorage offline cache'}
          >
            <CloudOff className="w-3.5 h-3.5" />
            <span>Offline Cache</span>
          </span>
        )}

        <button
          type="button"
          disabled={!isUnlocked || syncStatus === 'syncing'}
          onClick={() => void syncWithMongo()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Manual write-through sync with MongoDB"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-sky-400 ${
              syncStatus === 'syncing' ? 'animate-spin' : ''
            }`}
          />
          <span>{syncStatus === 'syncing' ? 'Syncing...' : 'Sync'}</span>
        </button>

        <button
          type="button"
          disabled={!isUnlocked}
          onClick={() => lockVault()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Lock vault and clear all in-memory decrypted secrets"
        >
          <Lock className="w-3.5 h-3.5 text-amber-400" />
          <span>{isUnlocked ? 'Lock' : 'Locked'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Clear session cookie and lock vault"
        >
          <LogOut className="w-3.5 h-3.5 text-rose-400" />
          <span>Logout</span>
        </button>
      </div>
    </header>
  )
}
