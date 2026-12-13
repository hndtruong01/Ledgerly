// components/layout/mobile-bottom-nav.tsx — Fixed safe-area-aware mobile bottom navigation bar (<768px) with 5 tabs (Home, Wallets, Activity, Create sheet, More drawer)
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Activity, Home, KeyRound, ListOrdered, Menu, Settings, ShieldCheck, Sparkles, TrendingUp, Wallet, X } from 'lucide-react'
import { useGlobalMobileInputScrollIntoView } from '@/hooks/use-mobile-layer'

type ActiveSheet = 'create' | 'more' | null

export const MobileBottomNav = (): React.ReactElement => {
  const pathname: string = usePathname()
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null)
  useGlobalMobileInputScrollIntoView(true)

  useEffect(() => {
    setActiveSheet(null)
  }, [pathname])

  useEffect(() => {
    if (!activeSheet) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setActiveSheet(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSheet])

  const isHomeActive = pathname === '/'
  const isWalletsActive = pathname.startsWith('/wallets')
  const isActivityActive = pathname.startsWith('/activity')
  const isCreateActive = pathname.startsWith('/vanity') || pathname.startsWith('/wordlist') || activeSheet === 'create'
  const isMoreActive =
    pathname.startsWith('/markets') ||
    pathname.startsWith('/safe-wallet') ||
    pathname.startsWith('/recover') ||
    pathname.startsWith('/settings') ||
    activeSheet === 'more'

  const toggleSheet = (sheet: Exclude<ActiveSheet, null>): void => {
    setActiveSheet((cur) => (cur === sheet ? null : sheet))
  }

  return (
    <>
      {activeSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeSheet === 'create' ? 'Create Wallet Tools' : 'More Navigation'}
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/75 backdrop-blur-xs"
          onClick={() => setActiveSheet(null)}
        >
          <div
            className="w-full max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-slate-700 bg-slate-900 p-4 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                {activeSheet === 'create' ? (
                  <Sparkles className="w-4 h-4 text-sky-400" />
                ) : (
                  <Menu className="w-4 h-4 text-sky-400" />
                )}
                <h2 className="text-sm font-semibold text-slate-100">
                  {activeSheet === 'create' ? 'Create & Generate Wallets' : 'More Pages & Tools'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close sheet"
                onClick={() => setActiveSheet(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeSheet === 'create' ? (
              <div className="grid grid-cols-1 gap-2.5">
                <Link
                  href="/vanity"
                  onClick={() => setActiveSheet(null)}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors ${
                    pathname.startsWith('/vanity')
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-200'
                      : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Sparkles className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">Vanity Address Generator</div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Multi-worker EVM hex &amp; Base58 (BTC/SOL/TRX) prefix/suffix pattern search
                    </p>
                  </div>
                </Link>

                <Link
                  href="/wordlist"
                  onClick={() => setActiveSheet(null)}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors ${
                    pathname.startsWith('/wordlist')
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-200'
                      : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <ListOrdered className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">Wordlist &amp; Batch Generator</div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      BIP-39 2,048-word inspector, entropy breakdown, and multi-chain batch seed generation
                    </p>
                  </div>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/markets"
                  onClick={() => setActiveSheet(null)}
                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
                    pathname.startsWith('/markets')
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                      : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Markets</span>
                </Link>

                <Link
                  href="/safe-wallet"
                  onClick={() => setActiveSheet(null)}
                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
                    pathname.startsWith('/safe-wallet')
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                      : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Safe Wizard</span>
                </Link>

                <Link
                  href="/recover"
                  onClick={() => setActiveSheet(null)}
                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
                    pathname.startsWith('/recover')
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                      : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Recover</span>
                </Link>

                <Link
                  href="/settings"
                  onClick={() => setActiveSheet(null)}
                  className={`flex items-center gap-2.5 min-h-[44px] p-3 rounded-xl border text-xs font-semibold transition-colors ${
                    pathname.startsWith('/settings')
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                      : 'bg-slate-950/80 border-slate-800 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Settings className="w-4 h-4 text-violet-400 shrink-0" />
                  <span>Settings</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              isHomeActive ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>Home</span>
          </Link>

          <Link
            href="/wallets"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              isWalletsActive ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span>Wallets</span>
          </Link>

          <Link
            href="/activity"
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              isActivityActive ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-5 h-5" />
            <span>Activity</span>
          </Link>

          <button
            type="button"
            aria-expanded={activeSheet === 'create'}
            onClick={() => toggleSheet('create')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              isCreateActive ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-5 h-5" />
            <span>Create</span>
          </button>

          <button
            type="button"
            aria-expanded={activeSheet === 'more'}
            onClick={() => toggleSheet('more')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              isMoreActive ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  )
}
