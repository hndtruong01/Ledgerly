// components/vault/safe-wallet-complete.tsx — Step 6: Public address, QR, Compatibility panel, and opt-in storage
'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, ExternalLink, ShieldCheck, Trash2 } from 'lucide-react'
import QRCode from 'qrcode'
import { CompatibilityPanel } from '@/components/vault/compatibility-panel'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { deriveFirstAddressForCompat, getChainCompatibility } from '@/lib/chains/compatibility'
import { getStorageBackend } from '@/lib/storage-backend'
import { applySourcePrefixToLabel, readSourcePrefix } from '@/lib/wallet-naming'
import { inferChainFamily } from '@/lib/wallet-store-helpers'
import { useWalletStore } from '@/store/wallets'

interface Props {
  address: string
  mnemonic: string
  onFinishAndWipe: () => void
}

export const SafeWalletComplete = ({ address, mnemonic, onFinishAndWipe }: Props): React.ReactElement => {
  const router = useRouter()
  const addWatchAddress = useWalletStore((s) => s.addWatchAddress)
  const addWallet = useWalletStore((s) => s.addWallet)

  const [selectedChain, setSelectedChain] = useState<string>('ethereum')
  const [selectedPath, setSelectedPath] = useState<string>("m/44'/60'/0'/0/0")
  const [verifiedNonEvm, setVerifiedNonEvm] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [saveToWallets, setSaveToWallets] = useState<boolean>(false)
  const [includeSecret, setIncludeSecret] = useState<boolean>(false)
  const [saving, setSaving] = useState<boolean>(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const spec = getChainCompatibility(selectedChain)
  const isNonEvm = spec ? !spec.isEvm : false
  const activeAddress = useMemo(() => {
    if (selectedChain === 'ethereum' && selectedPath === "m/44'/60'/0'/0/0") return address
    try { return deriveFirstAddressForCompat(selectedChain, mnemonic, selectedPath).address } catch { return address }
  }, [selectedChain, selectedPath, mnemonic, address])

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(activeAddress, {
      width: 152, margin: 2, color: { dark: '#0284c7', light: '#090d16' },
    }).then((url) => { if (active) setQrDataUrl(url) }).catch(() => {})
    return () => { active = false }
  }, [activeAddress])

  const handleCopy = () => {
    void navigator.clipboard.writeText(activeAddress)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const canSave = !saveToWallets || !isNonEvm || verifiedNonEvm

  const handleSaveAndExit = async (): Promise<void> => {
    if (!canSave) return
    setSaving(true); setSaveError(null)
    try {
      if (saveToWallets) {
        const family = inferChainFamily({ chain: selectedChain }), walletId = crypto.randomUUID()
        if (includeSecret) {
          const baseLbl = `Safe Wallet ${activeAddress.slice(0, 6)}`, finalLbl = applySourcePrefixToLabel(baseLbl, readSourcePrefix('wordlist'), baseLbl)
          const prog = await getStorageBackend('safe-wallet').save([{ id: walletId, label: finalLbl, chain: selectedChain, family, address: activeAddress, tracked: false, type: 'seed', secretType: 'seed', secret: mnemonic, derivationPath: selectedPath }], undefined, { source: 'safe-wallet', actionType: 'manual-save' })
          if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
          await addWallet({ id: walletId, label: finalLbl, chain: selectedChain, chainFamily: family, address: activeAddress, seedPhrase: mnemonic, derivationPath: selectedPath, skipRemoteSync: true })
        } else {
          const baseLbl = `Safe Watch ${activeAddress.slice(0, 6)}`, finalLbl = applySourcePrefixToLabel(baseLbl, readSourcePrefix('add'), baseLbl)
          const prog = await getStorageBackend('safe-wallet').save([{ id: walletId, label: finalLbl, chain: selectedChain, family, address: activeAddress, tracked: false, type: 'watch', derivationPath: selectedPath }], undefined, { source: 'safe-wallet', actionType: 'manual-save' })
          if (prog.failed > 0 || prog.succeeded === 0) throw new Error(prog.failures[0]?.error ?? 'Not saved, retry')
          await addWatchAddress({ address: activeAddress, label: finalLbl, chain: selectedChain, track: false })
        }
      }
      onFinishAndWipe()
      router.push('/wallets')
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Not saved, retry')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-800 pb-3">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          Step 5: Address Ready & Multi-Chain Compatibility
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Your BIP-39 mnemonic was independently derived and verified across two cryptographic engines.
        </p>
      </div>

      <CompatibilityPanel
        chainId={selectedChain}
        onChainChange={(cid, defPath) => { setSelectedChain(cid); setSelectedPath(defPath) }}
        selectedPath={selectedPath}
        onPathChange={setSelectedPath}
        verifiedInOfficialWallet={verifiedNonEvm}
        onVerifiedChange={setVerifiedNonEvm}
        showVerifyGate={saveToWallets}
      />

      <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row items-center gap-5">
        {qrDataUrl && (
          <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="Address QR Code" className="w-28 h-28 rounded-lg" />
          </div>
        )}
        <div className="space-y-2 flex-1 w-full text-center sm:text-left">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
            Derived {spec?.name ?? selectedChain} Address (Path: {selectedPath})
          </span>
          <div className="font-mono text-sm sm:text-base font-bold text-slate-100 break-all select-all">
            {activeAddress}
          </div>
          <div className="flex items-center justify-center sm:justify-start gap-2 pt-1 flex-wrap">
            {spec?.isEvm && <LookalikeBadge address={activeAddress} />}
            <button
              type="button" onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
              <span>{copied ? 'Copied to Clipboard' : 'Copy Public Address'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-3.5 rounded-xl border border-sky-500/30 bg-sky-950/20 space-y-1.5">
        <div className="text-xs font-semibold text-sky-300 flex items-center gap-2">
          <ExternalLink className="w-4 h-4 text-sky-400" />
          Mandatory Safety Rule: Verify in Another Wallet
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Before transferring funds, verify your seed phrase in a secondary offline or hardware wallet and confirm it generates{' '}
          <code className="text-sky-300 font-mono">{activeAddress.slice(0, 12)}...</code>.
        </p>
      </div>

      <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={saveToWallets} onChange={(e) => setSaveToWallets(e.target.checked)} className="mt-0.5 rounded border-slate-700 text-sky-500" />
          <div className="text-xs">
            <span className="font-semibold text-slate-200">Save this address to Ledgerly (Opt-in)</span>
            <p className="text-slate-400 mt-0.5">By default, saves ONLY the public address as a watch item and wipes the mnemonic.</p>
          </div>
        </label>
        {saveToWallets && (
          <div className="pl-6 pt-2 border-t border-slate-800">
            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-200">
              <input type="checkbox" checked={includeSecret} onChange={(e) => setIncludeSecret(e.target.checked)} className="rounded border-slate-700 text-sky-500" />
              <span>Also save encrypted mnemonic secret in local browser vault</span>
            </label>
          </div>
        )}
      </div>

      {saveError && <p role="alert" className="text-xs font-mono text-rose-400">{saveError}</p>}
      <div className="flex items-center justify-between pt-1">
        <button type="button" onClick={onFinishAndWipe} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-400 hover:text-rose-400 transition-colors cursor-pointer">
          <Trash2 className="w-3.5 h-3.5" /><span>Wipe Memory & Finish</span>
        </button>
        <button type="button" disabled={saving || !canSave} onClick={() => void handleSaveAndExit()} className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors cursor-pointer">
          <Check className="w-4 h-4" />
          <span>{saving ? 'Saving...' : saveToWallets ? 'Save & Close' : 'Done & Wipe Memory'}</span>
        </button>
      </div>
    </div>
  )
}
