// lib/vanity-plan/quick-select.ts — Pure quick-select batch helpers (All, Top N, Clear) for Pick from Wallets in Vanity Address Plan

export interface QuickSelectCandidate {
  address: string
  label?: string
}

export type QuickSelectMode = 'all' | 'top' | 'clear'

export interface QuickSelectParams<T extends QuickSelectCandidate> {
  visibleOptions: readonly T[]
  selectedAddresses: readonly string[]
  mode: QuickSelectMode
  count?: number
  maxSelect?: number
}

export interface QuickSelectCounts {
  selectedVisible: number
  totalVisible: number
}

export interface QuickSelectResult<T extends QuickSelectCandidate> {
  toAdd: T[]
  nextAddresses: string[]
  addedCount: number
  skippedExistingCount: number
  cappedCount: number
  selectedVisibleCount: number
  totalVisibleCount: number
  notice: string | null
}

export const QUICK_SELECT_TOP_PRESETS: readonly number[] = [5, 10, 20]

const normalizeAddress = (raw: string): string => raw.trim().toLowerCase()

const resolveFiniteCap = (maxSelect?: number): number | null =>
  typeof maxSelect === 'number' && Number.isFinite(maxSelect) && maxSelect > 0
    ? Math.floor(maxSelect)
    : null

export const parseCustomTopCount = (raw: string): number | null => {
  const clean = raw.trim()
  if (!/^\d+$/.test(clean)) return null
  const parsed = Number.parseInt(clean, 10)
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null
}

export const countSelectedVisibleOptions = <T extends QuickSelectCandidate>(
  visibleOptions: readonly T[],
  selectedAddresses: readonly string[],
): QuickSelectCounts => {
  const selectedSet = new Set<string>()
  for (const addr of selectedAddresses) {
    const norm = normalizeAddress(addr)
    if (norm) selectedSet.add(norm)
  }
  const seenVisible = new Set<string>()
  let selectedVisible = 0
  for (const option of visibleOptions) {
    const norm = normalizeAddress(option.address)
    if (!norm || seenVisible.has(norm)) continue
    seenVisible.add(norm)
    if (selectedSet.has(norm)) selectedVisible += 1
  }
  return { selectedVisible, totalVisible: seenVisible.size }
}

export const computeQuickSelectPlan = <T extends QuickSelectCandidate>(
  params: QuickSelectParams<T>,
): QuickSelectResult<T> => {
  const { visibleOptions, selectedAddresses, mode, count, maxSelect } = params
  const existingSet = new Set<string>()
  const normalizedSelected: string[] = []
  for (const addr of selectedAddresses) {
    const trimmed = addr.trim()
    const norm = trimmed.toLowerCase()
    if (!norm || existingSet.has(norm)) continue
    existingSet.add(norm)
    normalizedSelected.push(trimmed)
  }

  const baseCounts = countSelectedVisibleOptions(visibleOptions, normalizedSelected)
  if (mode === 'clear') {
    return {
      toAdd: [],
      nextAddresses: [],
      addedCount: 0,
      skippedExistingCount: 0,
      cappedCount: 0,
      selectedVisibleCount: 0,
      totalVisibleCount: baseCounts.totalVisible,
      notice: null,
    }
  }

  const limit =
    mode === 'top'
      ? typeof count === 'number' && Number.isFinite(count)
        ? Math.max(0, Math.floor(count))
        : 0
      : visibleOptions.length
  const slice = mode === 'top' ? visibleOptions.slice(0, limit) : visibleOptions

  const cap = resolveFiniteCap(maxSelect)
  let remainingSlots = cap === null ? Number.POSITIVE_INFINITY : Math.max(0, cap - existingSet.size)

  const seenInSlice = new Set<string>()
  const toAdd: T[] = []
  let skippedExistingCount = 0
  let cappedCount = 0

  for (const option of slice) {
    const trimmed = option.address.trim()
    const norm = trimmed.toLowerCase()
    if (!norm || seenInSlice.has(norm)) continue
    seenInSlice.add(norm)
    if (existingSet.has(norm)) {
      skippedExistingCount += 1
      continue
    }
    if (remainingSlots <= 0) {
      cappedCount += 1
      continue
    }
    toAdd.push(option)
    remainingSlots -= 1
  }

  const nextAddresses = [...normalizedSelected, ...toAdd.map((item) => item.address.trim())]
  const nextCounts = countSelectedVisibleOptions(visibleOptions, nextAddresses)

  let notice: string | null = null
  if (cappedCount > 0 && cap !== null) {
    notice =
      toAdd.length === 0
        ? `Plan limit (${cap}) reached — ${cappedCount} skipped.`
        : `Added ${toAdd.length}; capped at ${cap} (${cappedCount} skipped).`
  }

  return {
    toAdd,
    nextAddresses,
    addedCount: toAdd.length,
    skippedExistingCount,
    cappedCount,
    selectedVisibleCount: nextCounts.selectedVisible,
    totalVisibleCount: nextCounts.totalVisible,
    notice,
  }
}
