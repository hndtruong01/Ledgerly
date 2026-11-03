// components/vault/wallet-detail-drawer.tsx — Slide-in detail drawer with full address, character breakdown, Quick Use → Vanity, and patterns
'use client'

import { useMemo, useState } from 'react'
import { BookmarkCheck, Check, Copy, Eye, EyeOff, ShieldAlert, Sparkles, X } from 'lucide-react'
import { Eip8117Address, Eip8117ToggleButton } from '@/components/ui/eip8117-address'
import { QuickUseVanityDialog } from '@/components/vault/quick-use-vanity-dialog'
import { type RowBalanceState, type UnifiedWalletRow } from '@/components/vault/wallet-balance-types'
import { WalletDetailCharCard } from '@/components/vault/wallet-detail-char-card'
import { WalletUniquenessLookup } from '@/components/vault/wallet-uniqueness-lookup'
import { calculateExposureLevel, getWalletExposure } from '@/lib/exposure-ledger'
import { analyzeWalletCohort, type WalletAddressProfile } from '@/lib/wallet-analytics'
import { useWalletStore } from '@/store/wallets'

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
  const revealSecret = useWalletStore((s) => s.revealSecret)
  const [copied, setCopied] = useState<boolean>(false)
  const [revealedText, setRevealedText] = useState<string | null>(null)
  const [quickUseOpen, setQuickUseOpen] = useState<boolean>(false)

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
    const id = row.walletId ?? row.trackedId ?? row.address
    return getWalletExposure(id)
  }, [row])

  if (!row || !profile) return null

  const exposureInfo = exposureRecord ? calculateExposureLevel(exposureRecord) : { level: 'Low' as const, reasons: [] }
  const primaryBal = balancesMap[row.rowKey] ?? balancesMap[`${row.chain}:${row.address.toLowerCase()}`]
  const persistedChains = row.persistedBalances ? Object.entries(row.persistedBalances) : []
  const cohortForLookup = scopedProfiles && scopedProfiles.length > 0 ? scopedProfiles : [profile]

  const handleCopy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(row.address); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { setCopied(false) }
  }

  const handleToggleReveal = (): void => {
    if (revealedText) { setRevealedText(null); return }
    if (!row.walletId || !row.hasSecret) return
    const p = revealSecret(row.walletId)
    setRevealedText(p?.seedPhrase ?? p?.privateKey ?? p?.wif ?? p?.secret ?? null)
  }

  return (
    <div
      role="dialog" aria-modal="true" aria-label={`Wallet details for ${row.label}`}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div className="w-full max-w-xl h-full overflow-y-auto border-l border-slate-800 bg-slate-950 p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-100">{row.label}</h3>
              <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded bg-slate-900 border border-slate-700 text-sky-300">
                {row.chain} ({row.chainFamily})
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">Batch: {row.batchTag}{row.runId ? ` · Run: ${row.runId}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer">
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
            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Address'}</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickUseOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Quick Use → Vanity</span>
            </button>
            {onToggleTrack && (
              <button
                type="button" onClick={() => onToggleTrack(row)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                  row.isTracked ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' : 'bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                <span>{row.isTracked ? 'Tracked in Watchlist' : 'Track in Watchlist'}</span>
              </button>
            )}
            {row.hasSecret && row.walletId && (
              <button type="button" onClick={handleToggleReveal} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 cursor-pointer">
                {revealedText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{revealedText ? 'Hide Secret' : 'Reveal Secret'}</span>
              </button>
            )}
          </div>
          {revealedText && <div className="p-2.5 rounded border border-amber-500/40 bg-amber-950/30 font-mono text-xs text-amber-200 break-all">{revealedText}</div>}
        </div>

        <WalletDetailCharCard profile={profile} onQuickUse={() => setQuickUseOpen(true)} />

        <WalletUniquenessLookup key={profile.id} profile={profile} scopedProfiles={cohortForLookup} onSelectWalletById={onSelectWalletById} compact />

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" /><span>Detected Patterns &amp; Specialness</span>
            </span>
            <span className="font-mono text-xs font-bold text-amber-300">Score: {profile.specialnessScore}/100</span>
          </div>
          <p className="text-xs text-slate-300 font-mono">{profile.traitProbabilityReadout}</p>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono text-slate-300 bg-slate-950 p-2 rounded border border-slate-800">
            <div>Entropy: <strong className="text-slate-100">{profile.shannonEntropy.toFixed(2)}b</strong></div>
            <div>Digits: <strong className="text-sky-300">{Math.round(profile.digitRatio * 100)}%</strong></div>
            <div>Lead 0s: <strong className="text-emerald-300">{profile.leadingZeroNibbles}</strong></div>
          </div>
          {profile.traits.length > 0 ? (
            <div className="space-y-1.5">
              {profile.traits.map((t) => (
                <div key={t.id} className="p-2 rounded bg-slate-950 border border-slate-800 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-sky-300">{t.label}</span>
                    <span className="text-[11px] text-amber-300">1 in {t.probabilityOneIn.toLocaleString()}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{t.description} · {t.probabilityReadout}</p>
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-slate-400">Standard random address distribution.</p>}
        </div>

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
            <div>Created: {new Date(row.createdAt).toLocaleString()}</div>
            <div>Derivation Path: {row.derivationPath || 'watch-only'}</div>
            {row.chainTypes?.[row.chain] && <div>Address Classification: {row.chainTypes[row.chain]}</div>}
          </div>
        </div>
      </div>

      {quickUseOpen && (
        <QuickUseVanityDialog
          address={row.address}
          label={row.label}
          isOpen={quickUseOpen}
          onClose={() => setQuickUseOpen(false)}
        />
      )}
    </div>
  )
}
