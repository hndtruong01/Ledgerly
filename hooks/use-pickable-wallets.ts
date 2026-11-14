// hooks/use-pickable-wallets.ts — Hydrates MongoDB wallets, Sheet wallets, Named Lists, and Address Book for PickFromWallets
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAddressBookClient, readAddressBookEntries, subscribeAddressBook } from '@/lib/address-book'
import {
  getMemberListIdsForRow,
  getNamedLists,
  getServerMemberListIdsForRow,
  hydrateNamedListsFromServer,
  subscribeNamedLists,
} from '@/lib/named-lists'
import { ALL_WALLETS_LIST_ID, type NamedListDefinition } from '@/lib/named-lists-definitions'
import {
  buildPickableUnifiedRows, buildPickableWalletOptions, computePickableListCounts,
  ensureSheetWalletsLoaded, filterPickableWallets, isSheetWalletsCacheLoading,
  subscribeSheetWalletsCache, type PickableWalletOption,
} from '@/lib/pickable-wallets'
import { subscribeSecretsStatus } from '@/lib/secret-status-client'
import { getInMemorySheetWallets } from '@/lib/sheets/wallets-sync'
import { computePickableSourceCounts, filterPickableBySource, type AddressPlanSourceCounts, type AddressPlanSourceFilter } from '@/lib/vanity-plan/address-input'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export interface UsePickableWalletsParams {
  evmOnly?: boolean
  ownWalletsOnly?: boolean
  chainFilter?: string
  listFilter?: string
  sourceFilter?: AddressPlanSourceFilter
  open?: boolean
}

export interface UsePickableWalletsResult {
  allOptions: PickableWalletOption[]
  totalBeforeListCount: number
  sourceCounts: AddressPlanSourceCounts
  namedLists: NamedListDefinition[]
  listCounts: Record<string, number>
  addressBookSet: ReadonlySet<string>
  isLoading: boolean
  refresh: () => Promise<void>
}

export const usePickableWallets = ({
  evmOnly = false, ownWalletsOnly = false, chainFilter, listFilter = ALL_WALLETS_LIST_ID, sourceFilter = 'all', open = false,
}: UsePickableWalletsParams): UsePickableWalletsResult => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const syncStatus = useWalletStore((s) => s.syncStatus)
  const isRemoteCacheFresh = useWalletStore((s) => s.isRemoteCacheFresh)
  const syncWithMongo = useWalletStore((s) => s.syncWithMongo)

  const [sheetWallets, setSheetWallets] = useState(() => getInMemorySheetWallets())
  const [sheetLoading, setSheetLoading] = useState<boolean>(() => isSheetWalletsCacheLoading())
  const [listsTick, setListsTick] = useState<number>(0)
  const didMountSyncRef = useRef<boolean>(false)

  useEffect(() => {
    const syncSheetState = (): void => {
      setSheetWallets(getInMemorySheetWallets())
      setSheetLoading(isSheetWalletsCacheLoading())
    }
    const u1 = subscribeSheetWalletsCache(syncSheetState)
    const u2 = subscribeNamedLists(() => setListsTick((t) => t + 1))
    const u3 = subscribeAddressBook(() => setListsTick((t) => t + 1))
    const u4 = subscribeSecretsStatus(() => setListsTick((t) => t + 1))

    if (!didMountSyncRef.current) {
      didMountSyncRef.current = true
      if (!isRemoteCacheFresh || (wallets.length === 0 && trackedAddresses.length === 0)) {
        void syncWithMongo()
      }
      void ensureSheetWalletsLoaded(false).then(syncSheetState)
      void hydrateNamedListsFromServer()
      if (readAddressBookEntries().length === 0) void fetchAddressBookClient()
    }

    return () => { u1(); u2(); u3(); u4() }
  }, [isRemoteCacheFresh, syncWithMongo, wallets.length, trackedAddresses.length])

  useEffect(() => {
    if (!open) return
    void hydrateNamedListsFromServer(true)
    void ensureSheetWalletsLoaded(false)
  }, [open])

  const refresh = useCallback(async (): Promise<void> => {
    await Promise.allSettled([
      syncWithMongo({ force: true }),
      ensureSheetWalletsLoaded(true),
      hydrateNamedListsFromServer(true),
      fetchAddressBookClient(),
    ])
    setSheetWallets(getInMemorySheetWallets())
    setSheetLoading(isSheetWalletsCacheLoading())
    setListsTick((t) => t + 1)
  }, [syncWithMongo])

  const namedLists = useMemo(() => {
    void listsTick
    return getNamedLists()
  }, [listsTick])

  const addressBookSet = useMemo(() => {
    void listsTick
    return new Set(readAddressBookEntries().map((e) => e.address.trim().toLowerCase()))
  }, [listsTick])

  const unifiedRows = useMemo(
    () => buildPickableUnifiedRows({ wallets, sheetWallets, trackedAddresses }),
    [wallets, sheetWallets, trackedAddresses],
  )

  const baseOptions = useMemo(() => {
    void listsTick
    return buildPickableWalletOptions(unifiedRows, {
      evmOnly,
      ownWalletsOnly,
      chainFilter,
      getMemberListIds: getMemberListIdsForRow,
      getServerMemberListIds: getServerMemberListIdsForRow,
    })
  }, [unifiedRows, evmOnly, ownWalletsOnly, chainFilter, listsTick])

  const sourceCounts = useMemo(
    () => computePickableSourceCounts(baseOptions),
    [baseOptions],
  )

  const sourceFilteredOptions = useMemo(
    () => filterPickableBySource(baseOptions, sourceFilter),
    [baseOptions, sourceFilter],
  )

  const listCounts = useMemo(
    () => computePickableListCounts(sourceFilteredOptions, namedLists, addressBookSet),
    [sourceFilteredOptions, namedLists, addressBookSet],
  )

  const allOptions = useMemo(
    () => filterPickableWallets(sourceFilteredOptions, '', listFilter, addressBookSet),
    [sourceFilteredOptions, listFilter, addressBookSet],
  )

  return {
    allOptions,
    totalBeforeListCount: sourceFilteredOptions.length,
    sourceCounts,
    namedLists,
    listCounts,
    addressBookSet,
    isLoading: syncStatus === 'syncing' || sheetLoading,
    refresh,
  }
}
