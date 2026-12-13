// components/vault/backup-panel.tsx — Export and import vault backups carrying wallet type ('seed' | 'key') with red warning when vault is off
'use client'

import { useState } from 'react'
import { AlertTriangle, Download, Upload } from 'lucide-react'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { downloadVaultBackupFile, parseAndValidateBackup } from '@/lib/backup'
import { isValidWif } from '@/lib/btc'
import { saveWalletsChunkedBulk, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { DEFAULT_VAULT_PASSWORD, getLocalSecretForWallet, useWalletStore } from '@/store/wallets'
import type { BackupPreviewSummary, VaultBackupPayload } from '@/types/wallet'

export const BackupPanel = (): React.ReactElement => {
  const wallets = useWalletStore((state) => state.wallets)
  const trackedAddresses = useWalletStore((state) => state.trackedAddresses)
  const customChains = useWalletStore((state) => state.customChains)
  const rpcUrls = useWalletStore((state) => state.rpcUrls)
  const tokens = useWalletStore((state) => state.tokens)
  const vaultVerifier = useWalletStore((state) => state.vaultVerifier)
  const encryptedSecrets = useWalletStore((state) => state.encryptedSecrets)
  const importBackup = useWalletStore((state) => state.importBackup)
  const markBackupExported = useWalletStore((state) => state.markBackupExported)

  const [rawImportText, setRawImportText] = useState<string>('')
  const [preview, setPreview] = useState<{ payload: VaultBackupPayload; summary: BackupPreviewSummary } | null>(null)
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [masterPassword, setMasterPassword] = useState<string>('')
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [isRestoring, setIsRestoring] = useState<boolean>(false)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)

  const isVaultOff = vaultVerifier === null

  const handleExport = (): void => {
    downloadVaultBackupFile({
      wallets,
      trackedAddresses,
      customChains,
      rpcUrls,
      tokens,
      encryptedVault: { vaultVerifier, encryptedSecrets },
    })
    const exportedIso = markBackupExported()
    setFeedback({ type: 'ok', text: `Exported backup JSON and marked all batches exported at ${new Date(exportedIso).toLocaleTimeString()}.` })
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    setFeedback(null)
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setRawImportText(text)
    try {
      setPreview(parseAndValidateBackup(text))
    } catch (err: unknown) {
      setPreview(null)
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid backup file' })
    }
  }

  const handleValidateText = (): void => {
    setFeedback(null)
    try {
      setPreview(parseAndValidateBackup(rawImportText))
    } catch (err: unknown) {
      setPreview(null)
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid backup JSON' })
    }
  }

  const handleRestore = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    if (!preview) return
    const passwordToUse = masterPassword.trim() || (preview.summary.isVaultUnprotected ? DEFAULT_VAULT_PASSWORD : '')
    if (!passwordToUse) return
    setIsRestoring(true); setFeedback(null); setBulkProgress(null)
    try {
      await importBackup(preview.payload, importMode, passwordToUse)
      const currentWallets = useWalletStore.getState().wallets
      const bulkItems: BulkWalletSaveItem[] = []
      for (const w of currentWallets) {
        const plain = await getLocalSecretForWallet(w.id)
        const isWif = w.chainFamily === 'bitcoin' && plain && isValidWif(plain)
        bulkItems.push({
          id: w.id, label: w.label, chain: w.chain, family: w.chainFamily, address: w.address,
          batchId: w.batchId, tracked: false, type: w.type,
          ...(plain ? { secretType: w.type === 'key' ? (isWif ? 'wif' : 'key') : 'seed', secret: plain } : {}),
          addressType: w.addressType, derivationPath: w.derivationPath,
        })
      }
      if (bulkItems.length > 0) {
        await saveWalletsChunkedBulk(bulkItems, setBulkProgress)
      }
      setFeedback({
        type: 'ok',
        text: `Backup restored & synced in chunks (${importMode.toUpperCase()} mode: ${preview.summary.seedWalletCount} seed, ${preview.summary.keyWalletCount} key wallets).`,
      })
      setMasterPassword(''); setPreview(null); setRawImportText('')
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Restore failed' })
    } finally {
      setIsRestoring(false)
    }
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Vault Backup (Export &amp; Restore)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Exports seed and private-key wallets (with explicit <code className="font-mono text-slate-300">type: &quot;seed&quot; | &quot;key&quot;</code>), tracked addresses, chains, and tokens.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Backup JSON</span>
        </button>
      </div>

      <BulkSaveProgressBar progress={bulkProgress} label="Import Backup Bulk Sync" />

      {isVaultOff && (
        <div role="alert" className="flex items-start gap-2.5 p-3.5 rounded-md border border-rose-500/70 bg-rose-950/50 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-rose-300">
              Security Warning: Vault lock is OFF — backup file holds plaintext-accessible secrets
            </p>
            <p className="text-rose-200/90">
              Because no master password lock is set on this vault, exported backup JSON files can be restored without a custom passphrase and expose your seed phrases and private keys to anyone who obtains the file. Store exported files offline in a secure location.
            </p>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            <span>Select Backup JSON File</span>
            <input type="file" accept="application/json,.json" onChange={(e) => void handleFileUpload(e)} className="hidden" />
          </label>
          {rawImportText && !preview && (
            <button type="button" onClick={handleValidateText} className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 rounded-md cursor-pointer">
              Validate JSON Schema
            </button>
          )}
        </div>

        <textarea
          rows={4}
          value={rawImportText}
          onChange={(e) => {
            setRawImportText(e.target.value)
            try { setPreview(parseAndValidateBackup(e.target.value)); setFeedback(null) } catch { setPreview(null) }
          }}
          placeholder="Or paste backup JSON payload here to validate schema and preview seed/key wallet counts..."
          className="w-full p-3 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
        />

        {preview && (
          <form onSubmit={(e) => void handleRestore(e)} className="p-4 rounded-md bg-slate-950 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums text-slate-300">
              <span className="text-emerald-400 font-sans font-semibold">Schema Validated</span>
              <span>·</span>
              <span>{preview.summary.walletCount} Wallets ({preview.summary.seedWalletCount} seed, {preview.summary.keyWalletCount} key)</span>
              <span>·</span>
              <span>{preview.summary.trackedAddressCount} Tracked</span>
              <span>·</span>
              <span>{preview.summary.customChainCount} Chains</span>
              <span>·</span>
              <span>{preview.summary.tokenCount} Tokens</span>
              <span>·</span>
              <span>{preview.summary.encryptedSecretCount} Secrets</span>
            </div>

            {preview.summary.isVaultUnprotected && (
              <div className="flex items-center gap-2 p-2.5 rounded border border-rose-600/60 bg-rose-950/40 text-xs text-rose-200">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>This backup was exported with the vault lock OFF (holds plaintext-accessible secrets). Leave password blank or enter custom password if applicable.</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex items-center gap-2 p-1 bg-slate-900 border border-slate-800 rounded-md">
                <button type="button" onClick={() => setImportMode('merge')} className={`flex-1 py-1.5 text-xs font-medium rounded cursor-pointer ${importMode === 'merge' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'}`}>Merge</button>
                <button type="button" onClick={() => setImportMode('replace')} className={`flex-1 py-1.5 text-xs font-medium rounded cursor-pointer ${importMode === 'replace' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'}`}>Replace</button>
              </div>
              <input
                type="password"
                required={!preview.summary.isVaultUnprotected}
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder={preview.summary.isVaultUnprotected ? 'Optional (vault was off)...' : 'Master password to decrypt secrets...'}
                className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-base sm:text-xs font-mono bg-slate-900 border border-slate-800 rounded-md text-slate-100"
              />
              <button
                type="submit"
                disabled={isRestoring || (!preview.summary.isVaultUnprotected && !masterPassword)}
                className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md cursor-pointer"
              >
                {isRestoring ? 'Restoring Vault...' : 'Confirm Restore'}
              </button>
            </div>
          </form>
        )}

        {feedback && <p className={`text-xs font-mono ${feedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>{feedback.text}</p>}
      </div>
    </section>
  )
}
