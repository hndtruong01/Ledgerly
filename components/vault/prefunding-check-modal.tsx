// components/vault/prefunding-check-modal.tsx — Single-address pre-funding audit modal inspecting nonce, bytecode, EIP-7702, and history
'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Loader2, ShieldCheck, X } from 'lucide-react'
import { runSinglePrefundingCheck, type PrefundingCheckResult, type PrefundingGrade } from '@/lib/prefunding-check'

interface PrefundingCheckModalProps {
  isOpen: boolean
  onClose: () => void
  address: string
  chain: string
  label: string
  onSaveResult?: (result: PrefundingCheckResult) => void
}

const GRADE_BADGES: Record<PrefundingGrade, { bg: string; text: string; border: string; icon: React.ReactNode }> = {
  Fresh: {
    bg: 'bg-emerald-500/20',
    text: 'text-emerald-300',
    border: 'border-emerald-500/40',
    icon: <CheckCircle2 className="w-4 h-4 text-emerald-400" />,
  },
  'Received only': {
    bg: 'bg-amber-500/20',
    text: 'text-amber-300',
    border: 'border-amber-500/40',
    icon: <AlertTriangle className="w-4 h-4 text-amber-400" />,
  },
  'Used before': {
    bg: 'bg-rose-500/20',
    text: 'text-rose-300',
    border: 'border-rose-500/40',
    icon: <AlertCircle className="w-4 h-4 text-rose-400" />,
  },
  Unverified: {
    bg: 'bg-slate-700/40',
    text: 'text-slate-300',
    border: 'border-slate-600',
    icon: <Clock className="w-4 h-4 text-slate-400" />,
  },
  'Do not use': {
    bg: 'bg-rose-950/80',
    text: 'text-rose-200',
    border: 'border-rose-500',
    icon: <AlertCircle className="w-4 h-4 text-rose-400" />,
  },
}

export const PrefundingCheckModal = ({
  isOpen,
  onClose,
  address,
  chain,
  label,
  onSaveResult,
}: PrefundingCheckModalProps): React.ReactElement | null => {
  const [loading, setLoading] = useState<boolean>(true)
  const [result, setResult] = useState<PrefundingCheckResult | null>(null)

  useEffect(() => {
    if (!isOpen || !address) return
    setLoading(true)
    let cancelled = false

    void runSinglePrefundingCheck(chain, address).then((res) => {
      if (!cancelled) {
        setResult(res)
        setLoading(false)
        onSaveResult?.(res)
      }
    })

    return () => {
      cancelled = true
    }
  }, [isOpen, address, chain, onSaveResult])

  if (!isOpen) return null

  const gradeInfo = result ? GRADE_BADGES[result.grade] : null

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close pre-funding modal"
          className="absolute top-3 right-3 sm:top-4 sm:right-4 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-100 p-1 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 pr-10">
          <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0" />
          <h3 className="text-base font-bold text-slate-100">
            Pre-Funding Fresh Wallet Verification
          </h3>
        </div>

        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1 font-mono text-xs">
          <div className="text-slate-400">Wallet: <span className="text-slate-200 font-semibold break-words">{label}</span></div>
          <div className="text-slate-400 truncate">Address: <span className="text-sky-300">{address}</span></div>
          <div className="text-slate-400">Chain: <span className="text-slate-200 uppercase">{chain}</span></div>
        </div>

        {loading ? (
          <div className="py-8 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-sky-400" />
            <p className="text-xs text-slate-400">Querying on-chain nonce, bytecode, and explorer logs...</p>
          </div>
        ) : result && gradeInfo ? (
          <div className="space-y-4">
            <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${gradeInfo.bg} ${gradeInfo.border}`}>
              <div className="flex items-center gap-3">
                {gradeInfo.icon}
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 block">Verdict Grade</span>
                  <span className={`text-base font-black ${gradeInfo.text}`}>{result.grade}</span>
                </div>
              </div>
              <span className="text-xs font-mono text-slate-300 opacity-90">
                {new Date(result.checkedAt).toLocaleTimeString()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-lg">
                <span className="text-slate-500 block text-[10px]">Outgoing Nonce</span>
                <span className="text-slate-200 font-bold">{result.nonce}</span>
              </div>
              <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-lg">
                <span className="text-slate-500 block text-[10px]">On-Chain Balance</span>
                <span className="text-slate-200 font-bold">{result.nativeBalance}</span>
              </div>
              <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-lg">
                <span className="text-slate-500 block text-[10px]">Contract Bytecode</span>
                <span className={result.hasBytecode ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
                  {result.hasBytecode ? (result.isEip7702Delegated ? 'EIP-7702 Delegated' : 'Bytecode Present') : 'Clean (EOA)'}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-lg">
                <span className="text-slate-500 block text-[10px]">Tx History Status</span>
                <span className="text-slate-200">{result.historyStatus}</span>
              </div>
            </div>

            <p className="text-xs text-slate-300 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80 leading-relaxed">
              {result.summaryNote}
            </p>

            <div className="text-[11px] text-amber-400/90 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-lg flex items-start gap-2">
              <InfoNoticeIcon className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Note: A zero balance and clean nonce does not prove the seed phrase was generated with secure entropy or uncompromised offline. Always use verified hardware storage for significant funds.
              </span>
            </div>
          </div>
        ) : null}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

const InfoNoticeIcon = ({ className }: { className?: string }): React.ReactElement => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
)
