// components/vault/named-lists-selector.tsx — Single Lists dropdown (All Wallets, Watchlist, Address Book, custom lists), + New List creator, Add to list, and Move to list dropdowns
'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft, BookmarkCheck, ChevronDown, FolderPlus, ListFilter, Plus, Star, Trash2, X } from 'lucide-react'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import {
  ALL_WALLETS_LIST_ID, createNamedList, deleteNamedList, getNamedListColorClasses,
  getNamedLists, hydrateNamedListsFromServer, NAMED_LIST_COLOR_PALETTE,
  subscribeNamedLists, WATCHLIST_LIST_ID, type NamedListDefinition,
} from '@/lib/named-lists'
import type { NamedListColor } from '@/types/wallet'

export interface NamedListsSelectorProps {
  activeListId: string; onSelectList: (listId: string) => void
  totalCount?: number; totalWalletsCount?: number; watchlistCount?: number; addressBookCount?: number
  listCounts: Record<string, number>
}

export const useNamedListsState = (): NamedListDefinition[] => {
  const [lists, setLists] = useState<NamedListDefinition[]>(() => getNamedLists())
  useEffect(() => { setLists(getNamedLists()); return subscribeNamedLists(() => setLists(getNamedLists())) }, [])
  return lists
}

export const NamedListsSelector = ({
  activeListId, onSelectList, totalCount, totalWalletsCount = 0, listCounts,
}: NamedListsSelectorProps): React.ReactElement => {
  const [open, setOpen] = useState<boolean>(false), [lists, setLists] = useState<NamedListDefinition[]>(() => getNamedLists())
  const [creating, setCreating] = useState<boolean>(false), [newName, setNewName] = useState<string>(''), [newColor, setNewColor] = useState<NamedListColor>('violet')
  const ref = useRef<HTMLDivElement | null>(null)
  const resolvedTotal = totalCount ?? totalWalletsCount

  useEffect(() => { setLists(getNamedLists()); void hydrateNamedListsFromServer(); return subscribeNamedLists(() => setLists(getNamedLists())) }, [])
  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })

  const activeList = lists.find((l) => l.id === activeListId)
  const activeCount = activeList ? (listCounts[activeList.id] ?? 0) : resolvedTotal
  const activeLabel = activeList ? `${activeList.name} (${activeCount})` : `All Lists (${resolvedTotal})`

  const handleCreate = (e: React.FormEvent): void => {
    e.preventDefault()
    const created = createNamedList(newName, newColor)
    if (created) { setNewName(''); setCreating(false); setOpen(false); onSelectList(created.id) }
  }

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button" onClick={() => setOpen((o) => !o)}
        className={`wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer max-w-full ${
          activeListId !== ALL_WALLETS_LIST_ID ? 'bg-sky-950/70 text-sky-200 border-sky-500/50' : 'bg-slate-950 text-slate-200 border-slate-800 hover:bg-slate-900'
        }`}
      >
        <ListFilter className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="truncate">List: {activeLabel}</span>
        <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:left-0 sm:mt-1.5 sm:w-64 max-w-[calc(100vw-1.5rem)] max-h-[78dvh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2 space-y-1.5 text-xs">
          <button
            type="button" onClick={() => { setOpen(false); onSelectList(ALL_WALLETS_LIST_ID) }}
            className={`w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer ${
              activeListId === ALL_WALLETS_LIST_ID ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-200 hover:bg-slate-800'
            }`}
          >
            <span>All Wallets</span>
            <span className="font-mono text-[11px]">{resolvedTotal}</span>
          </button>

          {lists.map((list) => {
            const isActive = activeListId === list.id, count = listCounts[list.id] ?? 0
            return (
              <div key={list.id} className="flex items-center gap-1">
                <button
                  type="button" onClick={() => { setOpen(false); onSelectList(list.id) }}
                  className={`flex-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer min-w-0 ${
                    isActive ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    {list.id === WATCHLIST_LIST_ID ? <Star className="w-3 h-3 shrink-0" /> : <BookmarkCheck className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{list.name}</span>
                  </span>
                  <span className="font-mono text-[11px]">{count}</span>
                </button>
                {!list.builtIn && (
                  <button
                    type="button" title={`Delete list "${list.name}"`}
                    onClick={() => { if (activeListId === list.id) onSelectList(ALL_WALLETS_LIST_ID); deleteNamedList(list.id) }}
                    className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )
          })}

          <div className="pt-1.5 border-t border-slate-800">
            {!creating ? (
              <button
                type="button" onClick={() => setCreating(true)}
                className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded border border-dashed border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-500/50 hover:text-sky-300 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-sky-400" />
                <span>New List</span>
              </button>
            ) : (
              <form onSubmit={handleCreate} className="space-y-2 p-1.5 rounded border border-slate-700 bg-slate-950">
                <input
                  type="text" value={newName} onChange={(e) => setNewName(e.target.value)}
                  placeholder="List name…" maxLength={32}
                  className="w-full min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
                />
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    {NAMED_LIST_COLOR_PALETTE.map((c) => (
                      <button
                        key={c} type="button" onClick={() => setNewColor(c)} aria-label={`Color ${c}`}
                        className={`w-6 h-6 sm:w-3.5 sm:h-3.5 rounded-full border cursor-pointer ${getNamedListColorClasses(c, true)} ${newColor === c ? 'ring-2 ring-white' : 'opacity-60'}`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="submit" disabled={!newName.trim()} className="min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-1 sm:py-0.5 text-[11px] font-semibold rounded bg-sky-400 text-slate-950 disabled:opacity-40 cursor-pointer">Save</button>
                    <button type="button" onClick={() => { setCreating(false); setNewName('') }} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 sm:p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-3.5 h-3.5 sm:w-3 sm:h-3" /></button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

interface BulkListDropdownProps {
  disabled?: boolean; mode: 'add' | 'move'; label?: string; onSelectList: (listId: string) => void
}

const BulkListActionDropdown = ({ disabled = false, mode, label, onSelectList }: BulkListDropdownProps): React.ReactElement => {
  const [open, setOpen] = useState<boolean>(false), [lists, setLists] = useState<NamedListDefinition[]>(() => getNamedLists()), [quickName, setQuickName] = useState<string>('')
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => { setLists(getNamedLists()); void hydrateNamedListsFromServer(); return subscribeNamedLists(() => setLists(getNamedLists())) }, [])
  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })

  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border disabled:opacity-40 font-medium text-xs cursor-pointer ${mode === 'move' ? 'bg-amber-950/80 border-amber-500/40 text-amber-200 hover:bg-amber-900/70' : 'bg-violet-950/80 border-violet-500/40 text-violet-200 hover:bg-violet-900/70'}`}>
        {mode === 'move' ? <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" /> : <ListFilter className="w-3.5 h-3.5 text-violet-400" />}
        <span>{label ?? (mode === 'move' ? 'Move to list' : 'Add to list')}</span>
      </button>
      {open && (
        <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-sm:w-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-56 max-w-[calc(100vw-1.5rem)] max-h-[68dvh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-2 space-y-1.5 text-xs">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{mode === 'move' ? 'Move Selected To List' : 'Assign Selected To List'}</div>
          {lists.map((l) => (
            <button key={l.id} type="button" onClick={() => { setOpen(false); onSelectList(l.id) }} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded text-left flex items-center justify-between text-slate-200 hover:bg-slate-800 cursor-pointer">
              <span className="truncate font-medium">{l.name}</span>
              <span className={`px-1.5 py-0.5 text-[10px] rounded border ${getNamedListColorClasses(l.color, false)}`}>{l.builtIn ? 'Built-in' : 'Custom'}</span>
            </button>
          ))}
          <form onSubmit={(e) => { e.preventDefault(); const c = createNamedList(quickName); if (c) { setQuickName(''); setOpen(false); onSelectList(c.id) } }} className="pt-1.5 border-t border-slate-800 flex items-center gap-1">
            <input type="text" value={quickName} onChange={(e) => setQuickName(e.target.value)} placeholder="+ New list name…" maxLength={32} className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded text-slate-100" />
            <button type="submit" disabled={!quickName.trim()} className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center px-2 py-1 rounded bg-sky-400 text-slate-950 font-semibold disabled:opacity-40 cursor-pointer"><FolderPlus className="w-3.5 h-3.5" /></button>
          </form>
        </div>
      )}
    </div>
  )
}

export const AddToListDropdown = ({ disabled, label, onAddToList }: { disabled?: boolean; label?: string; onAddToList: (listId: string) => void }): React.ReactElement => (
  <BulkListActionDropdown disabled={disabled} mode="add" label={label} onSelectList={onAddToList} />
)

export const MoveToListDropdown = ({ disabled, label, onMoveToList }: { disabled?: boolean; label?: string; onMoveToList: (listId: string) => void }): React.ReactElement => (
  <BulkListActionDropdown disabled={disabled} mode="move" label={label} onSelectList={onMoveToList} />
)
