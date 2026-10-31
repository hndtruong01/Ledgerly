// lib/sortable-table.ts — Pure table sorting comparators (numeric, raw hex address, date, string) and URL state serialization helpers

export type SortDirection = 'asc' | 'desc'

export interface SortState<K extends string = string> {
  column: K
  direction: SortDirection
}

export type TableSortState<K extends string = string> = SortState<K>

export type SortColumnComparatorMap<T, K extends string = string> = Record<K, (a: T, b: T) => number>

export type ColumnSortKind = 'string' | 'number' | 'address' | 'date'

export type ColumnValue = string | number | bigint | boolean | null | undefined

export interface SortableColumnDef<T, K extends string = string> {
  key: K
  kind?: ColumnSortKind
  defaultDirection?: SortDirection
  getValue: (row: T) => ColumnValue
}

const HEX_ADDRESS_RE = /^0x[0-9a-fA-F]+$/

export function toNumericValue(val: ColumnValue): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  if (typeof val === 'bigint') return Number(val)
  if (typeof val === 'boolean') return val ? 1 : 0
  if (typeof val === 'string') {
    const cleaned = val.replace(/[,$%\s+]/g, '').trim()
    const parsed = Number(cleaned)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

export function compareNumbers(a: ColumnValue, b: ColumnValue): number {
  const numA = toNumericValue(a)
  const numB = toNumericValue(b)
  if (numA === numB) return 0
  return numA < numB ? -1 : 1
}

export function compareAddressesHex(a: ColumnValue, b: ColumnValue): number {
  const rawA = String(a ?? '').trim()
  const rawB = String(b ?? '').trim()
  if (!rawA && !rawB) return 0
  if (!rawA) return -1
  if (!rawB) return 1

  const isHexA = HEX_ADDRESS_RE.test(rawA)
  const isHexB = HEX_ADDRESS_RE.test(rawB)

  if (isHexA && isHexB) {
    try {
      const bigA = BigInt(rawA.toLowerCase())
      const bigB = BigInt(rawB.toLowerCase())
      if (bigA === bigB) return 0
      return bigA < bigB ? -1 : 1
    } catch {
      const normA = rawA.slice(2).toLowerCase().padStart(64, '0')
      const normB = rawB.slice(2).toLowerCase().padStart(64, '0')
      return normA < normB ? -1 : normA > normB ? 1 : 0
    }
  }

  const lowerA = rawA.toLowerCase()
  const lowerB = rawB.toLowerCase()
  return lowerA < lowerB ? -1 : lowerA > lowerB ? 1 : 0
}

export function compareDates(a: ColumnValue, b: ColumnValue): number {
  const toMs = (v: ColumnValue): number => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0
    if (typeof v === 'bigint') return Number(v)
    if (typeof v === 'string') {
      const trimmed = v.trim()
      if (!trimmed) return 0
      const asNum = Number(trimmed)
      if (Number.isFinite(asNum)) return asNum
      const parsed = Date.parse(trimmed)
      return Number.isFinite(parsed) ? parsed : 0
    }
    return 0
  }
  const msA = toMs(a)
  const msB = toMs(b)
  if (msA === msB) return 0
  return msA < msB ? -1 : 1
}

export function compareStrings(a: ColumnValue, b: ColumnValue): number {
  const strA = String(a ?? '').trim()
  const strB = String(b ?? '').trim()
  if (!strA && !strB) return 0
  if (!strA) return -1
  if (!strB) return 1
  return strA.localeCompare(strB, undefined, { numeric: true, sensitivity: 'base' })
}

export function compareColumnValues(
  a: ColumnValue,
  b: ColumnValue,
  kind: ColumnSortKind = 'string'
): number {
  if (kind === 'number') return compareNumbers(a, b)
  if (kind === 'address') return compareAddressesHex(a, b)
  if (kind === 'date') return compareDates(a, b)
  return compareStrings(a, b)
}

export function sortTableRows<T, K extends string>(
  rows: readonly T[],
  columns: ReadonlyArray<SortableColumnDef<T, K>>,
  sort: SortState<K>,
  tieBreaker?: (a: T, b: T) => number
): T[] {
  const col = columns.find((c) => c.key === sort.column) ?? columns[0]
  if (!col || rows.length <= 1) return [...rows]

  const factor = sort.direction === 'asc' ? 1 : -1
  const kind = col.kind ?? 'string'

  return [...rows].sort((rowA, rowB) => {
    const valA = col.getValue(rowA)
    const valB = col.getValue(rowB)
    const cmp = compareColumnValues(valA, valB, kind) * factor
    if (cmp !== 0) return cmp
    return tieBreaker ? tieBreaker(rowA, rowB) : 0
  })
}

export function serializeSortParam<K extends string>(sort: SortState<K>): string {
  return `${sort.column}:${sort.direction}`
}

export function parseSortParam<K extends string>(
  raw: string | null | undefined,
  allowedColumns: readonly K[],
  fallback: SortState<K>,
  legacyAliases?: Readonly<Record<string, SortState<K>>>
): SortState<K> {
  if (!raw || !raw.trim()) return fallback
  const trimmed = raw.trim()

  if (legacyAliases && legacyAliases[trimmed]) {
    return legacyAliases[trimmed]
  }

  const parts = trimmed.split(':')
  const colCandidate = parts[0]?.trim() ?? ''
  const dirCandidate = parts[1]?.trim().toLowerCase() ?? ''

  const matchedCol = allowedColumns.find((c) => c === colCandidate)
  if (!matchedCol) return fallback

  const direction: SortDirection =
    dirCandidate === 'asc' || dirCandidate === 'desc'
      ? dirCandidate
      : fallback.column === matchedCol
        ? fallback.direction
        : 'desc'

  return { column: matchedCol, direction }
}
