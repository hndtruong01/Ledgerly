// components/vault/pick-from-wallets.tsx — Shared searchable "Pick from Wallets" picker supporting inline section or useMobileLayer portal dropdown
'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { ChevronDown, ChevronUp, Wallet as WalletIcon } from 'lucide-react'
import { PickFromWalletsPanel } from '@/components/vault/pick-from-wallets-panel'
import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
import { usePickableWallets } from '@/hooks/use-pickable-wallets'
import { ALL_WALLETS_LIST_ID } from '@/lib/named-lists-definitions'
import { buildPickableWalletOptions, filterPickableWallets, type PickableWalletOption } from '@/lib/pickable-wallets'
import { computePortalMenuPosition, isAnchorOutOfView, type ComputedPortalMenuPosition } from '@/lib/portal-menu-position'
import type { AddressPlanSourceFilter } from '@/lib/vanity-plan/address-input'

export { buildPickableWalletOptions, filterPickableWallets, type PickableWalletOption }

export interface PickFromWalletsProps {
  value?: string; onSelect: (wallet: PickableWalletOption) => void; multiSelect?: boolean; selectedAddresses?: readonly string[]
  maxSelect?: number; showQuickSelect?: boolean; onBulkSelect?: (wallets: readonly PickableWalletOption[]) => void; onClearSelection?: () => void
  evmOnly?: boolean; ownWalletsOnly?: boolean; showSourceFilter?: boolean; mongoOnly?: boolean; inline?: boolean
  chainFilter?: string; disabled?: boolean; buttonLabel?: string; placeholder?: string; className?: string
}

const MENU_WIDTH = 360, MENU_MAX_HEIGHT = 400, MAX_RENDERED_ITEMS = 500

export const PickFromWallets = ({
  value = '', onSelect, multiSelect = false, selectedAddresses = [], maxSelect, showQuickSelect = false, onBulkSelect, onClearSelection,
  evmOnly = false, ownWalletsOnly = false, showSourceFilter = false, mongoOnly = false, inline = false, chainFilter, disabled = false,
  buttonLabel = 'Pick from Wallets', placeholder = 'Search label, 0x address, Funded, Watch…', className,
}: PickFromWalletsProps): React.ReactElement => {
  const pathname = usePathname()
  const [open, setOpen] = useState<boolean>(false), [query, setQuery] = useState<string>(''), [listFilter, setListFilter] = useState<string>(ALL_WALLETS_LIST_ID)
  const [sourceFilter, setSourceFilter] = useState<AddressPlanSourceFilter>('all')
  const [coords, setCoords] = useState<ComputedPortalMenuPosition | null>(null)
  const anchorRef = useRef<HTMLButtonElement | null>(null), popoverRef = useRef<HTMLDivElement | null>(null), searchInputRef = useRef<HTMLInputElement | null>(null)

  const { allOptions, totalBeforeListCount, sourceCounts, namedLists, listCounts, addressBookSet, isLoading, refresh } = usePickableWallets({
    evmOnly, ownWalletsOnly, chainFilter, listFilter, includeSheet: !mongoOnly, sourceFilter: mongoOnly ? 'mongodb' : showSourceFilter ? sourceFilter : 'all', open,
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
    const rect = anchorRef.current.getBoundingClientRect()
    setCoords(computePortalMenuPosition(rect, MENU_WIDTH, MENU_MAX_HEIGHT, window.innerWidth, window.innerHeight))
  }, [])

  const checkAnchorLost = useCallback((): boolean => {
    if (!anchorRef.current || typeof window === 'undefined') return false
    return isAnchorOutOfView(anchorRef.current.getBoundingClientRect(), window.innerWidth, window.innerHeight)
  }, [])

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => { if (open && !inline) updatePosition() }, [open, inline, updatePosition])

  useDesktopOnlyAutoFocus(open, searchInputRef)
  useMobileLayer({
    open: open && !inline,
    onClose: () => setOpen(false),
    layerRefs: [popoverRef],
    anchorRefs: [anchorRef],
    onReposition: updatePosition,
    onResizeAttempt: checkAnchorLost,
    onOuterScrollAttempt: checkAnchorLost,
  })

  const hasMaxSelect = typeof maxSelect === 'number' && Number.isFinite(maxSelect) && maxSelect > 0
  const displayLabel = multiSelect && selectedSet.size > 0
    ? (hasMaxSelect ? `${buttonLabel} (${selectedSet.size}/${maxSelect})` : `${buttonLabel} (${selectedSet.size})`)
    : selectedOption ? selectedOption.label : buttonLabel

  const handleSelectItem = (item: PickableWalletOption): void => {
    onSelect(item)
    if (!multiSelect) setOpen(false)
  }

  const triggerButton = (
    <button
      ref={anchorRef} type="button" disabled={disabled} aria-haspopup={inline ? undefined : 'listbox'} aria-expanded={open}
      onClick={() => { setOpen((prev) => !prev); if (!open) setQuery('') }}
      title={selectedOption ? `Selected: ${selectedOption.label} (${selectedOption.address})` : 'Pick saved wallet(s) from database & lists'}
      className={className ?? 'wallets-btn-press inline-flex items-center justify-between gap-1.5 min-h-[44px] sm:min-h-0 max-w-full px-3 py-2 text-xs font-medium text-sky-200 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 disabled:opacity-40 rounded-md cursor-pointer shrink-0'}
    >
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <WalletIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="truncate max-w-[180px]">{displayLabel}</span>
        <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
          {isLoading && totalBeforeListCount === 0 ? '(sync…)' : `(${totalBeforeListCount})`}
        </span>
      </span>
      {inline && open ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
    </button>
  )

  const panelBody = (
    <PickFromWalletsPanel
      searchInputRef={searchInputRef} query={query} onQueryChange={setQuery} placeholder={placeholder}
      listFilter={listFilter} onListFilterChange={setListFilter} ownWalletsOnly={ownWalletsOnly}
      totalBeforeListCount={totalBeforeListCount} namedLists={namedLists} listCounts={listCounts}
      mongoOnly={mongoOnly} showSourceFilter={showSourceFilter} sourceFilter={sourceFilter}
      sourceCounts={sourceCounts} onSourceFilterChange={setSourceFilter} isLoading={isLoading}
      onRefresh={() => void refresh()} multiSelect={multiSelect} showQuickSelect={showQuickSelect}
      selectedAddresses={selectedAddresses} selectedSet={selectedSet} value={value} maxSelect={maxSelect}
      disabled={disabled} filteredOptions={filteredOptions} visibleOptions={visibleOptions}
      maxRenderedItems={MAX_RENDERED_ITEMS} onSelect={handleSelectItem}
      onBulkSelect={onBulkSelect} onClearSelection={onClearSelection} onClose={inline ? () => setOpen(false) : undefined}
    />
  )

  if (inline) {
    return (
      <div className={open ? 'w-full col-span-full basis-full space-y-2' : 'inline-block max-w-full'}>
        {triggerButton}
        {open && (
          <div role="region" aria-label="Pick from saved wallets" className="w-full flex flex-col rounded-lg border border-sky-500/40 bg-slate-950 shadow-xl overflow-hidden text-xs font-sans">
            {panelBody}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      {triggerButton}
      {open && typeof document !== 'undefined' && coords && createPortal(
        <div
          ref={popoverRef} role="dialog" aria-label="Pick from saved wallets"
          style={{ position: 'fixed', top: `${coords.top}px`, left: `${coords.left}px`, width: `${coords.width}px`, maxHeight: `${coords.maxHeight}px`, zIndex: 9999 }}
          className="flex flex-col max-w-[calc(100vw-16px)] rounded-lg border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden text-xs font-sans"
        >
          {panelBody}
        </div>,
        document.body
      )}
    </>
  )
}
