// components/vault/use-partial-key-recovery-matches.ts — Memory-only secret map and toggle-aware single canonical save coordinator
'use client'

import { useCallback, useRef, useState } from 'react'
import { privateKeyToAddress } from 'viem/accounts'
import type { PartialKeyMatchItem } from '@/components/vault/partial-key-recovery-match-card'
import { saveCanonicalWalletRecord } from '@/lib/canonical-wallet-save'
import type { RecoveryMatchSaveState, RecoveryRecentMatchSnapshot } from '@/lib/partial-key-recovery'

export interface UseRecoveryMatchesDeps {
  readonly getLiveAutoSaveToggle: () => boolean
  readonly recordMatchLog: (match: RecoveryRecentMatchSnapshot, bumpCount: boolean) => void
  readonly updateMatchSaveLogState: (matchId: string, saveState: RecoveryMatchSaveState) => void
}

export const usePartialKeyRecoveryMatches = ({
  getLiveAutoSaveToggle,
  recordMatchLog,
  updateMatchSaveLogState,
}: UseRecoveryMatchesDeps) => {
  const [matches, setMatches] = useState<PartialKeyMatchItem[]>([])
  const secretMapRef = useRef<Map<string, string>>(new Map())
  const seenAddrsRef = useRef<Set<string>>(new Set())
  const getLiveToggleRef = useRef<() => boolean>(getLiveAutoSaveToggle)
  getLiveToggleRef.current = getLiveAutoSaveToggle

  const persistMatchRecord = useCallback(async (
    item: Pick<PartialKeyMatchItem, 'id' | 'address' | 'shardIndex' | 'index'>,
    isAuto: boolean,
  ): Promise<void> => {
    const hexKey = secretMapRef.current.get(item.id)
    if (!hexKey) {
      setMatches((prev) => prev.map((m) => (m.id === item.id ? { ...m, saveState: 'not-synced', saveError: 'Key missing from memory' } : m)))
      updateMatchSaveLogState(item.id, 'not-synced')
      return
    }
    if (isAuto && !getLiveToggleRef.current()) {
      setMatches((prev) => prev.map((m) => (m.id === item.id ? { ...m, saveState: 'not-saved', saveError: undefined } : m)))
      updateMatchSaveLogState(item.id, 'not-saved')
      return
    }
    setMatches((prev) => prev.map((m) => (m.id === item.id ? { ...m, saveState: 'saving', saveError: undefined } : m)))
    updateMatchSaveLogState(item.id, 'saving')
    try {
      await saveCanonicalWalletRecord({
        label: `Recovered Shard #${item.shardIndex + 1}`,
        chain: 'ethereum',
        chainFamily: 'evm',
        address: item.address,
        type: 'key',
        privateKey: hexKey,
        derivationPath: 'partial-key-recovery',
        actionType: isAuto ? 'auto-save-on-match' : 'manual-save',
        isAutoSave: isAuto,
        ...(isAuto ? { autoSaveEnabled: true, getAutoSaveToggle: () => getLiveToggleRef.current() } : {}),
        skipRemoteSync: false,
      })
      setMatches((prev) => prev.map((m) => (m.id === item.id ? { ...m, saveState: 'saved', saveError: undefined } : m)))
      updateMatchSaveLogState(item.id, 'saved')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Vault sync failed'
      const refusedAuto = msg.toLowerCase().includes('auto-save is off')
      const nextState: RecoveryMatchSaveState = refusedAuto ? 'not-saved' : 'not-synced'
      setMatches((prev) => prev.map((m) => (m.id === item.id ? { ...m, saveState: nextState, saveError: refusedAuto ? undefined : msg } : m)))
      updateMatchSaveLogState(item.id, nextState)
    }
  }, [updateMatchSaveLogState])

  const handleDiscoveredMatch = useCallback((shardIdx: number, foundKey: string, derivedAddress: string, index: bigint): void => {
    const cleanHex = foundKey.startsWith('0x') ? foundKey.slice(2) : foundKey
    const hexKey: `0x${string}` = `0x${cleanHex}`
    if (privateKeyToAddress(hexKey).toLowerCase() !== derivedAddress.toLowerCase()) return
    const addrLower = derivedAddress.toLowerCase()
    if (seenAddrsRef.current.has(addrLower)) return
    seenAddrsRef.current.add(addrLower)

    const id = `pkr-${shardIdx}-${index.toString()}-${Date.now()}`
    secretMapRef.current.set(id, hexKey)
    const autoOn = getLiveToggleRef.current()
    const initialState: RecoveryMatchSaveState = autoOn ? 'saving' : 'not-saved'
    const newItem: PartialKeyMatchItem = { id, address: derivedAddress, shardIndex: shardIdx, index: index.toString(), saveState: initialState }
    setMatches((prev) => [newItem, ...prev])
    recordMatchLog({ id, address: derivedAddress, shardIndex: shardIdx, index: index.toString(), saveState: initialState }, true)
    if (autoOn) void persistMatchRecord(newItem, true)
  }, [persistMatchRecord, recordMatchLog])

  const saveMatchManually = useCallback((matchId: string): void => {
    const found = matches.find((m) => m.id === matchId)
    if (!found || found.saveState === 'saving' || found.saveState === 'saved') return
    void persistMatchRecord(found, false)
  }, [matches, persistMatchRecord])

  const resetMatchesForRun = useCallback((): void => {
    secretMapRef.current.clear()
    seenAddrsRef.current.clear()
    setMatches([])
  }, [])

  const clearSecretsMemory = useCallback((): void => {
    secretMapRef.current.clear()
  }, [])

  const resolveSecret = useCallback((id: string): string | null => secretMapRef.current.get(id) ?? null, [])

  return { matches, handleDiscoveredMatch, saveMatchManually, resetMatchesForRun, clearSecretsMemory, resolveSecret }
}
