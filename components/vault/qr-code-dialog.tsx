'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, QrCode, X } from 'lucide-react'
import QRCode from 'qrcode'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'

interface QrCodeDialogProps {
  address: string | null
  label?: string
  chain?: string
  onClose: () => void
}

export const QrCodeDialog = ({
  address,
  label,
  chain,
  onClose,
}: QrCodeDialogProps): React.ReactElement | null => {
  const [dataUrl, setDataUrl] = useState<string>('')
  const [copied, setCopied] = useState<boolean>(false)

  useEffect(() => {
    if (!address) return
    let active = true
    void QRCode.toDataURL(address.trim(), {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#f8fafc' },
    }).then((url) => {
      if (active) setDataUrl(url)
    }).catch(() => {})
    return () => { active = false }
  }, [address])

  if (!address) return null

  const handleCopy = (): void => {
    void navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Address QR Code" className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">{label || 'Wallet Address QR'}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close QR dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-5 flex flex-col items-center space-y-4">
          {chain && (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase bg-slate-800 text-sky-300 border border-slate-700">
              {chain}
            </span>
          )}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-700 shadow-inner">
            {dataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dataUrl} alt={`QR code for ${address}`} width={220} height={220} className="rounded max-w-full h-auto" />
            ) : (
              <div className="w-[220px] h-[220px] flex items-center justify-center text-xs text-slate-500 font-mono">
                Generating QR…
              </div>
            )}
          </div>
          <LookalikeBadge address={address} />
          <div className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-center">
            <p className="text-xs font-mono text-slate-200 break-all select-all">{address}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 w-full pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Address' : 'Copy Address'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
