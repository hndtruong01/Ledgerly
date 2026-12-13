// components/vault/upload-secrets-dialog.tsx — One-time upload of local secrets to MongoDB with address verification and optional local copy cleanup
'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, CloudUpload, Info, Loader2, X } from 'lucide-react'
import { fetchRemoteSecret, postRemoteSecret } from '@/lib/secret-client'
import { isValidWif } from '@/lib/btc'
import { getLocalSecretForWallet, selectWallets, useWalletStore } from '@/store/wallets'

interface UploadSecretsDialogProps {
  open: boolean
  onClose: () => void
}

interface MismatchEntry {
  walletId: string
  label: string
  address: string
  error: string
}

export const UploadSecretsDialog = ({ open, onClose }: UploadSecretsDialogProps): React.ReactElement | null => {
  const wallets = useWalletStore(selectWallets)
  const encryptedSecrets = useWalletStore((s) => s.encryptedSecrets)
  const removeLocalSecrets = useWalletStore((s) => s.removeLocalSecrets)

  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [removeLocalAfterVerified, setRemoveLocalAfterVerified] = useState<boolean>(false)
  const [progress, setProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 })
  const [counts, setCounts] = useState<{ uploaded: number; skipped: number; failed: number } | null>(null)
  const [mismatches, setMismatches] = useState<MismatchEntry[]>([])

  if (!open) return null

  const eligibleWallets = wallets.filter((w) => Boolean(encryptedSecrets[w.id]))

  const handleStartUpload = async (): Promise<void> => {
    setIsProcessing(true)
    setCounts(null)
    setMismatches([])
    setProgress({ current: 0, total: eligibleWallets.length })

    let uploaded = 0, skipped = 0, failed = 0
    const verifiedIds: string[] = []
    const failedList: MismatchEntry[] = []

    for (let i = 0; i < eligibleWallets.length; i += 1) {
      const w = eligibleWallets[i]
      setProgress({ current: i + 1, total: eligibleWallets.length })

      const existingRemote = await fetchRemoteSecret(w.id)
      if (existingRemote) {
        skipped += 1
        continue
      }

      const plainSecret = await getLocalSecretForWallet(w.id)
      if (!plainSecret) {
        failed += 1
        failedList.push({ walletId: w.id, label: w.label, address: w.address, error: 'Could not decrypt local secret' })
        continue
      }

      const isWif = w.chainFamily === 'bitcoin' && isValidWif(plainSecret)
      const res = await postRemoteSecret({
        walletId: w.id,
        type: w.type === 'key' ? (isWif ? 'wif' : 'key') : 'seed',
        secret: plainSecret,
        expectedAddress: w.address,
        chainFamily: w.chainFamily,
        addressType: w.addressType,
        derivationPath: w.derivationPath,
      })

      if (res.verified) {
        uploaded += 1
        verifiedIds.push(w.id)
      } else {
        failed += 1
        failedList.push({ walletId: w.id, label: w.label, address: w.address, error: res.error || 'Server-side address derivation mismatch' })
      }
    }

    if (removeLocalAfterVerified && verifiedIds.length > 0) {
      removeLocalSecrets(verifiedIds)
    }

    setCounts({ uploaded, skipped, failed })
    setMismatches(failedList)
    setIsProcessing(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 shadow-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400 shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-100">Upload Local Secrets to MongoDB</h3>
              <p className="text-xs text-slate-400">Syncs secrets to wallet_secrets with server-side address verification</p>
            </div>
          </div>
          <button type="button" disabled={isProcessing} onClick={onClose} aria-label="Close upload secrets dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-40 shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-xs text-slate-300 space-y-2 bg-slate-950/60 p-3.5 rounded-lg border border-slate-800/80">
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>Eligible wallets with local secrets: <strong className="font-mono text-sky-300">{eligibleWallets.length}</strong></span>
          </div>
          <p className="text-slate-400">Each secret is re-derived on the server to verify it matches the public address before saving. Mismatches are rejected without exposing secrets.</p>
        </div>

        <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-0 text-xs text-slate-300 select-none cursor-pointer">
          <input
            type="checkbox"
            disabled={isProcessing}
            checked={removeLocalAfterVerified}
            onChange={(e) => setRemoveLocalAfterVerified(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
          />
          <span>Remove local copies after verified</span>
        </label>

        {isProcessing && (
          <div className="space-y-2 py-2">
            <div className="flex justify-between text-xs text-slate-300 font-mono">
              <span className="flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" /> Uploading &amp; verifying...</span>
              <span>{progress.current} / {progress.total}</span>
            </div>
            <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${progress.total > 0 ? (progress.current / progress.total) * 100 : 0}%` }} />
            </div>
          </div>
        )}

        {counts && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center text-xs">
              <div className="p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-950/30 text-emerald-300">
                <div className="text-lg font-bold font-mono">{counts.uploaded}</div>
                <div>Uploaded</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-300">
                <div className="text-lg font-bold font-mono">{counts.skipped}</div>
                <div>Skipped (Already on server)</div>
              </div>
              <div className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-950/30 text-rose-300">
                <div className="text-lg font-bold font-mono">{counts.failed}</div>
                <div>Failed</div>
              </div>
            </div>

            {mismatches.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1.5 p-2 rounded-lg bg-rose-950/20 border border-rose-800/40 text-xs">
                <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Derivation Mismatches (No secrets logged)
                </div>
                {mismatches.map((m) => (
                  <div key={m.walletId} className="text-slate-300 font-mono text-[11px] truncate">
                    {m.label} ({m.address.slice(0, 10)}...): <span className="text-rose-400">{m.error}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
          <button type="button" disabled={isProcessing} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-40">
            {counts ? 'Close' : 'Cancel'}
          </button>
          {!counts && (
            <button
              type="button"
              disabled={isProcessing || eligibleWallets.length === 0}
              onClick={() => void handleStartUpload()}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Start Upload ({eligibleWallets.length})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
