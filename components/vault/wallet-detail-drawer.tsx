// components/vault/wallet-detail-drawer.tsx — Slide-in detail drawer with full address, character breakdown, distinctive traits, categories audit, and Quick Use
'use client'
import { useMemo, useRef, useState } from 'react'
import { BookmarkCheck, Check, Copy, ShieldAlert, Sparkles, X } from 'lucide-react'
import { Eip8117Address, Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { DbSecretRevealBox } from '@/components/vault/db-secret-reveal-box'
import { QuickUseVanityDialog } from '@/components/vault/quick-use-vanity-dialog'
import { type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { WalletDetailCategoriesCard } from '@/components/vault/wallet-detail-categories-card'
import { WalletDetailCharCard } from '@/components/vault/wallet-detail-char-card'
import { WalletDetailDistinctiveCard } from '@/components/vault/wallet-detail-distinctive-card'
import { WalletUniquenessLookup } from '@/components/vault/wallet-uniqueness-lookup'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { calculateExposureLevel, getWalletExposure } from '@/lib/exposure-ledger'
import { formatVietnamDisplayDateTime } from '@/lib/vietnam-time'
import { analyzeWalletCohort, type WalletAddressProfile } from '@/lib/wallet-analytics'

export interface WalletDetailDrawerProps {
  row: UnifiedWalletRow | null
  balancesMap?: Record<string, RowBalanceState>
  scopedProfiles?: WalletAddressProfile[]
  onSelectWalletById?: (walletId: string) => void
  onClose: () => void
  onToggleTrack?: (row: UnifiedWalletRow) => void
}

export const WalletDetailDrawer = ({
  row,
  balancesMap = {},
  scopedProfiles,
  onSelectWalletById,
  onClose,
  onToggleTrack,
}: WalletDetailDrawerProps): React.ReactElement | null => {
  const [copied, setCopied] = useState<boolean>(false)
  const [quickUseOpen, setQuickUseOpen] = useState<boolean>(false)
  const drawerPanelRef = useRef<HTMLDivElement | null>(null)

  const profile = useMemo(() => {
    if (!row) return null
    const id = row.walletId ?? row.trackedId ?? row.rowKey
    const existing = scopedProfiles?.find((p) => p.id === id)
    if (existing) return existing
    const report = analyzeWalletCohort([{
      id, label: row.label, address: row.address, chain: row.chain,
      chainFamily: row.chainFamily, source: row.walletId ? 'vault' : 'watchlist',
      ...(row.batchId ? { batchId: row.batchId } : {}), batchTag: row.batchTag, tags: row.tags,
    }])
    return report.profiles[0] ?? null
  }, [row, scopedProfiles])

  const exposureRecord = useMemo(() => {
    if (!row) return null
    return getWalletExposure(row.walletId ?? row.trackedId ?? row.address)
  }, [row])

  useMobileLayer({
    open: Boolean(row && profile) && !quickUseOpen,
    onClose,
    layerRefs: [drawerPanelRef],
    closeOnEscape: true,
  })

  if (!row || !profile) return null

  const fallbackExposure: ReturnType<typeof calculateExposureLevel> = { level: 'Low', reasons: [] }
  const exposureInfo = exposureRecord ? calculateExposureLevel(exposureRecord) : fallbackExposure
  const primaryBal = balancesMap[row.rowKey] ?? balancesMap[`${row.chain}:${row.address.toLowerCase()}`]
  const persistedChains = row.persistedBalances ? Object.entries(row.persistedBalances) : []
  const cohortForLookup = scopedProfiles && scopedProfiles.length > 0 ? scopedProfiles : [profile]
  const lookupWalletId = row.walletId ?? row.address

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(row.address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div
      role="dialog" aria-modal="true" aria-label={`Wallet details for ${row.label}`}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-xs"
    >
      <div ref={drawerPanelRef} className="w-full max-w-xl h-full overflow-y-auto border-l border-slate-800 bg-slate-950 p-3.5 sm:p-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h3 className="text-sm font-semibold text-slate-100 break-words">{row.label}</h3>
              <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-slate-900 border border-slate-700 text-sky-300 shrink-0">
                {row.chain} ({row.chainFamily})
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5 break-all">Batch: {row.batchTag}{row.runId ? ` · Run: ${row.runId}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Full Address</span>
            <Eip8117ToggleButton compact />
          </div>
          <div className="font-mono text-xs text-sky-300 break-all bg-slate-950 p-2.5 rounded border border-slate-800">
            <Eip8117Address address={row.address} />
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" onClick={() => void handleCopy()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Address'}</span>
            </button>
            <button type="button" onClick={() => setQuickUseOpen(true)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer">
              <Sparkles className="w-3.5 h-3.5" /><span>Quick Use → Vanity</span>
            </button>
            {onToggleTrack && (
              <button type="button" onClick={() => onToggleTrack(row)} className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${row.isTracked ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
                <BookmarkCheck className="w-3.5 h-3.5" /><span>{row.isTracked ? 'Tracked in Watchlist' : 'Track in Watchlist'}</span>
              </button>
            )}
          </div>
          {row.walletType !== 'watch' && (
            <DbSecretRevealBox
              walletId={lookupWalletId}
              address={row.address}
              storageOrigin={row.storageOrigin}
              label={`Secret · ${row.label}`}
            />
          )}
        </div>

        <WalletDetailDistinctiveCard profile={profile} scopedProfiles={cohortForLookup} />
        <WalletDetailCategoriesCard profile={profile} />
        <WalletDetailCharCard profile={profile} onQuickUse={() => setQuickUseOpen(true)} />
        <WalletUniquenessLookup key={profile.id} profile={profile} scopedProfiles={cohortForLookup} onSelectWalletById={onSelectWalletById} compact />

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-2">
          <div className="text-xs font-semibold text-slate-200">Chain Balances</div>
          {primaryBal && (
            <div className="flex items-center justify-between text-xs font-mono bg-slate-950 p-2 rounded border border-slate-800">
              <span className="text-slate-300 uppercase">{row.chain}</span>
              <span className="text-emerald-300 font-semibold">{primaryBal.eth ?? primaryBal.status}</span>
            </div>
          )}
          {persistedChains.length > 0 ? (
            <div className="space-y-1">
              {persistedChains.map(([cSlug, snap]) => (
                <div key={cSlug} className="flex items-center justify-between text-xs font-mono bg-slate-950 px-2.5 py-1.5 rounded border border-slate-800">
                  <span className="text-slate-300 uppercase">{cSlug}</span>
                  <span className="text-slate-200">{snap.eth.formatted} {snap.symbol ?? ''}</span>
                </div>
              ))}
            </div>
          ) : !primaryBal ? <p className="text-xs text-slate-400">Not checked yet.</p> : null}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-sky-400" /><span>Exposure Ledger &amp; Metadata</span>
            </span>
            <span className="text-[11px] font-mono text-slate-300">Exposure: {exposureInfo.level} ({exposureRecord?.events.length ?? 0})</span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 space-y-1">
            <div title={row.createdAt}>Created: {formatVietnamDisplayDateTime(row.createdAt)} (VN)</div>
            <div>Derivation Path: {row.derivationPath || 'watch-only'}</div>
            {row.chainTypes?.[row.chain] && <div>Address Classification: {row.chainTypes[row.chain]}</div>}
          </div>
        </div>
      </div>

      {quickUseOpen && (
        <QuickUseVanityDialog
          address={row.address}
          chain={row.chain}
          label={row.label}
          isOpen={quickUseOpen}
          onClose={() => setQuickUseOpen(false)}
        />
      )}
    </div>
  )
}
