// components/vault/safe-wallet-complete.tsx — Step 6: Public address, QR, "Verify in another wallet", and opt-in storage
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, ExternalLink, ShieldCheck, Trash2 } from 'lucide-react'
import QRCode from 'qrcode'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { useWalletStore } from '@/store/wallets'

interface Props {
  address: string
  mnemonic: string
  onFinishAndWipe: () => void
}

export const SafeWalletComplete = ({ address, mnemonic, onFinishAndWipe }: Props): React.ReactElement => {
  const router = useRouter()
  const trackAddress = useWalletStore((s) => s.trackAddress)
  const addWallet = useWalletStore((s) => s.addWallet)

  const [copied, setCopied] = useState<boolean>(false)
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [saveToWallets, setSaveToWallets] = useState<boolean>(false)
  const [includeSecret, setIncludeSecret] = useState<boolean>(false)
  const [saving, setSaving] = useState<boolean>(false)

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(address, {
      width: 160, margin: 2, color: { dark: '#0284c7', light: '#090d16' },
    }).then((url) => { if (active) setQrDataUrl(url) }).catch(() => {})
    return () => { active = false }
  }, [address])

  const handleCopy = () => {
    void navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSaveAndExit = async () => {
    setSaving(true)
    try {
      if (saveToWallets) {
        if (includeSecret) {
          await addWallet({
            label: `Safe Wallet ${address.slice(0, 6)}`,
            chain: 'ethereum', chainFamily: 'evm', address,
            seedPhrase: mnemonic, derivationPath: "m/44'/60'/0'/0/0",
          })
        } else {
          await trackAddress({
            address, label: `Safe Watch ${address.slice(0, 6)}`, chain: 'ethereum', track: false,
          })
        }
      }
    } catch (err) {
      console.error('Failed to store address:', err)
    } finally {
      setSaving(false)
      onFinishAndWipe()
      router.push('/wallets')
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          Step 5: Address Ready & Independent Verification
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Your BIP-39 mnemonic was independently derived and verified across two cryptographic engines.
        </p>
      </div>

      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row items-center gap-5">
          {qrDataUrl && (
            <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="Address QR Code" className="w-28 h-28 rounded-lg" />
            </div>
          )}
          <div className="space-y-2 flex-1 w-full text-center sm:text-left">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              Standard EVM Address (Path: m/44&apos;/60&apos;/0&apos;/0/0)
            </span>
            <div className="font-mono text-sm sm:text-base font-bold text-slate-100 break-all select-all">
              {address}
            </div>
            <div className="flex items-center justify-center sm:justify-start gap-2 pt-1 flex-wrap">
              <LookalikeBadge address={address} />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
                <span>{copied ? 'Copied to Clipboard' : 'Copy Public Address'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 rounded-xl border border-sky-500/30 bg-sky-950/20 space-y-2">
        <div className="text-xs font-semibold text-sky-300 flex items-center gap-2">
          <ExternalLink className="w-4 h-4 text-sky-400" />
          Mandatory Safety Rule: Verify in Another Wallet
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Before transferring funds, enter your recorded seed phrase into a secondary cold or hardware wallet
          (e.g., Ledger, Trezor, or secondary offline laptop). Confirm that the secondary device generates the{' '}
          <strong>exact same public address</strong> (<code className="text-sky-300 font-mono">{address.slice(0, 10)}...</code>).
          Never send meaningful assets until this match is verified.
        </p>
      </div>

      <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={saveToWallets}
            onChange={(e) => setSaveToWallets(e.target.checked)}
            className="mt-0.5 rounded border-slate-700 text-sky-500 focus:ring-sky-500"
          />
          <div className="text-xs">
            <span className="font-semibold text-slate-200">Save this address to Ledgerly (Opt-in)</span>
            <p className="text-slate-400 mt-0.5">
              By default, saves <strong>ONLY the public address</strong> as a watch item. The mnemonic is permanently deleted from browser memory.
            </p>
          </div>
        </label>
        {saveToWallets && (
          <div className="pl-6 pt-2 border-t border-slate-800">
            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-200">
              <input
                type="checkbox"
                checked={includeSecret}
                onChange={(e) => setIncludeSecret(e.target.checked)}
                className="rounded border-slate-700 text-sky-500 focus:ring-sky-500"
              />
              <span>Also save encrypted mnemonic secret in local browser vault</span>
            </label>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onFinishAndWipe}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Wipe Memory & Finish (Do not save)</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveAndExit()}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>{saving ? 'Saving...' : saveToWallets ? 'Save & Close' : 'Done & Wipe Memory'}</span>
        </button>
      </div>
    </div>
  )
}
