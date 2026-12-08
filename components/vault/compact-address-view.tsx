// components/vault/compact-address-view.tsx — Shortened address with pattern match highlighting, context-aware truncation, and copy tooltip
'use client'

import React, { useMemo } from 'react'
import { Check, Copy } from 'lucide-react'

export interface CompactAddressViewProps {
  address: string
  highlightRanges?: Array<[number, number]>
  copyable?: boolean
  className?: string
}

interface Segment {
  text: string
  highlighted: boolean
}

const clampAndSortRanges = (
  highlightRanges: Array<[number, number]> | undefined,
  maxLen: number
): Array<[number, number]> => {
  const clean: Array<[number, number]> = []
  for (const r of highlightRanges ?? []) {
    const start = Math.max(0, Math.min(maxLen, r[0]))
    const end = Math.max(0, Math.min(maxLen, r[1]))
    if (end > start) clean.push([start, end])
  }
  return clean.sort((a, b) => a[0] - b[0])
}

export const buildTruncatedSegments = (
  address: string,
  highlightRanges?: Array<[number, number]>
): { head: Segment[]; middle: Segment[] | null; tail: Segment[] } => {
  const isEvm = address.startsWith('0x') && address.length === 42
  const body = isEvm ? address.slice(2) : address
  const len = body.length
  const ranges = clampAndSortRanges(highlightRanges, len)

  if (ranges.length === 0) {
    if (!isEvm && len <= 16) {
      return { head: [{ text: body, highlighted: false }], middle: null, tail: [] }
    }
    return {
      head: [{ text: body.slice(0, 6), highlighted: false }],
      middle: null,
      tail: [{ text: body.slice(Math.max(0, len - 4), len), highlighted: false }],
    }
  }

  const minStart = ranges[0][0]
  const maxEnd = ranges[ranges.length - 1][1]

  const sliceSegments = (start: number, end: number): Segment[] => {
    const res: Segment[] = []
    let cur = start
    for (const [s, e] of ranges) {
      if (e <= start || s >= end) continue
      const overlapStart = Math.max(cur, s)
      const overlapEnd = Math.min(end, e)
      if (overlapStart > cur) res.push({ text: body.slice(cur, overlapStart), highlighted: false })
      if (overlapEnd > overlapStart) res.push({ text: body.slice(overlapStart, overlapEnd), highlighted: true })
      cur = Math.max(cur, overlapEnd)
    }
    if (cur < end) res.push({ text: body.slice(cur, end), highlighted: false })
    return res
  }

  if (len <= 16) return { head: sliceSegments(0, len), middle: null, tail: [] }

  if (minStart <= 6 || maxEnd >= len - 6) {
    const headEnd = Math.max(6, minStart <= 6 ? maxEnd : 6)
    const tailStart = Math.min(len - 6, maxEnd >= len - 6 ? minStart : len - 4)
    if (headEnd >= tailStart) {
      return { head: sliceSegments(0, len), middle: null, tail: [] }
    }
    return { head: sliceSegments(0, headEnd), middle: null, tail: sliceSegments(tailStart, len) }
  }

  const midStart = Math.max(4, minStart - 2)
  const midEnd = Math.min(len - 4, maxEnd + 2)
  return { head: sliceSegments(0, 4), middle: sliceSegments(midStart, midEnd), tail: sliceSegments(len - 4, len) }
}

export const CompactAddressView = ({
  address,
  highlightRanges,
  copyable = false,
  className = '',
}: CompactAddressViewProps): React.ReactElement => {
  const [copied, setCopied] = React.useState<boolean>(false)
  const segments = useMemo(() => buildTruncatedSegments(address, highlightRanges), [address, highlightRanges])
  const isEvm = address.startsWith('0x')

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <span className={`inline-flex items-center gap-1 font-mono text-xs text-slate-200 select-all ${className}`} title={address}>
      {isEvm && <span className="text-slate-500 shrink-0">0x</span>}
      <span className="inline-flex items-center">
        {segments.head.map((seg, idx) =>
          seg.highlighted ? (
            <mark key={`h-${idx}`} className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">
              {seg.text}
            </mark>
          ) : (
            <span key={`h-${idx}`}>{seg.text}</span>
          )
        )}
      </span>
      {segments.middle ? (
        <>
          <span className="text-slate-500 select-none">…</span>
          <span className="inline-flex items-center">
            {segments.middle.map((seg, idx) =>
              seg.highlighted ? (
                <mark key={`m-${idx}`} className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">
                  {seg.text}
                </mark>
              ) : (
                <span key={`m-${idx}`}>{seg.text}</span>
              )
            )}
          </span>
          <span className="text-slate-500 select-none">…</span>
        </>
      ) : segments.tail.length > 0 ? (
        <span className="text-slate-500 select-none">…</span>
      ) : null}
      {segments.tail.length > 0 && (
        <span className="inline-flex items-center">
          {segments.tail.map((seg, idx) =>
            seg.highlighted ? (
              <mark key={`t-${idx}`} className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">
                {seg.text}
              </mark>
            ) : (
              <span key={`t-${idx}`}>{seg.text}</span>
            )
          )}
        </span>
      )}
      {copyable && (
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`Copy address ${address}`}
          title="Copy address"
          className="p-0.5 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
        </button>
      )}
    </span>
  )
}
