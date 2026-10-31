// components/ui/sortable-table.tsx — Shared useSortableTable hook and clickable SortableColumnHeader component with ascending/descending arrows
'use client'

import { useCallback, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import {
  sortTableRows,
  type ColumnSortKind,
  type SortableColumnDef,
  type SortColumnComparatorMap,
  type SortDirection,
  type SortState,
  type TableSortState,
} from '@/lib/sortable-table'

export type { ColumnSortKind, SortableColumnDef, SortColumnComparatorMap, SortDirection, SortState, TableSortState }

export interface UseSortableTableOptions<T, K extends string> {
  rows: readonly T[]
  columns?: ReadonlyArray<SortableColumnDef<T, K>>
  comparators?: SortColumnComparatorMap<T, K>
  defaultSort: SortState<K>
  externalSort?: SortState<K>
  sortState?: SortState<K>
  onSortChange?: (next: SortState<K>) => void
  tieBreaker?: (a: T, b: T) => number
}

export interface UseSortableTableResult<T, K extends string> {
  sortedRows: T[]
  sort: SortState<K>
  sortState: SortState<K>
  setSort: (next: SortState<K>) => void
  toggleSort: (column: K) => void
}

export function useSortableTable<T, K extends string>({
  rows,
  columns,
  comparators,
  defaultSort,
  externalSort,
  sortState: controlledSortState,
  onSortChange,
  tieBreaker,
}: UseSortableTableOptions<T, K>): UseSortableTableResult<T, K> {
  const [internalSort, setInternalSort] = useState<SortState<K>>(defaultSort)
  const activeSort = externalSort ?? controlledSortState ?? internalSort

  const setSort = useCallback(
    (next: SortState<K>): void => {
      setInternalSort(next)
      onSortChange?.(next)
    },
    [onSortChange]
  )

  const toggleSort = useCallback(
    (column: K): void => {
      const colDef = columns?.find((c) => c.key === column)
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

  const sortedRows = useMemo(() => {
    if (comparators) {
      const cmpFn = comparators[activeSort.column]
      if (!cmpFn || rows.length <= 1) return [...rows]
      const factor = activeSort.direction === 'asc' ? 1 : -1
      return [...rows].sort((a, b) => {
        const res = cmpFn(a, b) * factor
        if (res !== 0) return res
        return tieBreaker ? tieBreaker(a, b) : 0
      })
    }
    if (columns) {
      return sortTableRows(rows, columns, activeSort, tieBreaker)
    }
    return [...rows]
  }, [rows, columns, comparators, activeSort, tieBreaker])

  return {
    sortedRows,
    sort: activeSort,
    sortState: activeSort,
    setSort,
    toggleSort,
  }
}

export interface SortableColumnHeaderProps<K extends string> {
  column: K
  label: React.ReactNode
  activeSort?: SortState<K>
  sortState?: SortState<K>
  onToggleSort?: (column: K) => void
  onToggle?: (column: K) => void
  defaultDirection?: SortDirection
  align?: 'left' | 'right' | 'center'
  className?: string
  style?: React.CSSProperties
  title?: string
}

export function SortableColumnHeader<K extends string>({
  column,
  label,
  activeSort,
  sortState,
  onToggleSort,
  onToggle,
  align = 'left',
  className = 'py-2.5 px-2.5',
  style,
  title,
}: SortableColumnHeaderProps<K>): React.ReactElement {
  const resolvedSort = activeSort ?? sortState
  const isActive = resolvedSort ? resolvedSort.column === column : false
  const direction = resolvedSort?.direction ?? 'asc'
  const alignClass =
    align === 'right'
      ? 'text-right justify-end'
      : align === 'center'
        ? 'text-center justify-center'
        : 'text-left justify-start'

  return (
    <th
      style={style}
      aria-sort={isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`${className} select-none`}
    >
      <button
        type="button"
        onClick={() => {
          onToggleSort?.(column)
          onToggle?.(column)
        }}
        title={title ?? `Sort by ${typeof label === 'string' ? label : column}`}
        className={`group inline-flex items-center gap-1 w-full font-inherit cursor-pointer transition-colors ${alignClass} ${
          isActive ? 'text-sky-300 font-semibold' : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <span className="truncate">{label}</span>
        {isActive ? (
          direction === 'asc' ? (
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
