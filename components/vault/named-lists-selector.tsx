'use client';

import React, { useEffect, useState } from 'react';
import { ListPlus, Plus, Trash2, FolderKanban } from 'lucide-react';
import { NamedListColor } from '@/types/wallet';
import {
  createNamedList,
  deleteNamedList,
  getNamedListColorClasses,
  getNamedLists,
  NAMED_LIST_COLORS,
  NamedListDefinition,
  subscribeNamedLists,
  WATCHLIST_LIST_ID,
} from '@/lib/named-lists';

export function useNamedListsState(): NamedListDefinition[] {
  const [lists, setLists] = useState<NamedListDefinition[]>(() => getNamedLists());
  useEffect(() => {
    setLists(getNamedLists());
    return subscribeNamedLists(() => setLists(getNamedLists()));
  }, []);
  return lists;
}

interface NamedListsSelectorProps {
  activeListId: string;
  onSelectList: (listId: string) => void;
  watchlistCount: number;
  addressBookCount: number;
  listCounts: Record<string, number>;
}

export function NamedListsSelector({
  activeListId,
  onSelectList,
  watchlistCount,
  addressBookCount,
  listCounts,
}: NamedListsSelectorProps) {
  const lists = useNamedListsState();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<NamedListColor>('emerald');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createNamedList(newName, newColor);
    if (created) {
      setNewName('');
      setShowCreate(false);
      onSelectList(created.id);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
        <FolderKanban className="w-3.5 h-3.5 text-indigo-400" />
        Lists:
      </span>
      <button
        type="button"
        onClick={() => onSelectList('all')}
        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border ${
          activeListId === 'all'
            ? 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40'
            : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-white'
        }`}
      >
        All
      </button>
      {lists.map((list) => {
        const colors = getNamedListColorClasses(list.color);
        const isActive = activeListId === list.id;
        const count =
          list.id === 'watchlist'
            ? watchlistCount
            : list.id === 'address-book'
              ? addressBookCount
              : (listCounts[list.id] ?? 0);
        return (
          <div key={list.id} className="inline-flex items-center">
            <button
              type="button"
              onClick={() => onSelectList(list.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border ${
                isActive
                  ? `${colors.badgeBg} ${colors.badgeText} ${colors.badgeBorder}`
                  : 'bg-slate-900/60 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
              <span>{list.name}</span>
              <span className="font-mono text-[10px] opacity-80">({count})</span>
            </button>
            {!list.builtIn && isActive && (
              <button
                type="button"
                onClick={() => {
                  deleteNamedList(list.id);
                  onSelectList('all');
                }}
                title={`Delete list ${list.name}`}
                className="ml-1 p-1 text-slate-500 hover:text-red-400 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}
      {!showCreate ? (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-slate-900/60 hover:bg-slate-800 text-slate-300 border border-slate-800"
        >
          <Plus className="w-3 h-3" /> New list
        </button>
      ) : (
        <form onSubmit={handleCreate} className="inline-flex items-center gap-1.5 bg-slate-950/90 border border-slate-700 rounded-lg px-2 py-1">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="List name..."
            className="w-28 bg-transparent text-xs text-white focus:outline-none"
            autoFocus
          />
          <div className="flex items-center gap-1">
            {NAMED_LIST_COLORS.map((color) => {
              const c = getNamedListColorClasses(color);
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  className={`w-3.5 h-3.5 rounded-full ${c.dot} ${newColor === color ? 'ring-2 ring-white' : 'opacity-60'}`}
                  title={color}
                />
              );
            })}
          </div>
          <button type="submit" className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[11px] font-medium">
            Save
          </button>
          <button type="button" onClick={() => setShowCreate(false)} className="text-[11px] text-slate-400 hover:text-white px-1">
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}

interface AddToListDropdownProps {
  disabled?: boolean;
  onAddToList: (listId: string) => void;
  buttonClassName?: string;
}

export function AddToListDropdown({ disabled = false, onAddToList, buttonClassName }: AddToListDropdownProps) {
  const lists = useNamedListsState();
  const [selectedListId, setSelectedListId] = useState<string>(WATCHLIST_LIST_ID);

  return (
    <div className="inline-flex items-center gap-1">
      <select
        value={selectedListId}
        onChange={(e) => setSelectedListId(e.target.value)}
        disabled={disabled}
        aria-label="Select destination list"
        className="px-2 py-1 bg-slate-950/80 border border-slate-700/80 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-indigo-500/60"
      >
        {lists.map((list) => (
          <option key={list.id} value={list.id}>
            {list.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAddToList(selectedListId)}
        className={
          buttonClassName ||
          'inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 disabled:opacity-50 text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-medium transition-colors'
        }
      >
        <ListPlus className="w-3.5 h-3.5" />
        Add to list
      </button>
    </div>
  );
}
