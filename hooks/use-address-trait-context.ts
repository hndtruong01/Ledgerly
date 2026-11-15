// hooks/use-address-trait-context.ts — Unified cohort (Vault + Watchlist + Sheet) + speed + runs context for Analytics and Quick Use
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildCohortTraitIndex,
  resolveTraitSpeedCalibration,
  type CohortTraitIndex,
  type CohortWalletRecord,
  type DriftRunRecord,
  type TraitSpeedCalibration,
} from '@/lib/address-traits'
import { ensureSheetWalletsLoaded, subscribeSheetWalletsCache } from '@/lib/pickable-wallets'
import { getInMemorySheetRuns, loadRunsFromSheetCached, type SheetRunPayload } from '@/lib/sheets/runs-client'
import { getInMemorySheetWallets } from '@/lib/sheets/wallets-sync'
import { loadVanityHistory, type VanityRunHistoryEntry } from '@/lib/vanity-presets'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { RemoteAddressDto } from '@/types/wallet'

export interface AddressTraitContextState {
  cohortWallets: CohortWalletRecord[]
  cohortIndex: CohortTraitIndex
  speedCalibration: TraitSpeedCalibration
  mergedRuns: DriftRunRecord[]
  totalCohortWallets: number
}

export const useAddressTraitContext = (): AddressTraitContextState => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const [sheetWallets, setSheetWallets] = useState<RemoteAddressDto[]>(() => getInMemorySheetWallets())
  const [sheetRuns, setSheetRuns] = useState<SheetRunPayload[]>(() => getInMemorySheetRuns())
  const [localRuns, setLocalRuns] = useState<VanityRunHistoryEntry[]>(() => loadVanityHistory())
  const hydratedRef = useRef<boolean>(false)

  useEffect(() => {
    const syncSheet = (): void => {
      setSheetWallets(getInMemorySheetWallets())
    }
    const unsub = subscribeSheetWalletsCache(syncSheet)
    if (!hydratedRef.current) {
      hydratedRef.current = true
      setLocalRuns(loadVanityHistory())
      void ensureSheetWalletsLoaded(false).then(syncSheet)
      void loadRunsFromSheetCached(false).then((runs) => {
        setSheetRuns(runs)
      }).catch(() => undefined)
    }
    return () => {
      unsub()
    }
  }, [])

  const cohortWallets = useMemo<CohortWalletRecord[]>(() => {
    const out: CohortWalletRecord[] = []
    for (const w of wallets) {
      out.push({
        id: w.id,
        label: w.label,
        address: w.address,
        chainFamily: w.chainFamily,
        createdAt: w.createdAt,
      })
    }
    for (const t of trackedAddresses) {
      out.push({
        id: t.id,
        label: t.label,
        address: t.address,
        chainFamily: t.chainFamily ?? 'evm',
        createdAt: t.createdAt,
      })
    }
    for (const s of sheetWallets) {
      out.push({
        id: s.id,
        label: s.label,
        address: s.address,
        chainFamily: s.chainFamily ?? 'evm',
        createdAt: s.createdAt,
      })
    }
    return out
  }, [wallets, trackedAddresses, sheetWallets])

  const cohortIndex = useMemo(() => buildCohortTraitIndex(cohortWallets), [cohortWallets])

  const mergedRuns = useMemo<DriftRunRecord[]>(() => {
    const byId = new Map<string, DriftRunRecord>()
    for (const r of localRuns) {
      byId.set(r.id, {
        id: r.id,
        timestamp: r.timestamp,
        source: r.source ?? 'vanity',
        patternSummary: r.patternSummary,
        mode: r.mode,
        attempts: r.attempts,
        durationMs: r.durationMs,
        speed: r.speed,
        matchCount: r.matchCount,
        savedCount: r.savedCount,
      })
    }
    for (const sr of sheetRuns) {
      if (!byId.has(sr.runId)) {
        byId.set(sr.runId, {
          id: sr.runId,
          timestamp: sr.time,
          source: sr.source,
          patternSummary: sr.patterns,
          mode: sr.mode,
          attempts: sr.attempts,
          durationMs: Math.round(sr.durationSec * 1000),
          speed: sr.speed,
          matchCount: sr.matchCount,
          savedCount: sr.savedCount,
        })
      }
    }
    return Array.from(byId.values()).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  }, [localRuns, sheetRuns])

  const speedCalibration = useMemo(
    () => resolveTraitSpeedCalibration(mergedRuns),
    [mergedRuns]
  )

  return {
    cohortWallets,
    cohortIndex,
    speedCalibration,
    mergedRuns,
    totalCohortWallets: cohortIndex.totalWallets,
  }
}
