// components/vault/copy-address-backup-modal.tsx — Notice modal opened on Copy address ("Back up this secret before sending funds") with Export backup and Verified restore tick
'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Copy, Download, Info, QrCode, ShieldCheck, X } from 'lucide-react'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { QrCodeDialog } from '@/components/vault/qr-code-dialog'
import type { UnifiedWalletRow } from '@/components/vault/wallet-balance-types'

interface CopyAddressBackupModalProps {
  row: UnifiedWalletRow | null
  onClose: () => void
  onExportBackup: (batchId?: string) => void
  onToggleVerifiedRestore: (walletId: string, verified: boolean) => void
}

export const CopyAddressBackupModal = ({
  row,
  onClose,
  onExportBackup,
  onToggleVerifiedRestore,
}: CopyAddressBackupModalProps): React.ReactElement | null => {
  const [showQr, setShowQr] = useState<boolean>(false)
  if (!row) return null

  const isBackedUp = Boolean(row.exportedAt)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="copy-backup-notice-title"
    >
      {showQr && (
        <QrCodeDialog
          address={row.address}
          label={row.label}
          chain={row.chain}
          onClose={() => setShowQr(false)}
        />
      )}
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-amber-500/60 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 id="copy-backup-notice-title" className="text-sm font-semibold text-amber-300">
              Back up this secret before sending funds
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notice"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2 p-2.5 rounded border border-emerald-500/40 bg-emerald-950/25 text-emerald-300 font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <Copy className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">Address copied: {row.address}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowQr(true)}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer shrink-0 font-sans"
            >
              <QrCode className="w-3 h-3" />
              <span>QR</span>
            </button>
          </div>
          <LookalikeBadge address={row.address} />

          {row.chainFamily === 'evm' && (
            <div className="flex items-start gap-2 p-2.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200">
              <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">
                Same address works on all EVM chains; confirm the network before sending.
              </span>
            </div>
          )}

          <div className="p-3 rounded-md bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400">Wallet Label:</span>
              <span className="font-mono font-semibold text-slate-100 break-all">{row.label}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400">Secret Storage:</span>
              <span className="font-mono text-sky-300">Stored on this device only ({row.walletType.toUpperCase()})</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400">Backup Status:</span>
              {isBackedUp ? (
                <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Exported {new Date(row.exportedAt!).toLocaleString()}</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Not backed up
                </span>
              )}
            </div>
          </div>

          <p className="text-slate-300 leading-relaxed">
            Secrets live exclusively in this browser&apos;s encrypted storage and are never synced to MongoDB. Export a backup file and verify you can restore it before transferring funds to this address.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md bg-amber-950/25 border border-amber-500/40">
            <span className="font-medium text-amber-200">Download encrypted vault backup JSON</span>
            <button
              type="button"
              onClick={() => onExportBackup(row.batchId ?? row.batchTag)}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export backup</span>
            </button>
          </div>

          {row.walletId && (
            <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-0 p-3 rounded-md bg-slate-950 border border-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={row.verifiedRestore}
                onChange={(e) => onToggleVerifiedRestore(row.walletId!, e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-emerald-400 cursor-pointer"
              />
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Verified restore</span>
                </span>
                <span className="block text-[11px] text-slate-400">
                  Tick after testing a restore of your exported backup file.
                </span>
              </div>
            </label>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-0 px-4 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
