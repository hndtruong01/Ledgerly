// components/vault/pick-from-wallets.tsx — Shared searchable "Pick from Wallets" portal dropdown fetching MongoDB, Sheet, Named Lists & Address Book
'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { Check, ChevronDown, ListFilter, RefreshCw, Search, Wallet as WalletIcon, X } from 'lucide-react'
import { usePickableWallets } from '@/hooks/use-pickable-wallets'
import { ALL_WALLETS_LIST_ID } from '@/lib/named-lists-definitions'
import { buildPickableWalletOptions, filterPickableWallets, type PickableWalletOption } from '@/lib/pickable-wallets'
import { computePortalMenuPosition, isAnchorOutOfView, type ComputedPortalMenuPosition } from '@/lib/portal-menu-position'

export { buildPickableWalletOptions, filterPickableWallets, type PickableWalletOption }

export interface PickFromWalletsProps {
  value?: string
  onSelect: (wallet: PickableWalletOption) => void
  multiSelect?: boolean
  selectedAddresses?: readonly string[]
  maxSelect?: number
  evmOnly?: boolean
  ownWalletsOnly?: boolean
  chainFilter?: string
  disabled?: boolean
  buttonLabel?: string
  placeholder?: string
  className?: string
}

const MENU_WIDTH = 340, MENU_MAX_HEIGHT = 360, MAX_RENDERED_ITEMS = 150

export const PickFromWallets = ({
  value = '', onSelect, multiSelect = false, selectedAddresses = [], maxSelect = 10,
  evmOnly = false, ownWalletsOnly = false, chainFilter, disabled = false,
  buttonLabel = 'Pick from Wallets', placeholder = 'Search label, 0x address, Funded, Watch…', className,
}: PickFromWalletsProps): React.ReactElement => {
  const pathname = usePathname()
  const [open, setOpen] = useState<boolean>(false), [query, setQuery] = useState<string>(''), [listFilter, setListFilter] = useState<string>(ALL_WALLETS_LIST_ID)
  const [coords, setCoords] = useState<ComputedPortalMenuPosition | null>(null)
  const anchorRef = useRef<HTMLButtonElement | null>(null), popoverRef = useRef<HTMLDivElement | null>(null), searchInputRef = useRef<HTMLInputElement | null>(null)

  const { allOptions, totalBeforeListCount, namedLists, listCounts, addressBookSet, isLoading, refresh } = usePickableWallets({
    evmOnly, ownWalletsOnly, chainFilter, listFilter, open,
  })
  const filteredOptions = useMemo(() => filterPickableWallets(allOptions, query, listFilter, addressBookSet), [allOptions, query, listFilter, addressBookSet])
  const visibleOptions = useMemo(() => filteredOptions.slice(0, MAX_RENDERED_ITEMS), [filteredOptions])
  const selectedSet = useMemo(() => new Set(selectedAddresses.map((a) => a.trim().toLowerCase()).filter(Boolean)), [selectedAddresses])
  const selectedOption = useMemo(() => {
    const clean = value.trim().toLowerCase()
    return clean ? (allOptions.find((o) => o.address.toLowerCase() === clean) ?? null) : null
  }, [allOptions, value])

  const updatePosition = useCallback((): void => {
    if (!anchorRef.current || typeof window === 'undefined') return
    const rect = anchorRef.current.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight
    if (isAnchorOutOfView(rect, vw, vh)) { setOpen(false); return }
    const measuredHeight = popoverRef.current?.scrollHeight || MENU_MAX_HEIGHT
    setCoords(computePortalMenuPosition(rect, MENU_WIDTH, Math.min(MENU_MAX_HEIGHT, measuredHeight), vw, vh))
  }, [])

  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    updatePosition()
    const raf = requestAnimationFrame(() => { updatePosition(); searchInputRef.current?.focus() })
    const handleScrollOrResize = (): void => updatePosition()
    const handleOutside = (e: MouseEvent): void => {
      const target = e.target
      if (target instanceof Node && (anchorRef.current?.contains(target) || popoverRef.current?.contains(target))) return
      setOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); anchorRef.current?.focus() }
    }
    window.addEventListener('scroll', handleScrollOrResize, true); window.addEventListener('resize', handleScrollOrResize)
    document.addEventListener('mousedown', handleOutside); document.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', handleScrollOrResize, true); window.removeEventListener('resize', handleScrollOrResize)
      document.removeEventListener('mousedown', handleOutside); document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, updatePosition])

  const displayLabel = multiSelect && selectedSet.size > 0
    ? `${buttonLabel} (${selectedSet.size}/${maxSelect})`
    : selectedOption ? selectedOption.label : buttonLabel

  return (
    <>
      <button
        ref={anchorRef} type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => { setOpen((prev) => !prev); if (!open) setQuery('') }}
        title={selectedOption ? `Selected: ${selectedOption.label} (${selectedOption.address})` : 'Pick saved wallet(s) from database & lists'}
        className={className ?? 'wallets-btn-press inline-flex items-center justify-between gap-1.5 px-3 py-2 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer shrink-0'}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <WalletIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="truncate max-w-[180px]">{displayLabel}</span>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
            {isLoading && totalBeforeListCount === 0 ? '(sync…)' : `(${totalBeforeListCount})`}
          </span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open && typeof document !== 'undefined' && coords && createPortal(
        <div
          ref={popoverRef} role="dialog" aria-label="Pick from saved wallets"
          style={{ position: 'fixed', top: `${coords.top}px`, left: `${coords.left}px`, width: `${coords.width}px`, maxHeight: `${coords.maxHeight}px`, zIndex: 9999 }}
          className="flex flex-col rounded-lg border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden text-xs font-sans"
        >
          <div className="p-2 border-b border-slate-800 bg-slate-900/80 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
              <input ref={searchInputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear wallet search" className="p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-3 h-3" /></button>}
              <button type="button" onClick={() => void refresh()} disabled={isLoading} aria-label="Refresh wallets and lists from database" title="Sync MongoDB, Sheet & Lists" className="p-1 text-slate-400 hover:text-sky-300 disabled:opacity-40 cursor-pointer">
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
              </button>
            </div>
            <div className="flex items-center gap-1.5 px-1">
              <ListFilter className="w-3 h-3 text-sky-400 shrink-0" />
              <select
                aria-label="Filter wallets by list" value={listFilter} onChange={(e) => setListFilter(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-sky-500"
              >
                <option value={ALL_WALLETS_LIST_ID}>{ownWalletsOnly ? 'All Own Wallets' : 'All Wallets'} ({totalBeforeListCount})</option>
                {namedLists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({listCounts[l.id] ?? 0})</option>
                ))}
              </select>
            </div>
          </div>

          <div role="listbox" aria-multiselectable={multiSelect} className="overflow-y-auto divide-y divide-slate-800/70 max-h-[240px]">
            {visibleOptions.length === 0 ? (
              <div className="p-4 text-center text-slate-400 font-mono text-[11px] space-y-2">
                {isLoading && totalBeforeListCount === 0 ? (
                  <p>Fetching wallets &amp; lists from database &amp; Sheet…</p>
                ) : listFilter !== ALL_WALLETS_LIST_ID && totalBeforeListCount > 0 ? (
                  <>
                    <p>No {ownWalletsOnly ? 'own (seed/key) ' : ''}wallets in this list.</p>
                    <button type="button" onClick={() => setListFilter(ALL_WALLETS_LIST_ID)} className="px-2 py-1 rounded bg-slate-800 text-sky-300 hover:bg-slate-700 cursor-pointer">
                      Show all ({totalBeforeListCount})
                    </button>
                  </>
                ) : totalBeforeListCount === 0 ? (
                  <p>No saved wallets found in MongoDB or Sheet.</p>
                ) : (
                  <p>No saved wallets match your search.</p>
                )}
              </div>
            ) : (
              visibleOptions.map((item) => {
                const lower = item.address.toLowerCase()
                const isSelected = multiSelect ? selectedSet.has(lower) : value.trim().toLowerCase() === lower
                const capReached = multiSelect && !isSelected && selectedSet.size >= maxSelect
                return (
                  <button
                    key={item.rowKey} type="button" role="option" aria-selected={isSelected} disabled={capReached}
                    onClick={() => { if (!capReached) { onSelect(item); if (!multiSelect) setOpen(false) } }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-40 ${
                      isSelected ? 'bg-sky-950/60 text-sky-200' : 'hover:bg-slate-900 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-100 truncate max-w-[145px]">{item.label}</span>
                        <span className="px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">{item.chain}</span>
                        {item.storageOrigin === 'sheet' && <span className="px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shrink-0">Sheet</span>}
                        {item.isFunded && <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">Funded</span>}
                        {item.isWatch && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 shrink-0">Watch</span>}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 truncate" title={item.address}>
                        {item.address.length > 20 ? `${item.address.slice(0, 10)}…${item.address.slice(-8)}` : item.address}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                  </button>
                )
              })
            )}
            {filteredOptions.length > MAX_RENDERED_ITEMS && (
              <div className="px-3 py-2 text-center text-[10px] font-mono text-slate-500 bg-slate-900/50">
                Showing {MAX_RENDERED_ITEMS} of {filteredOptions.length} — type or pick a list to narrow
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
