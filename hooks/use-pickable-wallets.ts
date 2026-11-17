// hooks/use-pickable-wallets.ts — Hydrates MongoDB wallets, Sheet wallets, Named Lists, and Address Book for PickFromWallets
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAddressBookClient, readAddressBookEntries, subscribeAddressBook } from '@/lib/address-book'
import {
  getMemberListIdsForRow,
  getNamedListMemberRecords,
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
  includeSheet?: boolean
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
  evmOnly = false, ownWalletsOnly = false, chainFilter, listFilter = ALL_WALLETS_LIST_ID,
  sourceFilter = 'all', includeSheet = true, open = false,
}: UsePickableWalletsParams): UsePickableWalletsResult => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const syncStatus = useWalletStore((s) => s.syncStatus)
  const isRemoteCacheFresh = useWalletStore((s) => s.isRemoteCacheFresh)
  const syncWithMongo = useWalletStore((s) => s.syncWithMongo)

  const [sheetWallets, setSheetWallets] = useState(() => (includeSheet ? getInMemorySheetWallets() : []))
  const [sheetLoading, setSheetLoading] = useState<boolean>(() => (includeSheet ? isSheetWalletsCacheLoading() : false))
  const [listsTick, setListsTick] = useState<number>(0)
  const didMountSyncRef = useRef<boolean>(false)

  useEffect(() => {
    const syncSheetState = (): void => {
      if (!includeSheet) return
      setSheetWallets(getInMemorySheetWallets())
      setSheetLoading(isSheetWalletsCacheLoading())
    }
    const u1 = includeSheet ? subscribeSheetWalletsCache(syncSheetState) : () => {}
    const u2 = subscribeNamedLists(() => setListsTick((t) => t + 1))
    const u3 = subscribeAddressBook(() => setListsTick((t) => t + 1))
    const u4 = subscribeSecretsStatus(() => setListsTick((t) => t + 1))

    if (!didMountSyncRef.current) {
      didMountSyncRef.current = true
      if (!isRemoteCacheFresh || (wallets.length === 0 && trackedAddresses.length === 0)) {
        void syncWithMongo()
      }
      void hydrateNamedListsFromServer()
      if (readAddressBookEntries().length === 0) void fetchAddressBookClient()
    }

    return () => { u1(); u2(); u3(); u4() }
  }, [includeSheet, isRemoteCacheFresh, syncWithMongo, wallets.length, trackedAddresses.length])

  useEffect(() => {
    if (!open) return
    void hydrateNamedListsFromServer(true)
    if (wallets.length === 0 && trackedAddresses.length === 0) void syncWithMongo({ force: true })
    if (readAddressBookEntries().length === 0) void fetchAddressBookClient()
  }, [open, syncWithMongo, wallets.length, trackedAddresses.length])

  const refresh = useCallback(async (): Promise<void> => {
    const tasks: Promise<unknown>[] = [
      syncWithMongo({ force: true }),
      hydrateNamedListsFromServer(true),
      fetchAddressBookClient(),
    ]
    if (includeSheet) tasks.push(ensureSheetWalletsLoaded(true))
    await Promise.allSettled(tasks)
    if (includeSheet) {
      setSheetWallets(getInMemorySheetWallets())
      setSheetLoading(isSheetWalletsCacheLoading())
    }
    setListsTick((t) => t + 1)
  }, [includeSheet, syncWithMongo])

  const namedLists = useMemo(() => {
    void listsTick
    return getNamedLists()
  }, [listsTick])

  const addressBookEntries = useMemo(() => {
    void listsTick
    return readAddressBookEntries()
  }, [listsTick])

  const addressBookSet = useMemo(
    () => new Set(addressBookEntries.map((e) => e.address.trim().toLowerCase())),
    [addressBookEntries],
  )

  const listMemberRecords = useMemo(() => {
    void listsTick
    return getNamedListMemberRecords()
  }, [listsTick])

  const unifiedRows = useMemo(
    () =>
      buildPickableUnifiedRows({
        wallets,
        sheetWallets: includeSheet ? sheetWallets : [],
        trackedAddresses,
        listMemberRecords,
        addressBookEntries,
      }),
    [wallets, includeSheet, sheetWallets, trackedAddresses, listMemberRecords, addressBookEntries],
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

  const effectiveSourceFilter: AddressPlanSourceFilter = includeSheet ? sourceFilter : 'mongodb'

  const sourceCounts = useMemo(
    () => computePickableSourceCounts(baseOptions),
    [baseOptions],
  )

  const sourceFilteredOptions = useMemo(
    () => filterPickableBySource(baseOptions, effectiveSourceFilter),
    [baseOptions, effectiveSourceFilter],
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
    isLoading: syncStatus === 'syncing' || (includeSheet && sheetLoading),
    refresh,
  }
}
