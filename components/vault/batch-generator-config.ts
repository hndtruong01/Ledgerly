// components/vault/batch-generator-config.ts — Config state and persistence for BatchGeneratorSection
'use client'

import { useCallback, useRef, useState } from 'react'
import {
  resolveWordlistInitialConfig,
  writeWordlistRunConfig,
  type WordlistPersistedConfig,
} from '@/lib/autostart-manager'
import type { FixedLastWordSetting } from '@/components/vault/wordlist-fixed-last-word-control'
import type { BatchRunMode, BatchSecretType, BatchThrottle } from '@/lib/batch-generator-worker'
import { DEFAULT_FIXED_LAST_WORD } from '@/lib/bip39-fixed-last-word'
import type { MnemonicWordCount } from '@/types/wallet'

export interface BatchGeneratorConfigState {
  secretType: BatchSecretType
  wordCount: MnemonicWordCount
  runMode: BatchRunMode
  targetQuantity: number
  targetDuration: number
  throttle: BatchThrottle
  autoSave: boolean
  labelPrefix: string
  fixedLastWord: FixedLastWordSetting
  autoSaveRef: React.MutableRefObject<boolean>
  setSecretType: (val: BatchSecretType) => void
  setWordCount: (val: MnemonicWordCount) => void
  setRunMode: (val: BatchRunMode) => void
  setTargetQuantity: (val: number) => void
  setTargetDuration: (val: number) => void
  setThrottle: (val: BatchThrottle) => void
  setLabelPrefix: (val: string) => void
  setFixedLastWord: (val: FixedLastWordSetting) => void
  handleSetAutoSave: (val: boolean) => void
  applyResolvedConfig: (resolved: WordlistPersistedConfig) => void
}

export const useBatchGeneratorConfig = (initCfg: WordlistPersistedConfig): BatchGeneratorConfigState => {
  const [secretType, setSecretTypeState] = useState<BatchSecretType>(() => initCfg.secretType)
  const [wordCount, setWordCountState] = useState<MnemonicWordCount>(() => initCfg.words)
  const [runMode, setRunModeState] = useState<BatchRunMode>(() => initCfg.runMode)
  const [targetQuantity, setTargetQuantityState] = useState<number>(() => initCfg.quantity)
  const [targetDuration, setTargetDurationState] = useState<number>(() => initCfg.seconds)
  const [throttle, setThrottleState] = useState<BatchThrottle>(() => initCfg.throttle)
  const [autoSave, setAutoSave] = useState<boolean>(() => initCfg.autoSave)
  const [labelPrefix, setLabelPrefixState] = useState<string>(() => initCfg.labelPrefix)
  const [fixedLastWord, setFixedLastWord] = useState<FixedLastWordSetting>({
    enabled: false,
    word: DEFAULT_FIXED_LAST_WORD,
  })
  const autoSaveRef = useRef<boolean>(autoSave)

  const setSecretType = useCallback((val: BatchSecretType): void => {
    setSecretTypeState(val)
    writeWordlistRunConfig({ secretType: val })
  }, [])

  const setWordCount = useCallback((val: MnemonicWordCount): void => {
    setWordCountState(val)
    writeWordlistRunConfig({ words: val })
  }, [])

  const setRunMode = useCallback((val: BatchRunMode): void => {
    setRunModeState(val)
    writeWordlistRunConfig({ runMode: val })
  }, [])

  const setTargetQuantity = useCallback((val: number): void => {
    const c = Math.max(1, Math.min(1000, Math.round(val) || 1))
    setTargetQuantityState(c)
    writeWordlistRunConfig({ quantity: c })
  }, [])

  const setTargetDuration = useCallback((val: number): void => {
    const c = Math.max(1, Math.min(60, Math.round(val) || 1))
    setTargetDurationState(c)
    writeWordlistRunConfig({ seconds: c })
  }, [])

  const setThrottle = useCallback((val: BatchThrottle): void => {
    setThrottleState(val)
    writeWordlistRunConfig({ throttle: val })
  }, [])

  const setLabelPrefix = useCallback((val: string): void => {
    setLabelPrefixState(val)
    writeWordlistRunConfig({ labelPrefix: val })
  }, [])

  const handleSetAutoSave = useCallback((val: boolean): void => {
    autoSaveRef.current = val
    setAutoSave(val)
    writeWordlistRunConfig({ autoSave: val })
  }, [])

  const applyResolvedConfig = useCallback((resolved: WordlistPersistedConfig): void => {
    setSecretTypeState(resolved.secretType)
    setWordCountState(resolved.words)
    setRunModeState(resolved.runMode)
    setTargetQuantityState(resolved.quantity)
    setTargetDurationState(resolved.seconds)
    setThrottleState(resolved.throttle)
    setLabelPrefixState(resolved.labelPrefix)
    setAutoSave(resolved.autoSave)
    autoSaveRef.current = resolved.autoSave
  }, [])

  return {
    secretType, wordCount, runMode, targetQuantity, targetDuration, throttle, autoSave, labelPrefix,
    fixedLastWord, autoSaveRef, setSecretType, setWordCount, setRunMode, setTargetQuantity,
    setTargetDuration, setThrottle, setLabelPrefix, setFixedLastWord, handleSetAutoSave,
    applyResolvedConfig,
  }
}
