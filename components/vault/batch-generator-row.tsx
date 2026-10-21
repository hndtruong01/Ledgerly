// components/vault/batch-generator-row.tsx — Memoized row for batch generated wallets
'use client'

import React from 'react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'

interface BatchResultRowProps {
  item: GeneratedWalletResult
  isSelected: boolean
  isRevealed: boolean
  isCopied: boolean
  onToggleSelect: (index: number) => void
  onToggleReveal: (index: number) => void
  onCopy: (item: GeneratedWalletResult) => void
}

export const BatchResultRow = React.memo(function BatchResultRow({
  item,
  isSelected,
  isRevealed,
  isCopied,
  onToggleSelect,
  onToggleReveal,
  onCopy,
}: BatchResultRowProps): React.ReactElement {
  return (
    <tr className={`h-10 hover:bg-slate-800/40 transition-colors ${isSelected ? 'bg-sky-950/20' : ''}`}>
      <td className="py-2 px-3 w-10">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(item.index)}
          className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer"
        />
      </td>
      <td className="py-2 px-3 w-16 text-slate-400 font-mono tabular-nums text-xs">
        #{item.index}
      </td>
      <td className="py-2 px-3 text-sky-400 select-all font-mono text-xs truncate max-w-[220px]">
        {item.address}
      </td>
      <td className="py-2 px-3 text-slate-300 font-mono text-xs">
        <div className="flex items-center gap-2">
          <span className={isRevealed ? 'text-amber-200 select-all' : 'text-slate-600 select-none'}>
            {isRevealed ? item.phrase : item.phrase.split(' ').map(() => '••••').join(' ')}
          </span>
          <button
            type="button"
            onClick={() => onToggleReveal(item.index)}
            className="text-slate-500 hover:text-slate-300 cursor-pointer p-0.5"
            title={isRevealed ? 'Mask seed' : 'Reveal seed'}
          >
            {isRevealed ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 text-slate-400" />}
          </button>
        </div>
      </td>
      <td className="py-2 px-3 text-right w-24">
        <button
          type="button"
          onClick={() => onCopy(item)}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
        >
          {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{isCopied ? 'Copied' : 'Copy'}</span>
        </button>
      </td>
    </tr>
  )
})
