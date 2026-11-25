// components/vault/quick-use-vanity-button.tsx — Shared trigger button and popup dialog for Quick Use → Vanity
'use client'

import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { QuickUseVanityDialog } from '@/components/vault/quick-use-vanity-dialog'

interface QuickUseVanityButtonProps {
  address: string
  chain?: string
  label?: string
  compact?: boolean
  className?: string
  title?: string
}

export const QuickUseVanityButton = ({
  address,
  chain,
  label,
  compact = false,
  className = '',
  title = 'Quick Use → Vanity',
}: QuickUseVanityButtonProps): React.ReactElement => {
  const [open, setOpen] = useState<boolean>(false)

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setOpen(true)
          }}
          title={title}
          aria-label={title}
          className={`p-1 text-slate-400 hover:text-amber-300 hover:bg-slate-800 rounded transition-colors cursor-pointer shrink-0 ${className}`}
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setOpen(true)
          }}
          title={title}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-amber-400/90 text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer ${className}`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Quick Use → Vanity</span>
        </button>
      )}

      {open && (
        <QuickUseVanityDialog
          address={address}
          chain={chain}
          label={label}
          isOpen={open}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
