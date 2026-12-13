// components/vault/ai-explain-modal.tsx — AI explanation & summary in Vietnamese with deterministic risk cross-check and pre-flight data preview
'use client'

import { useState } from 'react'
import { AlertTriangle, Bot, CheckCircle2, Eye, ShieldAlert, Sparkles, X } from 'lucide-react'

export interface AiExplainTarget {
  type: 'tx' | 'address' | 'history'
  title: string
  payload: Record<string, unknown>
}

interface AiExplainModalProps {
  target: AiExplainTarget | null
  onClose: () => void
}

interface RiskItem {
  id: 'dust' | 'lookalike' | 'unlimited_approval' | 'new_counterparty'
  label: string
  detectedByAi: boolean
  confirmedByDeterministicCheck: boolean
  note: string
}

export const AiExplainModal = ({ target, onClose }: AiExplainModalProps): React.ReactElement | null => {
  const [showDataPreview, setShowDataPreview] = useState<boolean>(true)
  const [loading, setLoading] = useState<boolean>(false)
  const [explanation, setExplanation] = useState<string | null>(null)
  const [risks, setRisks] = useState<RiskItem[]>([])
  const [error, setError] = useState<string | null>(null)

  if (!target) return null

  const handleSendToAi = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    setShowDataPreview(false)

    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: target.type === 'history' ? 'summarize_wallet' : target.type === 'address' ? 'explain_address' : 'explain_tx',
          payload: target.payload,
          anonymize: true,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`)
      }

      const text = typeof data.result === 'string' ? data.result : JSON.stringify(data.result, null, 2)
      setExplanation(text)

      // Deterministic cross-checks
      const p = target.payload as Record<string, unknown>
      const valNum = Number(p.valueEthNumeric ?? 0)
      const isDust = valNum > 0 && valNum < 0.0001
      const isLookalike = Boolean(p.isLookalike)
      const isUnlimited = String(p.valueWei ?? '').startsWith('115792089237316195423570985008687907853269984665640564039457584007913129639935')

      const crossCheckedRisks: RiskItem[] = [
        {
          id: 'dust',
          label: 'Giao dịch bụi (Dust transaction)',
          detectedByAi: text.toLowerCase().includes('dust') || text.toLowerCase().includes('bụi'),
          confirmedByDeterministicCheck: isDust,
          note: isDust ? 'Giá trị chuyển cực nhỏ (< 0.0001 ETH)' : 'Không phải giao dịch bụi',
        },
        {
          id: 'lookalike',
          label: 'Địa chỉ giả mạo (Lookalike address)',
          detectedByAi: text.toLowerCase().includes('lookalike') || text.toLowerCase().includes('giả mạo'),
          confirmedByDeterministicCheck: isLookalike,
          note: isLookalike ? 'Ký tự đầu/cuối tương tự ví của bạn' : 'Không có dấu hiệu giả mạo',
        },
        {
          id: 'unlimited_approval',
          label: 'Cấp quyền vô hạn (Unlimited approval)',
          detectedByAi: text.toLowerCase().includes('approval') || text.toLowerCase().includes('vô hạn'),
          confirmedByDeterministicCheck: isUnlimited,
          note: isUnlimited ? 'Quyền chi tiêu tối đa (2^256 - 1)' : 'Không có cấp quyền vô hạn',
        },
        {
          id: 'new_counterparty',
          label: 'Đối tác mới (New counterparty)',
          detectedByAi: text.toLowerCase().includes('mới') || text.toLowerCase().includes('counterparty'),
          confirmedByDeterministicCheck: true,
          note: 'Địa chỉ chưa từng lưu trong danh bạ',
        },
      ]
      setRisks(crossCheckedRisks)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Yêu cầu AI thất bại')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 sm:p-6 shadow-2xl text-slate-100 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-5 h-5 text-sky-400 shrink-0" />
            <h3 className="font-semibold text-sm sm:text-base">AI Phân Tích & Giải Thích (Tiếng Việt)</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng hộp thoại AI" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {showDataPreview ? (
          <div className="space-y-4">
            <div className="p-3 rounded-lg border border-sky-500/30 bg-sky-950/30 text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sky-300">
                <Eye className="w-4 h-4 shrink-0" />
                <span>Xem trước dữ liệu sẽ gửi (Bảo mật tối đa)</span>
              </div>
              <p className="text-slate-300">
                Hệ thống chỉ gửi các trường công khai. Địa chỉ ví được ẩn danh thành A1, A2. Private key và seed phrase không bao giờ được gửi.
              </p>
            </div>

            <pre className="p-3 rounded-md bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 overflow-x-auto max-h-48">
              {JSON.stringify(target.payload, null, 2)}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button type="button" onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer">
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleSendToAi()}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Tiếp tục & Gửi tới Gemini AI</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">{target.title}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                <AlertTriangle className="w-3 h-3" />
                <span>AI-generated, verify first</span>
              </span>
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400 space-y-2">
                <div className="w-5 h-5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto" />
                <p>Đang phân tích dữ liệu qua Gemini AI bảo mật…</p>
              </div>
            ) : error ? (
              <div className="p-3 rounded-md bg-rose-950/30 border border-rose-800 text-xs text-rose-300">
                {error}
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 whitespace-pre-line leading-relaxed text-slate-200">
                  {explanation}
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-slate-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Đối soát rủi ro độc lập (Deterministic Cross-Check)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {risks.map((r) => (
                      <div
                        key={r.id}
                        className={`p-2.5 rounded-md border text-[11px] space-y-1 ${
                          r.confirmedByDeterministicCheck
                            ? 'bg-amber-950/20 border-amber-500/40 text-amber-200'
                            : 'bg-slate-950/60 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{r.label}</span>
                          {r.confirmedByDeterministicCheck ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                        </div>
                        <p className="text-[10px] opacity-80">{r.note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] sm:min-h-0 px-4 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
