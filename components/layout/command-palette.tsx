// components/layout/command-palette.tsx — Ctrl+K / Cmd+K command palette searching wallets, batches, pages, and ENS
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FolderKanban, Globe, LayoutGrid, Search, Wallet as WalletIcon, X } from 'lucide-react'
import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
import { isLikelyEnsName, lookupEnsNameForAddress, resolveEnsNameToAddress } from '@/lib/ens'
import { selectBatches, selectRpcUrls, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

interface PaletteItem {
  id: string
  category: 'Page' | 'Batch' | 'Wallet'
  title: string
  subtitle: string
  href: string
}

const APP_PAGES: PaletteItem[] = [
  { id: 'page-home', category: 'Page', title: 'Home & Portfolio Overview', subtitle: 'Valuation, Alerts, Address Book & Market', href: '/' },
  { id: 'page-markets', category: 'Page', title: 'Markets Hub', subtitle: 'Top 20 spot pairs, candlestick technicals & correlations', href: '/markets' },
  { id: 'page-wallets', category: 'Page', title: 'Wallets & Watchlist', subtitle: 'Manage seeds, keys, watch addresses & batches', href: '/wallets' },
  { id: 'page-activity', category: 'Page', title: 'Activity & History', subtitle: 'Incoming/outgoing transfers, Lookalike guard & CSV export', href: '/activity' },
  { id: 'page-safe-wallet', category: 'Page', title: 'Safe Wallet Wizard', subtitle: 'Air-gapped readiness, dual-engine derivation & cold setup', href: '/safe-wallet' },
  { id: 'page-wordlist', category: 'Page', title: 'Wordlist Batch Generator', subtitle: 'WebCrypto PBKDF2-SHA512 concurrent worker seed generator', href: '/wordlist' },
  { id: 'page-vanity', category: 'Page', title: 'Vanity Address Generator', subtitle: 'Montgomery batch-inversion secp256k1 vanity worker', href: '/vanity' },
  { id: 'page-recover', category: 'Page', title: 'Seed Phrase Recovery', subtitle: 'Reconstruct missing BIP-39 words', href: '/recover' },
  { id: 'page-settings', category: 'Page', title: 'Settings & Backup', subtitle: 'RPC endpoints, custom chains, tokens & encrypted vault backup', href: '/settings' },
]

export const CommandPalette = (): React.ReactElement => {
  const router = useRouter()
  const wallets = useWalletStore(selectWallets)
  const tracked = useWalletStore(selectTrackedAddresses)
  const batches = useWalletStore(selectBatches)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const [open, setOpen] = useState<boolean>(false)
  const [query, setQuery] = useState<string>('')
  const [ensInfo, setEnsInfo] = useState<string | null>(null)
  const dialogPanelRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useDesktopOnlyAutoFocus<HTMLInputElement>(open)

  useMobileLayer({
    open,
    layerRefs: [dialogPanelRef],
    onClose: () => setOpen(false),
    closeOnEscape: true,
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    let active = true
    const q = query.trim()
    if (!open || !q) {
      setEnsInfo(null)
      return
    }
    if (isLikelyEnsName(q)) {
      void resolveEnsNameToAddress(q, rpcUrls).then((addr) => {
        if (active) setEnsInfo(addr ? `${q} → ${addr}` : `${q} (no ENS record)`)
      })
    } else if (/^0x[0-9a-fA-F]{40}$/.test(q)) {
      void lookupEnsNameForAddress(q, rpcUrls).then((name) => {
        if (active) setEnsInfo(name ? `Reverse ENS: ${name}` : null)
      })
    } else {
      setEnsInfo(null)
    }
    return () => { active = false }
  }, [query, open, rpcUrls])

  const allItems = useMemo((): PaletteItem[] => {
    const batchSet = new Map<string, number>()
    for (const b of batches) batchSet.set(b.name, b.count)
    for (const w of wallets) {
      const tag = w.batchTag || 'General'
      batchSet.set(tag, (batchSet.get(tag) ?? 0) + 1)
    }
    const batchItems: PaletteItem[] = Array.from(batchSet.entries()).map(([tag, count]) => ({
      id: `batch-${tag}`,
      category: 'Batch',
      title: `Batch: ${tag}`,
      subtitle: `${count} wallet(s)`,
      href: '/wallets',
    }))

    const walletItems: PaletteItem[] = [
      ...wallets.map((w): PaletteItem => ({
        id: `w-${w.id}`,
        category: 'Wallet',
        title: w.label,
        subtitle: `${w.chain.toUpperCase()} · ${w.address}`,
        href: '/wallets',
      })),
      ...tracked.map((t): PaletteItem => ({
        id: `t-${t.id}`,
        category: 'Wallet',
        title: `${t.label} (Watch)`,
        subtitle: `${t.chain.toUpperCase()} · ${t.address}`,
        href: '/wallets',
      })),
    ]
    return [...APP_PAGES, ...batchItems, ...walletItems]
  }, [batches, wallets, tracked])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems.slice(0, 14)
    return allItems
      .filter((item) => item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q) || item.category.toLowerCase().includes(q))
      .slice(0, 16)
  }, [allItems, query])

  const handleSelect = (href: string): void => {
    setOpen(false)
    setQuery('')
    router.push(href)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-md cursor-pointer"
        title="Search wallets, batches, and pages (Ctrl+K)"
      >
        <Search className="w-3.5 h-3.5 text-sky-400" />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-slate-950 border border-slate-800 rounded text-slate-400">Ctrl+K</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/80 backdrop-blur-xs pt-4 sm:pt-20 p-3 sm:p-4">
          <div ref={dialogPanelRef} className="w-full max-w-xl max-h-[calc(100dvh-2rem)] flex flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-800 shrink-0">
              <Search className="w-4 h-4 text-sky-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pages, wallets, batches, 0x addresses, or .eth ENS..."
                className="w-full bg-transparent text-base sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none font-mono"
              />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            {ensInfo && (
              <div className="px-4 py-2 bg-sky-950/50 border-b border-sky-500/30 text-xs font-mono text-sky-300 flex items-center gap-2 shrink-0">
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span className="break-all">{ensInfo}</span>
              </div>
            )}

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-xs font-mono text-slate-500">No matching wallets, batches, or pages.</div>
              ) : (
                filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.href)}
                    className="w-full min-h-[44px] px-4 py-2.5 text-left hover:bg-slate-800/70 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.category === 'Page' && <LayoutGrid className="w-4 h-4 text-sky-400 shrink-0" />}
                      {item.category === 'Batch' && <FolderKanban className="w-4 h-4 text-violet-400 shrink-0" />}
                      {item.category === 'Wallet' && <WalletIcon className="w-4 h-4 text-emerald-400 shrink-0" />}
                      <div className="truncate">
                        <div className="text-xs font-semibold text-slate-100 truncate">{item.title}</div>
                        <div className="text-[11px] font-mono text-slate-400 truncate">{item.subtitle}</div>
                      </div>
                    </div>
                    <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase rounded bg-slate-950 text-slate-400 border border-slate-800 shrink-0">
                      {item.category}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
