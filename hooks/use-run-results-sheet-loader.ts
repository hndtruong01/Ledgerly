// hooks/use-run-results-sheet-loader.ts — Loads single-date Sheet wallets ONLY when Run results tab is open (no mount/focus/polling loads)
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getInMemorySheetSyncState, getInMemorySheetWallets, loadWalletsFromSheet } from '@/lib/sheets/wallets-sync'
import type { WalletOwnershipTab } from '@/lib/wallet-ownership-tabs'
import type { RemoteAddressDto } from '@/types/wallet'

export interface UseRunResultsSheetLoaderResult {
  sheetDates: string[]
  selectedSheetDate: string
  isLoadingSheet: boolean
  selectSheetDate: (date: string) => void
  refreshSheetDate: () => Promise<void>
}

export const useRunResultsSheetLoader = (params: {
  ownershipTab: WalletOwnershipTab
  setSheetWallets: (items: RemoteAddressDto[]) => void
}): UseRunResultsSheetLoaderResult => {
  const { ownershipTab, setSheetWallets } = params
  const [sheetDates, setSheetDates] = useState<string[]>(() => getInMemorySheetSyncState().dates)
  const [selectedSheetDate, setSelectedSheetDate] = useState<string>(() => getInMemorySheetSyncState().activeDate ?? '')
  const [isLoadingSheet, setIsLoadingSheet] = useState<boolean>(false)
  const loadedKeyRef = useRef<string | null>(null)

  const runLoad = useCallback(async (targetDate?: string, forceRefresh = false): Promise<void> => {
    setIsLoadingSheet(true)
    try {
      const res = await loadWalletsFromSheet({ ...(targetDate ? { date: targetDate } : {}), forceRefresh })
      setSheetWallets(res.items)
      setSheetDates(res.state.dates)
      const resolvedDate = res.state.activeDate ?? targetDate ?? ''
      setSelectedSheetDate(resolvedDate)
      loadedKeyRef.current = resolvedDate || '__latest__'
    } catch {
      setSheetWallets(getInMemorySheetWallets())
    } finally {
      setIsLoadingSheet(false)
    }
  }, [setSheetWallets])

  useEffect(() => {
    if (ownershipTab !== 'run-results') return
    const wanted = selectedSheetDate || '__latest__'
    if (loadedKeyRef.current === wanted && getInMemorySheetWallets().length > 0) return
    void runLoad(selectedSheetDate || undefined, false)
  }, [ownershipTab, selectedSheetDate, runLoad])

  const selectSheetDate = useCallback((date: string): void => {
    setSelectedSheetDate(date)
    if (ownershipTab === 'run-results') void runLoad(date || undefined, false)
  }, [ownershipTab, runLoad])

  const refreshSheetDate = useCallback(async (): Promise<void> => {
    await runLoad(selectedSheetDate || undefined, true)
  }, [selectedSheetDate, runLoad])

  return { sheetDates, selectedSheetDate, isLoadingSheet, selectSheetDate, refreshSheetDate }
}
