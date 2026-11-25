// hooks/use-base58-working-state.ts — Debounced working-pattern persistence and New-pattern reset sync for VanityBase58Panel
'use client'

import { useEffect, useRef } from 'react'
import { loadWorkingBase58State, saveWorkingBase58State, type Base58WorkingPatternState } from '@/lib/vanity-pattern-storage'
import { parseNonEvmVanityQueryParams } from '@/lib/vanity-quick-use-non-evm'
import { DEFAULT_BASE58_WORKING_STATE } from '@/lib/vanity-reset'
import type { Base58PlacementMode, Base58VanityChain, NonEvmSecretMode } from '@/lib/vanity-base58'

export const useBase58WorkingState = (params: {
  chain: Base58VanityChain; mode: Base58PlacementMode; pattern: string; caseSensitive: boolean; secretMode: NonEvmSecretMode
  resetNonce: number; isRunning: boolean; stopLoop: () => void
  onHydrateOrReset: (next: Base58WorkingPatternState, isReset: boolean) => void
}): void => {
  const { chain, mode, pattern, caseSensitive, secretMode, resetNonce, isRunning, stopLoop, onHydrateOrReset } = params
  const hydratedRef = useRef<boolean>(false), dirtyRef = useRef<boolean>(false), suppressPersistRef = useRef<boolean>(false)
  const lastResetNonceRef = useRef<number>(resetNonce), latestRef = useRef<Base58WorkingPatternState>({ chain, mode, pattern, caseSensitive, secretMode })
  const onHydrateOrResetRef = useRef(onHydrateOrReset); onHydrateOrResetRef.current = onHydrateOrReset
  const isRunningRef = useRef<boolean>(isRunning); isRunningRef.current = isRunning

  useEffect(() => {
    const fromUrl = parseNonEvmVanityQueryParams(window.location.search)
    const initial = fromUrl ?? loadWorkingBase58State()
    if (initial) { latestRef.current = initial; onHydrateOrResetRef.current(initial, false) }
    hydratedRef.current = true
    const flush = (): void => { if (hydratedRef.current && dirtyRef.current) { dirtyRef.current = false; saveWorkingBase58State(latestRef.current) } }
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush(); stopLoop() }
  }, [stopLoop])

  useEffect(() => {
    if (resetNonce === lastResetNonceRef.current) return
    lastResetNonceRef.current = resetNonce
    if (isRunningRef.current) return
    suppressPersistRef.current = true; dirtyRef.current = false
    latestRef.current = { ...DEFAULT_BASE58_WORKING_STATE }
    onHydrateOrResetRef.current(DEFAULT_BASE58_WORKING_STATE, true)
  }, [resetNonce])

  useEffect(() => {
    latestRef.current = { chain, mode, pattern, caseSensitive, secretMode }
    if (!hydratedRef.current) return
    if (suppressPersistRef.current) { suppressPersistRef.current = false; dirtyRef.current = false; return }
    dirtyRef.current = true
    const t = window.setTimeout(() => { dirtyRef.current = false; saveWorkingBase58State(latestRef.current) }, 250)
    return () => window.clearTimeout(t)
  }, [chain, mode, pattern, caseSensitive, secretMode])
}
