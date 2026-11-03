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

export const buildTruncatedSegments = (
  address: string,
  highlightRanges?: Array<[number, number]>
): { head: Segment[]; middle: Segment[] | null; tail: Segment[] } => {
  const isEvm = address.startsWith('0x') && address.length === 42
  if (!isEvm) {
    if (address.length <= 16) {
      return { head: [{ text: address, highlighted: false }], middle: null, tail: [] }
    }
    return {
      head: [{ text: address.slice(0, 6), highlighted: false }],
      middle: null,
      tail: [{ text: address.slice(-4), highlighted: false }],
    }
  }

  const body = address.slice(2)
  const ranges = [...(highlightRanges || [])]
    .map(([s, e]) => [Math.max(0, Math.min(40, s)), Math.max(0, Math.min(40, e))] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0])

  if (ranges.length === 0) {
    return {
      head: [{ text: body.slice(0, 6), highlighted: false }],
      middle: null,
      tail: [{ text: body.slice(36, 40), highlighted: false }],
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
      if (overlapStart > cur) {
        res.push({ text: body.slice(cur, overlapStart), highlighted: false })
      }
      if (overlapEnd > overlapStart) {
        res.push({ text: body.slice(overlapStart, overlapEnd), highlighted: true })
      }
      cur = Math.max(cur, overlapEnd)
    }
    if (cur < end) {
      res.push({ text: body.slice(cur, end), highlighted: false })
    }
    return res
  }

  // Case 1: Match is at head or tail (or near them)
  if (minStart <= 6 || maxEnd >= 34) {
    const headEnd = Math.max(6, minStart <= 6 ? maxEnd : 6)
    const tailStart = Math.min(34, maxEnd >= 34 ? minStart : 36)
    if (headEnd >= tailStart) {
      return { head: sliceSegments(0, 40), middle: null, tail: [] }
    }
    return {
      head: sliceSegments(0, headEnd),
      middle: null,
      tail: sliceSegments(tailStart, 40),
    }
  }

  // Case 2: Match is in middle -> asymmetric truncation showing head, match with 2-char context, and tail
  const midStart = Math.max(4, minStart - 2)
  const midEnd = Math.min(36, maxEnd + 2)
  return {
    head: sliceSegments(0, 4),
    middle: sliceSegments(midStart, midEnd),
    tail: sliceSegments(36, 40),
  }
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
