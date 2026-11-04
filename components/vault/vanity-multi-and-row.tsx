// components/vault/vanity-multi-and-row.tsx — Substring chips, immediate hex validation, 2^160 space count & odds for multi-substring AND mode
'use client'

import { useMemo, useState } from 'react'
import { Ban, Plus, X } from 'lucide-react'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import { validateStrictHexInput } from '@/lib/vanity-hex-words'
import {
  parseMultiSubstrings,
  serializeMultiSubstrings,
  validateMultiSubstrings,
} from '@/lib/vanity-multi-and'
import { formatDurationEta, type VanityPatternInput } from '@/lib/vanity-rules'

interface VanityMultiAndRowProps {
  pattern: VanityPatternInput
  effectiveSpeed: number
  disabled?: boolean
  onChange: (next: VanityPatternInput) => void
}

export const VanityMultiAndRow = ({
  pattern,
  effectiveSpeed,
  disabled = false,
  onChange,
}: VanityMultiAndRowProps): React.ReactElement => {
  const [newSub, setNewSub] = useState<string>('')
  const currentSubs = useMemo(() => pattern.substrings ?? parseMultiSubstrings(pattern.prefix), [pattern.substrings, pattern.prefix])

  const newSubCheck = useMemo(
    () => validateStrictHexInput(newSub, { maxLength: 8, fieldName: 'New AND substring' }),
    [newSub]
  )

  const validation = useMemo(
    () => validateMultiSubstrings(currentSubs, Boolean(pattern.caseSensitive)),
    [currentSubs, pattern.caseSensitive]
  )

  const handleAddSub = (): void => {
    const clean = newSub.trim().replace(/^0x/i, '').toLowerCase()
    if (!clean || !newSubCheck.valid) return
    const nextList = [...currentSubs, clean]
    onChange({
      ...pattern,
      prefix: serializeMultiSubstrings(nextList),
      substrings: nextList,
    })
    setNewSub('')
  }

  const handleRemoveSub = (idx: number): void => {
    const nextList = currentSubs.filter((_, i) => i !== idx)
    onChange({
      ...pattern,
      prefix: serializeMultiSubstrings(nextList),
      substrings: nextList,
    })
  }

  const meanSeconds = validation.valid ? validation.oddsOneIn / Math.max(1, effectiveSpeed) : 0

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex flex-wrap items-center gap-1.5">
        {currentSubs.map((sub, idx) => (
          <span
            key={`${sub}-${idx}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-950/80 border border-sky-600/50 text-xs font-mono text-sky-200"
          >
            <span>&quot;{sub}&quot;</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleRemoveSub(idx)}
              className="text-slate-400 hover:text-rose-400 cursor-pointer"
              aria-label={`Remove substring ${sub}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}

        <div className="inline-flex items-center gap-1">
          <input
            type="text"
            disabled={disabled}
            value={newSub}
            onChange={(e) => setNewSub(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAddSub()
              }
            }}
            placeholder="Add substring (0-9, a-f)"
            className={`w-36 px-2 py-1 text-xs font-mono bg-slate-900 border rounded text-slate-100 ${
              !newSubCheck.valid ? 'border-rose-500' : 'border-slate-800'
            }`}
          />
          <button
            type="button"
            disabled={disabled || !newSub.trim() || !newSubCheck.valid}
            onClick={handleAddSub}
            className="p-1 rounded bg-sky-600 hover:bg-sky-500 text-slate-950 disabled:opacity-40 cursor-pointer"
            aria-label="Add substring"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <div>
          {validation.valid ? (
            <VanityOddsReadout oddsOneIn={validation.oddsOneIn} probability={validation.probability} oddsPrefixLabel="All required simultaneously:" />
          ) : (
            <span className="text-amber-400">{validation.error ?? 'Add at least 2 substrings'}</span>
          )}
        </div>
        {validation.valid && (
          <div>
            Est. Time: <strong className="text-sky-300">{formatDurationEta(meanSeconds)}</strong>
          </div>
        )}
      </div>

      {newSubCheck.error && (
        <p role="alert" className="flex items-center gap-1 text-[11px] font-mono text-rose-400">
          <Ban className="w-3 h-3 shrink-0" />
          <span>{newSubCheck.error}</span>
        </p>
      )}
    </div>
  )
}
