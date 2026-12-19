// components/vault/dlp-secp256k1-matrix.tsx — Interactive secp256k1 bit-width complexity calculator comparing all 5 DLP algorithms
'use client'

import React, { useMemo, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { computeSecp256k1Complexity } from '@/lib/dlp-lab/algorithms'

export const DlpSecp256k1Matrix = (): React.ReactElement => {
  const [bits, setBits] = useState<number>(32)
  const rows = useMemo(() => computeSecp256k1Complexity(bits), [bits])
  const hexBlanks = Math.max(2, Math.round(bits / 4))

  return (
    <section
      aria-label="secp256k1 complexity calculator"
      className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <h4 className="text-xs font-semibold text-slate-100">secp256k1 Security Reality &amp; Range Calculator</h4>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          Prime order n ≈ 2²⁵⁶ · cofactor h = 1
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
          <label htmlFor="dlp-secp-bits" className="text-slate-300 font-sans">
            Missing Contiguous Range Width
          </label>
          <span className="text-sky-300 font-semibold">
            {bits} bits ({hexBlanks} hex chars)
          </span>
        </div>
        <input
          id="dlp-secp-bits"
          type="range"
          min={8}
          max={256}
          step={4}
          value={bits}
          onChange={(e) => setBits(Number(e.target.value))}
          className="w-full accent-sky-400 cursor-pointer min-h-[32px]"
        />
        <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-500">
          <span>8b</span>
          <span>32b (BSGS cap)</span>
          <span>64b</span>
          <span>128b</span>
          <span>256b (Full key)</span>
        </div>
      </div>

      <div className="overflow-x-auto border-t border-slate-800/80">
        <table className="w-full text-left text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-slate-800/80 text-[11px] font-sans text-slate-400">
              <th className="py-2 pr-3 font-medium">Algorithm</th>
              <th className="py-2 pr-3 font-medium text-right">Work</th>
              <th className="py-2 pr-3 font-medium text-right">Memory</th>
              <th className="py-2 font-medium">secp256k1 Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {rows.map((row) => (
              <tr key={row.algorithm} className="hover:bg-slate-950/40">
                <td className="py-2 pr-3 font-sans font-medium text-slate-200 whitespace-nowrap">{row.algorithm}</td>
                <td className="py-2 pr-3 text-right text-slate-100 whitespace-nowrap">{row.opsLabel}</td>
                <td className="py-2 pr-3 text-right text-slate-400 whitespace-nowrap">{row.memoryLabel}</td>
                <td className={`py-2 font-sans text-[11px] ${
                  row.statusLabel.startsWith('Auto-selected')
                    ? 'text-emerald-300'
                    : row.statusLabel.startsWith('Blocked') || row.statusLabel.startsWith('No range')
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }`}>
                  {row.statusLabel}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
