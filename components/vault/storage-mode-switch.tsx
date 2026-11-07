// components/vault/storage-mode-switch.tsx — Per-source storage mode selector (MongoDB / Sheet / Both) for Vanity and Wordlist, persisted in localStorage
'use client'

import { useEffect, useState } from 'react'
import { Database } from 'lucide-react'
import {
  readStorageBackendMode,
  subscribeStorageBackendMode,
  writeStorageBackendMode,
  type ConfigurableStorageSource,
  type StorageBackendId,
} from '@/lib/storage-backend'

export interface StorageModeSwitchProps {
  source: ConfigurableStorageSource
  disabled?: boolean
  onChange?: (mode: StorageBackendId) => void
}

const STORAGE_MODES: ReadonlyArray<{ id: StorageBackendId; label: string; hint: string }> = [
  { id: 'mongodb', label: 'MongoDB', hint: 'Save addresses & secrets to MongoDB only' },
  { id: 'sheet', label: 'Sheet', hint: 'Save addresses & secrets to Google Sheets via /api/sheet-store only' },
  { id: 'both', label: 'Both', hint: 'Save addresses & secrets to both MongoDB and Google Sheets (requires both acks)' },
]

export const StorageModeSwitch = ({
  source,
  disabled = false,
  onChange,
}: StorageModeSwitchProps): React.ReactElement => {
  const [mode, setMode] = useState<StorageBackendId>(() => readStorageBackendMode(source))

  useEffect(() => {
    setMode(readStorageBackendMode(source))
    return subscribeStorageBackendMode(() => {
      setMode(readStorageBackendMode(source))
    })
  }, [source])

  const handleSelectMode = (nextMode: StorageBackendId): void => {
    if (disabled) return
    const saved = writeStorageBackendMode(source, nextMode)
    setMode(saved)
    onChange?.(saved)
  }

  return (
    <div
      role="group"
      aria-label={`${source === 'vanity' ? 'Vanity' : source === 'wordlist' ? 'Wordlist' : 'Wallets'} storage mode`}
      className="inline-flex items-center gap-1.5 text-xs font-mono"
    >
      <span className="inline-flex items-center gap-1 text-slate-300">
        <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span>Store:</span>
      </span>
      <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
        {STORAGE_MODES.map((opt) => {
          const active = mode === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              title={opt.hint}
              aria-pressed={active}
              onClick={() => handleSelectMode(opt.id)}
              className={`px-2 py-1 text-xs font-mono rounded transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                active
                  ? 'bg-sky-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
