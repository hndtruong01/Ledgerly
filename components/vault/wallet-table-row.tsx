// components/vault/wallet-table-row.tsx — Single row in the unified Wallets & Balances table with Funded & Stale badges and Track toggle
'use client'

import { useState } from 'react'
import { Bookmark, BookmarkCheck, Check, Copy, Edit3, RefreshCw, Trash2 } from 'lucide-react'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
import { hasPositiveBalance, type RowBalanceState, type ShortBalanceStatus, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'

interface WalletTableRowProps {
  row: UnifiedWalletRow
  balance?: RowBalanceState
  selected: boolean
  isWatchlistFull?: boolean
  onToggleSelect: (rowKey: string) => void
  onSaveLabel: (walletId: string, newLabel: string) => Promise<void>
  onResolveSecret: (walletId: string) => string | null
  onToggleTrack: (row: UnifiedWalletRow) => void
  onRefreshRow: (row: UnifiedWalletRow) => void
  onDeleteRow: (row: UnifiedWalletRow) => void
}

const getStatusBadgeClasses = (status: ShortBalanceStatus): string => {
  if (status === 'OK') return 'text-emerald-400 bg-emerald-950/40 border-emerald-800/60'
  if (status === 'Rate limited') return 'text-amber-400 bg-amber-950/40 border-amber-800/60'
  if (status === 'Offline') return 'text-rose-400 bg-rose-950/40 border-rose-800/60'
  return 'text-slate-400 bg-slate-900 border-slate-800'
}

const formatCheckedTime = (iso: string | null | undefined): string => {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return '—'
  }
}

export const WalletTableRow = ({
  row,
  balance,
  selected,
  isWatchlistFull = false,
  onToggleSelect,
  onSaveLabel,
  onResolveSecret,
  onToggleTrack,
  onRefreshRow,
  onDeleteRow,
}: WalletTableRowProps): React.ReactElement => {
  const [copied, setCopied] = useState<boolean>(false)
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [labelDraft, setLabelDraft] = useState<string>(row.label)

  const status: ShortBalanceStatus = balance?.status ?? 'Not checked'
  const isChecking = Boolean(balance?.isRefreshing)
  const isStale = Boolean(balance?.isStale)
  const isFunded = hasPositiveBalance(balance)

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(row.address)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const handleCommitLabel = async (): Promise<void> => {
    if (row.walletId && labelDraft.trim()) await onSaveLabel(row.walletId, labelDraft.trim())
    setIsEditing(false)
  }

  return (
    <tr
      className={`transition-colors ${
        isFunded
          ? 'bg-emerald-950/25 hover:bg-emerald-950/35'
          : selected
            ? 'bg-sky-950/15 hover:bg-slate-900/70'
            : 'hover:bg-slate-900/70'
      }`}
    >
      <td className="py-2.5 px-3 w-9">
        <input type="checkbox" checked={selected} onChange={() => onToggleSelect(row.rowKey)} className="rounded border-slate-700 bg-slate-950 text-sky-400 focus:ring-0 cursor-pointer" />
      </td>

      <td className="py-2.5 px-3 whitespace-nowrap">
        {isEditing && row.walletId ? (
          <div className="flex items-center gap-1">
            <input type="text" value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)} className="w-28 px-2 py-0.5 text-xs bg-slate-950 border border-sky-500 rounded text-slate-100" />
            <button type="button" onClick={() => void handleCommitLabel()} className="px-2 py-0.5 text-[11px] bg-sky-400 text-slate-950 font-semibold rounded cursor-pointer">Save</button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-100">{row.label}</span>
            {isFunded && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                Funded
              </span>
            )}
            {row.walletId && (
              <button type="button" onClick={() => { setLabelDraft(row.label); setIsEditing(true) }} className="text-slate-500 hover:text-slate-300 cursor-pointer" title="Edit label">
                <Edit3 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </td>

      <td className="py-2.5 px-3 whitespace-nowrap text-xs text-slate-400 font-mono">{row.batchTag}</td>
      <td className="py-2.5 px-3 font-mono text-xs text-sky-400 tabular-nums whitespace-nowrap">{row.address}</td>
      <td className={`py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${isFunded ? 'text-emerald-300 font-semibold' : isStale ? 'text-slate-400' : 'text-slate-100'}`}>{balance?.eth ?? '—'}</td>
      <td className={`py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${isFunded ? 'text-emerald-300 font-semibold' : isStale ? 'text-slate-400' : 'text-slate-200'}`}>{balance?.usdt ?? '—'}</td>
      <td className={`py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${isFunded ? 'text-emerald-300 font-semibold' : isStale ? 'text-slate-400' : 'text-slate-200'}`}>{balance?.usdc ?? '—'}</td>

      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <span
            title={balance?.errorTooltip ?? status}
            className={`inline-block px-2 py-0.5 text-[11px] font-mono border rounded cursor-help ${getStatusBadgeClasses(status)}`}
          >
            {status}
          </span>
          {isStale && (
            <span
              title={balance?.errorTooltip ? `Stale cached value · ${balance.errorTooltip}` : 'Stale cached value (>60s old)'}
              className="inline-block px-1.5 py-0.5 text-[10px] font-mono rounded border border-amber-800/60 bg-amber-950/30 text-amber-300 cursor-help"
            >
              Stale
            </span>
          )}
        </div>
      </td>

      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
        {formatCheckedTime(balance?.updatedAt)}
      </td>

      <td className="py-2.5 px-3 text-right whitespace-nowrap">
        <div className="inline-flex items-center justify-end gap-1.5">
          <button type="button" onClick={() => void handleCopy()} title="Copy address" className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {row.walletId && row.hasSecret ? (
            <EphemeralSecretReveal onResolveSecret={() => onResolveSecret(row.walletId!)} buttonLabel="Reveal" />
          ) : (
            <span className="px-2 py-1 text-[11px] text-slate-600 font-mono select-none" title="Tracked public address">—</span>
          )}

          <button
            type="button"
            disabled={!row.isTracked && isWatchlistFull}
            onClick={() => onToggleTrack(row)}
            title={!row.isTracked && isWatchlistFull ? 'Watchlist limit reached (max 50 tracked wallets)' : row.isTracked ? 'Untrack wallet from Watchlist' : 'Track wallet in Watchlist'}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border cursor-pointer disabled:opacity-40 ${
              row.isTracked ? 'bg-emerald-950/50 border-emerald-800/70 text-emerald-300' : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {row.isTracked ? <BookmarkCheck className="w-3 h-3 text-emerald-400" /> : <Bookmark className="w-3 h-3" />}
            <span>{row.isTracked ? 'Tracked' : 'Track'}</span>
          </button>

          <button
            type="button" disabled={isChecking} onClick={() => onRefreshRow(row)}
            title="Refresh row balances"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button" onClick={() => onDeleteRow(row)} title="Delete row"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-300 bg-slate-950 border border-slate-800 rounded hover:bg-rose-950/50 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete</span>
          </button>
        </div>
      </td>
    </tr>
  )
}
