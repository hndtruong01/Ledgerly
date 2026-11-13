// components/vault/pick-from-wallets.tsx — Shared searchable "Pick from Wallets" portal dropdown listing saved wallets (label, address, Funded/Watch badge)
'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { Check, ChevronDown, Search, Wallet as WalletIcon, X } from 'lucide-react'
import {
  buildUnifiedRows,
  hasPositiveBalance,
  persistedSnapshotToRowBalance,
  type RowBalanceState,
  type UnifiedWalletRow,
} from '@/components/vault/wallet-balance-types'
import {
  computePortalMenuPosition,
  isAnchorOutOfView,
  type ComputedPortalMenuPosition,
} from '@/lib/portal-menu-position'
import { getCachedWalletBalance } from '@/lib/rpc'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export interface PickableWalletOption {
  rowKey: string
  address: string
  label: string
  chain: string
  chainFamily: UnifiedWalletRow['chainFamily']
  batchTag: string
  isFunded: boolean
  isWatch: boolean
}

export interface PickFromWalletsProps {
  value?: string
  onSelect: (wallet: PickableWalletOption) => void
  evmOnly?: boolean
  ownWalletsOnly?: boolean
  chainFilter?: string
  disabled?: boolean
  buttonLabel?: string
  placeholder?: string
  className?: string
}

const checkRowIsFunded = (row: UnifiedWalletRow): boolean => {
  const cached = getCachedWalletBalance(row.chain, row.address)
  if (cached) {
    const state: RowBalanceState = {
      eth: cached.entry.eth,
      usdt: cached.entry.usdt,
      usdc: cached.entry.usdc,
      status: 'OK',
      errorTooltip: '',
      updatedAt: cached.entry.updatedAt,
      isStale: !cached.isFresh,
      endpointUsed: cached.entry.endpointUsed,
      blockNumber: cached.entry.blockNumber,
    }
    if (hasPositiveBalance(state)) return true
  }
  if (row.persistedBalance && hasPositiveBalance(persistedSnapshotToRowBalance(row.persistedBalance, row.chain))) {
    return true
  }
  if (row.persistedBalances) {
    for (const [cSlug, snap] of Object.entries(row.persistedBalances)) {
      if (hasPositiveBalance(persistedSnapshotToRowBalance(snap, cSlug))) return true
    }
  }
  return false
}

export const buildPickableWalletOptions = (
  rows: UnifiedWalletRow[],
  options?: { evmOnly?: boolean; ownWalletsOnly?: boolean; chainFilter?: string }
): PickableWalletOption[] => {
  const seen = new Set<string>()
  const out: PickableWalletOption[] = []
  const targetChain = options?.chainFilter?.trim().toLowerCase()

  for (const row of rows) {
    if (options?.ownWalletsOnly && (row.walletType === 'watch' || row.isTracked)) continue
    if (options?.evmOnly && row.chainFamily !== 'evm') continue
    if (targetChain && targetChain !== 'all') {
      const matchesChain =
        row.chain.toLowerCase() === targetChain ||
        (row.chainFamily === 'evm' && !['bitcoin', 'solana', 'tron', 'aptos', 'ton', 'sui', 'near', 'cardano', 'polkadot', 'cosmos', 'xrp', 'litecoin', 'dogecoin', 'bch'].includes(targetChain))
      if (!matchesChain) continue
    }
    const dedupKey = `${row.chainFamily}:${row.address.trim().toLowerCase()}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)

    out.push({
      rowKey: row.rowKey,
      address: row.address,
      label: row.label,
      chain: row.chain,
      chainFamily: row.chainFamily,
      batchTag: row.batchTag,
      isFunded: checkRowIsFunded(row),
      isWatch: row.walletType === 'watch' || row.isTracked,
    })
  }

  return out.sort((a, b) => {
    if (a.isFunded !== b.isFunded) return a.isFunded ? -1 : 1
    return a.label.localeCompare(b.label)
  })
}

export const filterPickableWallets = (
  options: PickableWalletOption[],
  query: string
): PickableWalletOption[] => {
  const q = query.trim().toLowerCase()
  if (!q) return options
  return options.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.address.toLowerCase().includes(q) ||
      item.chain.toLowerCase().includes(q) ||
      item.batchTag.toLowerCase().includes(q) ||
      (q === 'funded' && item.isFunded) ||
      (q === 'watch' && item.isWatch)
  )
}

const MENU_WIDTH = 320
const MENU_MAX_HEIGHT = 320

export const PickFromWallets = ({
  value = '',
  onSelect,
  evmOnly = false,
  ownWalletsOnly = false,
  chainFilter,
  disabled = false,
  buttonLabel = 'Pick from Wallets',
  placeholder = 'Search label, 0x address, Funded, Watch…',
  className,
}: PickFromWalletsProps): React.ReactElement => {
  const pathname = usePathname()
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)

  const [open, setOpen] = useState<boolean>(false)
  const [query, setQuery] = useState<string>('')
  const [coords, setCoords] = useState<ComputedPortalMenuPosition | null>(null)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const unifiedRows = useMemo(
    () => buildUnifiedRows(wallets, ownWalletsOnly ? [] : trackedAddresses),
    [wallets, trackedAddresses, ownWalletsOnly]
  )

  const allOptions = useMemo(
    () => buildPickableWalletOptions(unifiedRows, { evmOnly, ownWalletsOnly, chainFilter }),
    [unifiedRows, evmOnly, ownWalletsOnly, chainFilter]
  )

  const filteredOptions = useMemo(
    () => filterPickableWallets(allOptions, query),
    [allOptions, query]
  )

  const selectedOption = useMemo(() => {
    const clean = value.trim().toLowerCase()
    if (!clean) return null
    return allOptions.find((o) => o.address.toLowerCase() === clean) ?? null
  }, [allOptions, value])

  const updatePosition = useCallback((): void => {
    if (!anchorRef.current || typeof window === 'undefined') return
    const rect = anchorRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (isAnchorOutOfView(rect, vw, vh)) {
      setOpen(false)
      return
    }
    const measuredHeight = popoverRef.current?.scrollHeight || MENU_MAX_HEIGHT
    setCoords(computePortalMenuPosition(rect, MENU_WIDTH, Math.min(MENU_MAX_HEIGHT, measuredHeight), vw, vh))
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    updatePosition()
    const raf = requestAnimationFrame(() => {
      updatePosition()
      searchInputRef.current?.focus()
    })

    const handleScrollOrResize = (): void => updatePosition()
    const handleOutside = (e: MouseEvent): void => {
      const target = e.target
      if (target instanceof Node && (anchorRef.current?.contains(target) || popoverRef.current?.contains(target))) return
      setOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        anchorRef.current?.focus()
      }
    }

    window.addEventListener('scroll', handleScrollOrResize, true)
    window.addEventListener('resize', handleScrollOrResize)
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', handleScrollOrResize, true)
      window.removeEventListener('resize', handleScrollOrResize)
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, updatePosition])

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((prev) => !prev)
          if (!open) setQuery('')
        }}
        title={
          selectedOption
            ? `Selected: ${selectedOption.label} (${selectedOption.address})`
            : 'Pick a saved wallet or watch address'
        }
        className={
          className ??
          'wallets-btn-press inline-flex items-center justify-between gap-1.5 px-3 py-2 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer shrink-0'
        }
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <WalletIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="truncate max-w-[160px]">
            {selectedOption ? `${selectedOption.label}` : buttonLabel}
          </span>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
            ({allOptions.length})
          </span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Pick from saved wallets"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 9999,
            }}
            className="flex flex-col rounded-lg border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden text-xs font-sans"
          >
            <div className="p-2 border-b border-slate-800 bg-slate-900/80 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear wallet search"
                  className="p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div role="listbox" className="overflow-y-auto divide-y divide-slate-800/70 max-h-[250px]">
              {filteredOptions.length === 0 ? (
                <div className="p-4 text-center text-slate-500 font-mono text-[11px]">
                  {allOptions.length === 0
                    ? 'No saved wallets available yet.'
                    : 'No saved wallets match your search.'}
                </div>
              ) : (
                filteredOptions.map((item) => {
                  const isSelected = value.trim().toLowerCase() === item.address.toLowerCase()
                  return (
                    <button
                      key={item.rowKey}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelect(item)
                        setOpen(false)
                      }}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-sky-950/60 text-sky-200' : 'hover:bg-slate-900 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-100 truncate max-w-[145px]">
                            {item.label}
                          </span>
                          <span className="px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">
                            {item.chain}
                          </span>
                          {item.isFunded && (
                            <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                              Funded
                            </span>
                          )}
                          {item.isWatch && (
                            <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 shrink-0">
                              Watch
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 truncate" title={item.address}>
                          {item.address.length > 20
                            ? `${item.address.slice(0, 10)}…${item.address.slice(-8)}`
                            : item.address}
                        </div>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
