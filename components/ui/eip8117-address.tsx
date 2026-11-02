// components/ui/eip8117-address.tsx — ERC-8117 compressed address renderer (0x0‹n›...) and reactive global toggle button
'use client'

import React, { useEffect, useState } from 'react'
import { Minimize2 } from 'lucide-react'
import {
  formatShortAddressEip8117,
  getEip8117Enabled,
  setEip8117Enabled,
  splitEip8117Address,
  subscribeEip8117Enabled,
} from '@/lib/eip8117'

export const useEip8117Format = (): {
  enabled: boolean
  setEnabled: (next: boolean) => void
  toggle: () => void
} => {
  const [enabled, setEnabledState] = useState<boolean>(() => getEip8117Enabled())

  useEffect(() => {
    setEnabledState(getEip8117Enabled())
    return subscribeEip8117Enabled(setEnabledState)
  }, [])

  return {
    enabled,
    setEnabled: (next: boolean) => setEip8117Enabled(next),
    toggle: () => setEip8117Enabled(!getEip8117Enabled()),
  }
}

export interface Eip8117ToggleButtonProps {
  className?: string
  compact?: boolean
}

export const Eip8117ToggleButton = ({
  className = '',
  compact = false,
}: Eip8117ToggleButtonProps): React.ReactElement => {
  const { enabled, toggle } = useEip8117Format()

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={enabled}
      title="Toggle ERC-8117 compressed leading-zero notation (e.g. 0x0‹9›f38210… for addresses with 4+ leading zero nibbles)"
      className={`inline-flex items-center gap-1.5 rounded-md border text-xs font-mono transition-colors cursor-pointer ${
        compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5'
      } ${
        enabled
          ? 'bg-cyan-950/70 border-cyan-500/50 text-cyan-200 hover:bg-cyan-900/60'
          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-900'
      } ${className}`}
    >
      <Minimize2 className="w-3 h-3 text-cyan-400 shrink-0" />
      <span>{compact ? '0x0‹n›' : 'ERC-8117 0x0‹n›'}</span>
      <span
        className={`px-1 py-0.2 rounded text-[9px] font-bold uppercase ${
          enabled ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-400'
        }`}
      >
        {enabled ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}

export interface Eip8117AddressProps {
  address: string
  short?: boolean
  headChars?: number
  tailChars?: number
  twoLine?: boolean
  className?: string
}

export const Eip8117Address = ({
  address,
  short = false,
  headChars = 6,
  tailChars = 4,
  twoLine = false,
  className = '',
}: Eip8117AddressProps): React.ReactElement => {
  const { enabled } = useEip8117Format()
  const clean = address.trim()
  if (!clean) return <span className={`font-mono ${className}`}>—</span>

  const parts = splitEip8117Address(clean, enabled)

  if (parts.isCompressed) {
    const rem = parts.remainder
    const remHead = Math.max(4, headChars - 2)
    const displayRemainder =
      short && rem.length > remHead + tailChars
        ? `${rem.slice(0, remHead)}…${rem.slice(-tailChars)}`
        : rem

    return (
      <span
        title={`${clean} (${parts.zeroCount} leading zero nibbles · ERC-8117 compressed)`}
        className={`font-mono inline-flex items-baseline gap-0.5 ${className}`}
      >
        <span>0x0</span>
        <span className="px-1 py-0.2 rounded bg-cyan-500/20 border border-cyan-500/50 text-cyan-300 text-[10px] font-bold leading-none">
          ‹{parts.zeroCount}›
        </span>
        <span className="break-all">{displayRemainder}</span>
      </span>
    )
  }

  if (short) {
    return (
      <span title={clean} className={`font-mono ${className}`}>
        {formatShortAddressEip8117(clean, false, headChars, tailChars)}
      </span>
    )
  }

  if (twoLine && clean.length >= 42) {
    return (
      <span title={clean} className={`inline-block font-mono leading-tight break-all ${className}`}>
        <span className="block">{clean.slice(0, 21)}</span>
        <span className="block">{clean.slice(21, 42)}</span>
      </span>
    )
  }

  return (
    <span title={clean} className={`font-mono ${className}`}>
      {clean}
    </span>
  )
}
