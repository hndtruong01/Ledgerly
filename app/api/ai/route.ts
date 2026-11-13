// app/api/ai/route.ts — Redacted server-side technical explanation endpoint rejecting keys/seeds via redactAiPayload
import { GoogleGenAI } from '@google/genai'
import { NextRequest, NextResponse } from 'next/server'
import { redactAiPayload } from '@/lib/ai-redactor'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ ok: false, error: 'Invalid JSON request' }, { status: 400 })
    }

    const anonymize = typeof rawBody.anonymize === 'boolean' ? rawBody.anonymize : true
    const rawPayload = isRecord(rawBody.payload) ? rawBody.payload : rawBody
    const redaction = redactAiPayload(rawPayload, anonymize)
    if (!redaction.allowed || !redaction.redactedPayload) {
      return NextResponse.json(
        { ok: false, error: redaction.rejectedReason ?? 'Rejected by security redaction layer' },
        { status: 400 },
      )
    }

    const geminiKey = (process.env.GEMINI_API_KEY ?? '').trim()
    if (geminiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey: geminiKey })
        const response = await ai.models.generateContent({
          model: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash',
          contents: `Analyze these redacted public metrics (descriptive only, never financial advice):\n${JSON.stringify(redaction.redactedPayload)}`,
        })
        if (response.text) {
          return NextResponse.json({
            ok: true,
            result: {
              explanationVi: response.text.trim(),
              summary: response.text.trim(),
            },
            addressMap: redaction.addressMap ?? {},
          })
        }
      } catch {}
    }

    return NextResponse.json({
      ok: true,
      result: {
        explanationVi:
          'Phân tích kỹ thuật dựa trên các chỉ số công khai đã ẩn danh. Thông tin chỉ mang tính mô tả thống kê, không phải lời khuyên đầu tư.',
        summary: 'Descriptive technical summary of redacted public metrics (not financial advice).',
      },
      addressMap: redaction.addressMap ?? {},
    })
  } catch {
    return NextResponse.json({ ok: false, error: 'AI explanation request failed' }, { status: 500 })
  }
}
