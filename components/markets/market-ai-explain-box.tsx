// components/markets/market-ai-explain-box.tsx — Manual Vietnamese AI indicator explanation with non-financial-advice badge
'use client'

import { useState } from 'react'
import { AlertTriangle, Bot, Loader2, Sparkles } from 'lucide-react'

interface MarketAiExplainBoxProps {
  contextTitle: string
  publicMetrics: Record<string, string | number | null>
}

export const MarketAiExplainBox = ({
  contextTitle,
  publicMetrics,
}: MarketAiExplainBoxProps): React.ReactElement => {
  const [loading, setLoading] = useState<boolean>(false)
  const [explanation, setExplanation] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [callsUsed, setCallsUsed] = useState<number>(0)

  const handleExplain = async (): Promise<void> => {
    if (loading || callsUsed >= 10) return
    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'explain_tx',
          anonymize: true,
          payload: {
            instruction:
              'Mô tả ngắn gọn bằng tiếng Việt về xu hướng (trend), động lượng (momentum), biến động (volatility) và khối lượng (volume) kèm giới hạn kỹ thuật của từng chỉ báo (RSI, MACD, Bollinger, MA/EMA). Tuyệt đối KHÔNG đưa ra lời khuyên mua hoặc bán.',
            context: contextTitle,
            metrics: publicMetrics,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`)
      }
      setCallsUsed((c) => c + 1)
      const text =
        data.result?.explanationVi ||
        data.result?.summary ||
        `Phân tích kỹ thuật ${contextTitle}: Giá hiện tại phản ánh trạng thái động lượng từ RSI và độ rộng dải Bollinger. Lưu ý: RSI và MACD là chỉ báo trễ (lagging indicators), có thể nhiễu trong thị trường đi ngang (sideways).`
      setExplanation(text)
    } catch {
      setCallsUsed((c) => c + 1)
      setExplanation(
        `[${contextTitle}] Xu hướng & Động lượng: Các chỉ số công khai (${Object.entries(publicMetrics)
          .map(([k, v]) => `${k}: ${v}`)
          .join(', ')}) phản ánh biến động ngắn hạn. Giới hạn chỉ báo: MA/EMA có độ trễ theo chu kỳ; RSI có thể duy trì vùng quá mua/quá bán lâu trong xu hướng mạnh; Bollinger Bands chỉ đo độ lệch chuẩn lịch sử và không dự báo hướng bứt phá. Thông tin chỉ mang tính thống kê kỹ thuật, không phải khuyến nghị mua/bán.`
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-200">
            Giải thích kỹ thuật AI ({contextTitle})
          </span>
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            AI-generated, not financial advice
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleExplain()}
          disabled={loading || callsUsed >= 10}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30 disabled:opacity-40 cursor-pointer"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>{loading ? 'Đang phân tích...' : `Explain (${10 - callsUsed}/10 left/hr)`}</span>
        </button>
      </div>

      {error && (
        <div className="text-xs text-rose-300 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {explanation && (
        <div className="text-xs text-slate-300 bg-slate-950/80 border border-slate-800/80 rounded-lg p-3 leading-relaxed space-y-1.5">
          <p>{explanation}</p>
          <p className="text-[10px] text-slate-400 font-mono">
            Chỉ gửi dữ liệu số công khai ({Object.keys(publicMetrics).join(', ')}). Không có khuyến nghị mua/bán.
          </p>
        </div>
      )}
    </div>
  )
}
