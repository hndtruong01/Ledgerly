// components/ui/sortable-table.tsx — Shared useSortableTable hook and clickable SortableColumnHeader component with ascending/descending arrows
'use client'

import { useCallback, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import {
  sortTableRows,
  type ColumnSortKind,
  type SortableColumnDef,
  type SortDirection,
  type SortState,
} from '@/lib/sortable-table'

export type { ColumnSortKind, SortableColumnDef, SortDirection, SortState }

export interface UseSortableTableOptions<T, K extends string> {
  rows: readonly T[]
  columns: ReadonlyArray<SortableColumnDef<T, K>>
  defaultSort: SortState<K>
  externalSort?: SortState<K>
  onSortChange?: (next: SortState<K>) => void
  tieBreaker?: (a: T, b: T) => number
}

export interface UseSortableTableResult<T, K extends string> {
  sortedRows: T[]
  sort: SortState<K>
  setSort: (next: SortState<K>) => void
  toggleSort: (column: K) => void
}

export function useSortableTable<T, K extends string>({
  rows,
  columns,
  defaultSort,
  externalSort,
  onSortChange,
  tieBreaker,
}: UseSortableTableOptions<T, K>): UseSortableTableResult<T, K> {
  const [internalSort, setInternalSort] = useState<SortState<K>>(defaultSort)
  const activeSort = externalSort ?? internalSort

  const setSort = useCallback(
    (next: SortState<K>): void => {
      setInternalSort(next)
      onSortChange?.(next)
    },
    [onSortChange]
  )

  const toggleSort = useCallback(
    (column: K): void => {
      const colDef = columns.find((c) => c.key === column)
      const defaultDir: SortDirection =
        colDef?.defaultDirection ??
        (colDef?.kind === 'number' || colDef?.kind === 'date' ? 'desc' : 'asc')

      const next: SortState<K> =
        activeSort.column === column
          ? { column, direction: activeSort.direction === 'asc' ? 'desc' : 'asc' }
          : { column, direction: defaultDir }

      setInternalSort(next)
      onSortChange?.(next)
    },
    [activeSort, columns, onSortChange]
  )

  const sortedRows = useMemo(
    () => sortTableRows(rows, columns, activeSort, tieBreaker),
    [rows, columns, activeSort, tieBreaker]
  )

  return {
    sortedRows,
    sort: activeSort,
    setSort,
    toggleSort,
  }
}

export interface SortableColumnHeaderProps<K extends string> {
  column: K
  label: React.ReactNode
  activeSort: SortState<K>
  onToggleSort: (column: K) => void
  align?: 'left' | 'right' | 'center'
  className?: string
  style?: React.CSSProperties
  title?: string
}

export function SortableColumnHeader<K extends string>({
  column,
  label,
  activeSort,
  onToggleSort,
  align = 'left',
  className = 'py-2.5 px-2.5',
  style,
  title,
}: SortableColumnHeaderProps<K>): React.ReactElement {
  const isActive = activeSort.column === column
  const alignClass =
    align === 'right'
      ? 'text-right justify-end'
      : align === 'center'
        ? 'text-center justify-center'
        : 'text-left justify-start'

  return (
    <th
      style={style}
      aria-sort={isActive ? (activeSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`${className} select-none`}
    >
      <button
        type="button"
        onClick={() => onToggleSort(column)}
        title={title ?? `Sort by ${typeof label === 'string' ? label : column}`}
        className={`group inline-flex items-center gap-1 w-full font-inherit cursor-pointer transition-colors ${alignClass} ${
          isActive ? 'text-sky-300 font-semibold' : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <span className="truncate">{label}</span>
        {isActive ? (
          activeSort.direction === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-sky-400 shrink-0" aria-label="Sorted ascending" />
          ) : (
            <ArrowDown className="w-3 h-3 text-sky-400 shrink-0" aria-label="Sorted descending" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 opacity-35 group-hover:opacity-80 shrink-0 transition-opacity" aria-hidden="true" />
        )}
      </button>
    </th>
  )
}
