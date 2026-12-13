// components/vault/vanity-multi-and-row.tsx — Optional prefix, suffix, and AND substring chips with EVM/Base58 validation and odds
'use client'

import { useMemo, useState } from 'react'
import { Ban, Plus, X } from 'lucide-react'
import { VanityOddsReadout } from '@/components/vault/vanity-odds-display'
import { findInvalidBase58Chars } from '@/lib/vanity-base58'
import { resolveMultiAndParts, validateMultiSubstrings } from '@/lib/vanity-multi-and'
import { formatDurationEta, type VanityMultiAndEncoding, type VanityPatternInput } from '@/lib/vanity-rules'

interface VanityMultiAndRowProps {
  pattern: VanityPatternInput
  effectiveSpeed: number
  disabled?: boolean
  onChange: (next: VanityPatternInput) => void
}

const validateToken = (val: string, encoding: VanityMultiAndEncoding, label: string): string | null => {
  const clean = encoding === 'base58' ? val.trim() : val.trim().replace(/^0x/i, '')
  if (!clean) return null
  if (encoding === 'base58') {
    const bad = findInvalidBase58Chars(clean)
    return bad.length > 0 ? `${label} has invalid Base58 char(s): ${bad.join(', ')} (excludes 0, O, I, l).` : null
  }
  return /^[0-9a-fA-F]{1,12}$/.test(clean) ? null : `${label} must be 1–12 hex characters (0-9, a-f).`
}

export const VanityMultiAndRow = ({
  pattern, effectiveSpeed, disabled = false, onChange,
}: VanityMultiAndRowProps): React.ReactElement => {
  const [newSub, setNewSub] = useState<string>('')
  const parts = useMemo(() => resolveMultiAndParts(pattern), [pattern])
  const encoding = parts.encoding
  const preserveCase = encoding === 'base58' ? pattern.caseSensitive !== false : Boolean(pattern.caseSensitive)

  const newSubError = useMemo(() => validateToken(newSub, encoding, 'New AND substring'), [newSub, encoding])
  const validation = useMemo(
    () => validateMultiSubstrings(parts.substrings, preserveCase, { prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, encoding }),
    [parts, preserveCase, encoding]
  )

  const handleToggleEncoding = (nextEnc: VanityMultiAndEncoding): void => {
    if (nextEnc === encoding) return
    onChange({
      ...pattern,
      encoding: nextEnc,
      prefix: parts.cleanPrefix,
      suffix: parts.cleanSuffix,
      substrings: parts.substrings,
      caseSensitive: nextEnc === 'base58' ? true : pattern.caseSensitive,
    })
  }

  const handleAddSub = (): void => {
    const clean = encoding === 'base58' ? newSub.trim() : newSub.trim().replace(/^0x/i, '')
    if (!clean || newSubError) return
    const nextTok = preserveCase ? clean : clean.toLowerCase()
    const nextList = [...parts.substrings, nextTok]
    onChange({ ...pattern, encoding, prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, substrings: nextList })
    setNewSub('')
  }

  const handleRemoveSub = (idx: number): void => {
    const nextList = parts.substrings.filter((_, i) => i !== idx)
    onChange({ ...pattern, encoding, prefix: parts.cleanPrefix, suffix: parts.cleanSuffix, substrings: nextList })
  }

  const meanSeconds = validation.valid ? validation.oddsOneIn / Math.max(1, effectiveSpeed) : 0

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="Multi-AND encoding" className="inline-flex flex-wrap max-w-full rounded border border-slate-800 bg-slate-900 p-0.5 gap-0.5">
          {(['evm', 'base58'] as const).map((encOpt) => (
            <button
              key={encOpt} type="button" disabled={disabled} aria-pressed={encoding === encOpt}
              onClick={() => handleToggleEncoding(encOpt)}
              className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer disabled:opacity-40 ${encoding === encOpt ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
            >
              {encOpt === 'evm' ? 'EVM Hex' : 'Base58'}
            </button>
          ))}
        </div>
        <input
          type="text" disabled={disabled} value={parts.cleanPrefix} aria-label="Optional Multi-AND prefix"
          onChange={(e) => { const v = encoding === 'base58' ? e.target.value.trim() : e.target.value.trim().replace(/^0x/i, ''); onChange({ ...pattern, encoding, prefix: preserveCase ? v : v.toLowerCase(), suffix: parts.cleanSuffix, substrings: parts.substrings }) }}
          placeholder="Prefix (opt)"
          className="w-full sm:w-28 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
        />
        <input
          type="text" disabled={disabled} value={parts.cleanSuffix} aria-label="Optional Multi-AND suffix"
          onChange={(e) => { const v = encoding === 'base58' ? e.target.value.trim() : e.target.value.trim().replace(/^0x/i, ''); onChange({ ...pattern, encoding, prefix: parts.cleanPrefix, suffix: preserveCase ? v : v.toLowerCase(), substrings: parts.substrings }) }}
          placeholder="Suffix (opt)"
          className="w-full sm:w-28 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded text-slate-100"
        />
        {parts.substrings.map((sub, idx) => (
          <span key={`${sub}-${idx}`} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-950/80 border border-sky-600/50 text-xs font-mono text-sky-200 max-w-full">
            <span className="truncate">&quot;{sub}&quot;</span>
            <button type="button" disabled={disabled} onClick={() => handleRemoveSub(idx)} className="min-w-[28px] min-h-[28px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-rose-400 cursor-pointer" aria-label={`Remove substring ${sub}`}>
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <div className="inline-flex items-center gap-1 w-full sm:w-auto min-w-0">
          <input
            type="text" disabled={disabled} value={newSub} onChange={(e) => setNewSub(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddSub() } }}
            placeholder={encoding === 'base58' ? 'Add AND (Base58)' : 'Add AND (0-9, a-f)'}
            className={`flex-1 sm:flex-none w-full sm:w-36 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-1 text-base sm:text-xs font-mono bg-slate-900 border rounded text-slate-100 ${newSubError ? 'border-rose-500' : 'border-slate-800'}`}
          />
          <button type="button" disabled={disabled || !newSub.trim() || Boolean(newSubError)} onClick={handleAddSub} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 rounded bg-sky-600 hover:bg-sky-500 text-slate-950 disabled:opacity-40 cursor-pointer shrink-0" aria-label="Add substring">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <div>
          {validation.valid ? (
            <VanityOddsReadout oddsOneIn={validation.oddsOneIn} probability={validation.probability} oddsPrefixLabel="All required simultaneously:" />
          ) : (
            <span className="text-amber-400">{validation.error ?? 'Add prefix/suffix/substrings'}</span>
          )}
        </div>
        {validation.valid && <div>Est. Time: <strong className="text-sky-300">{formatDurationEta(meanSeconds)}</strong></div>}
      </div>

      {newSubError && (
        <p role="alert" className="flex items-center gap-1 text-[11px] font-mono text-rose-400">
          <Ban className="w-3 h-3 shrink-0" />
          <span>{newSubError}</span>
        </p>
      )}
    </div>
  )
}
