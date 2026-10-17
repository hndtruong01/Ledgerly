// components/layout/header.tsx — Top navigation bar adhering to the 3-zone Top Bar Contract
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ShieldOff } from 'lucide-react'
import { useWalletStore } from '@/store/wallets'

export const Header = (): React.ReactElement => {
  const pathname: string = usePathname()
  const clearSecrets = useWalletStore((state) => state.clearSecrets)

  const isWalletsActive: boolean =
    pathname === '/' || pathname.startsWith('/wallets')
  const isBalancesActive: boolean = pathname.startsWith('/balances')

  return (
    <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-800 bg-slate-950/90 backdrop-blur-sm sticky top-0 z-30">
      <Link
        href="/wallets"
        className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
      >
        SeedHunter
      </Link>

      <nav className="flex items-center gap-6 text-sm font-medium text-slate-400">
        <Link
          href="/wallets"
          className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
            isWalletsActive
              ? 'text-slate-100 border-b-2 border-sky-400'
              : 'hover:text-slate-200'
          }`}
        >
          Wallets
        </Link>
        <Link
          href="/balances"
          className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
            isBalancesActive
              ? 'text-slate-100 border-b-2 border-sky-400'
              : 'hover:text-slate-200'
          }`}
        >
          Balances
        </Link>
      </nav>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => clearSecrets()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Wipe all in-memory mnemonics from current browser session"
        >
          <ShieldOff className="w-3.5 h-3.5 text-amber-400" />
          <span>Purge In-Memory Secrets</span>
        </button>
      </div>
    </header>
  )
}
