// components/vault/exposure-ledger-modal.tsx — Wallet secret exposure ledger modal with disclosure history and hardware migration action
'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, History, Shield, Trash2, X } from 'lucide-react'
import {
  calculateExposureLevel,
  getWalletExposure,
  recordExposureEvent,
  type WalletExposureRecord,
} from '@/lib/exposure-ledger'

interface ExposureLedgerModalProps {
  isOpen: boolean
  onClose: () => void
  walletId: string
  label: string
  address: string
  onClearSecretAfterMigration?: (walletId: string) => void
}

export const ExposureLedgerModal = ({
  isOpen,
  onClose,
  walletId,
  label,
  address,
  onClearSecretAfterMigration,
}: ExposureLedgerModalProps): React.ReactElement | null => {
  const [record, setRecord] = useState<WalletExposureRecord>(() => getWalletExposure(walletId))
  const [confirmInput, setConfirmInput] = useState<string>('')
  const [migrationDone, setMigrationDone] = useState<boolean>(false)

  if (!isOpen) return null

  const { level, reasons } = calculateExposureLevel(record)

  const handleMigrate = (): void => {
    if (confirmInput.trim().toUpperCase() !== 'CONFIRM') return
    const updated = recordExposureEvent(walletId, 'moved_to_hardware', 'Secret cleared from browser memory; marked as moved to paper/hardware')
    setRecord(updated)
    setMigrationDone(true)
    onClearSecretAfterMigration?.(walletId)
  }

  const levelColor =
    level === 'High'
      ? 'text-rose-400 bg-rose-500/15 border-rose-500/30'
      : level === 'Medium'
      ? 'text-amber-400 bg-amber-500/15 border-amber-500/30'
      : 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close ledger modal"
          className="absolute top-3 right-3 sm:top-4 sm:right-4 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-100 p-1 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 pr-10">
          <History className="w-5 h-5 text-sky-400 shrink-0" />
          <h3 className="text-base font-bold text-slate-100">
            Secret Exposure Audit Ledger
          </h3>
        </div>

        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1 font-mono text-xs">
          <div className="text-slate-400">Wallet: <span className="text-slate-200 font-semibold break-words">{label}</span></div>
          <div className="text-slate-400 truncate">Address: <span className="text-sky-300">{address}</span></div>
        </div>

        <div className={`p-3.5 rounded-xl border flex items-center justify-between ${levelColor}`}>
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider block opacity-80">Exposure Risk Tier</span>
            <span className="text-base font-black">{level} Exposure</span>
          </div>
          <Shield className="w-6 h-6" />
        </div>

        {/* Contributing reasons */}
        <div className="space-y-1.5 text-xs">
          <span className="text-slate-400 font-medium">Recorded Disclosures:</span>
          <ul className="list-disc list-inside space-y-1 text-slate-300 bg-slate-950/40 p-2.5 rounded-lg border border-slate-800/80">
            {reasons.map((r, idx) => (
              <li key={idx}>{r}</li>
            ))}
          </ul>
        </div>

        {/* Mark as moved to hardware action */}
        <div className="bg-slate-950/60 border border-slate-800/80 p-3.5 rounded-xl space-y-2.5">
          <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>Mark as Moved to Hardware / Paper Vault</span>
          </h4>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Permanently clear the volatile and encrypted private key/seed from this browser application after backing it up on a physical card or hardware signer.
          </p>

          {migrationDone || record.movedToHardwareAt ? (
            <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 p-2.5 rounded-lg flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Secret cleared and successfully recorded as migrated to hardware/paper.</span>
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              <input
                type="text"
                placeholder='Type "CONFIRM" to wipe stored secret'
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-lg px-3 py-2 font-mono uppercase focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={handleMigrate}
                disabled={confirmInput.trim().toUpperCase() !== 'CONFIRM'}
                className="w-full min-h-[44px] sm:min-h-0 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
              >
                Clear Secret from Browser &amp; Record Migration
              </button>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
