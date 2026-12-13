// components/vault/wallet-nl-search.tsx — Natural-language wallet search box using Gemini AI structured JSON filter with interactive chips
'use client'

import { useState } from 'react'
import { AlertCircle, Bot, Loader2, Search, Sparkles, X } from 'lucide-react'
import { z } from 'zod'

export const walletAiFilterSchema = z.object({
  chain: z.string().optional().default('all'),
  type: z.enum(['all', 'seed', 'key', 'watch']).optional().default('all'),
  filter: z.enum(['all', 'funded', 'empty', 'unchecked']).optional().default('all'),
  query: z.string().optional().default(''),
  minBalance: z.number().nullable().optional(),
})
export type WalletAiFilter = z.infer<typeof walletAiFilterSchema>

interface WalletNlSearchProps {
  onApplyFilter: (filter: WalletAiFilter) => void
  onClearFilter: () => void
  activeFilter: WalletAiFilter | null
}

const FILTER_SCHEMA_DEFINITION = {
  chain: "Allowed chain: 'all' | 'ethereum' | 'polygon' | 'arbitrum' | 'optimism' | 'base' | 'bnb' | 'avalanche' | 'bitcoin' | 'solana'",
  type: "Allowed type: 'all' | 'seed' | 'key' | 'watch'",
  filter: "Allowed filter: 'all' | 'funded' | 'empty' | 'unchecked'",
  query: 'Plain search keyword (or empty)',
  minBalance: 'Optional minimum balance number or null',
}

export const WalletNlSearch = ({
  onApplyFilter,
  onClearFilter,
  activeFilter,
}: WalletNlSearchProps): React.ReactElement => {
  const [nlQuery, setNlQuery] = useState<string>('')
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const q = nlQuery.trim()
    if (!q) return

    setIsProcessing(true)
    setErrorMessage(null)

    try {
      // Send ONLY the user question and the filter schema definition — ZERO wallet data
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'nl_filter',
          payload: {
            userQuestion: q,
            schema: FILTER_SCHEMA_DEFINITION,
          },
          anonymize: true,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'AI filter conversion failed')
      }

      const parsed = walletAiFilterSchema.safeParse(data.result)
      if (parsed.success) {
        onApplyFilter(parsed.data)
      } else {
        // Fallback to plain query search
        onApplyFilter({ chain: 'all', type: 'all', filter: 'all', query: q })
      }
    } catch {
      // Fallback to plain search on error
      onApplyFilter({ chain: 'all', type: 'all', filter: 'all', query: q })
      setErrorMessage('Không thể phân tích bằng AI, đã chuyển sang tìm kiếm từ khóa thông thường.')
      setTimeout(() => setErrorMessage(null), 4000)
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div className="space-y-2">
      <form onSubmit={(e) => void handleSearch(e)} className="relative flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={nlQuery}
            onChange={(e) => setNlQuery(e.target.value)}
            placeholder="Tìm kiếm bằng ngôn ngữ tự nhiên: 'Tìm ví Arbitrum có số dư', 'Ví seed trên Ethereum'..."
            className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-24 py-2 text-base sm:text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <button
            type="submit"
            disabled={isProcessing || !nlQuery.trim()}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1.5 sm:py-1 text-[11px] font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            {isProcessing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>AI Filter</span>
          </button>
        </div>
      </form>

      {errorMessage && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {activeFilter && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
          <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
            <Bot className="w-3 h-3 text-sky-400" />
            <span>Bộ lọc đang áp dụng:</span>
          </span>
          {activeFilter.chain !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-950/60 border border-sky-500/40 text-sky-300 text-[11px]">
              Mạng: {activeFilter.chain}
            </span>
          )}
          {activeFilter.type !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-950/60 border border-violet-500/40 text-violet-300 text-[11px]">
              Loại: {activeFilter.type}
            </span>
          )}
          {activeFilter.filter !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px]">
              Trạng thái: {activeFilter.filter}
            </span>
          )}
          {activeFilter.query && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[11px]">
              Từ khóa: &ldquo;{activeFilter.query}&rdquo;
            </span>
          )}
          <button
            type="button"
            onClick={onClearFilter}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[11px] cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>Xóa bộ lọc</span>
          </button>
        </div>
      )}
    </div>
  )
}
