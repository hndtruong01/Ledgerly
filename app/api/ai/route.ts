// app/api/ai/route.ts — Server-side Gemini AI proxy with security redaction, rate limiting, and response caching
import { GoogleGenAI } from '@google/genai'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { redactAiPayload } from '@/lib/ai-redactor'

const MAX_PAYLOAD_BYTES = 16 * 1024 // 16KB cap
const MAX_CALLS_PER_HOUR = 10
const CACHE_TTL_MS = 15 * 60 * 1000

const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
const responseCache = new Map<string, { response: unknown; expiresAt: number }>()

const aiRequestSchema = z.object({
  task: z.enum(['explain_tx', 'explain_address', 'summarize_wallet', 'nl_filter', 'weekly_digest']),
  payload: z.record(z.string(), z.unknown()),
  anonymize: z.boolean().default(true),
})

const getClientIp = (req: NextRequest): string =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || '127.0.0.1'

export async function POST(req: NextRequest): Promise<NextResponse> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim()
  if (!apiKey) {
    return NextResponse.json({ error: 'GEMINI_API_KEY is not configured on the server' }, { status: 503 })
  }

  // Request size cap
  const contentLength = Number(req.headers.get('content-length') ?? '0')
  if (contentLength > MAX_PAYLOAD_BYTES) {
    return NextResponse.json({ error: 'Request body exceeds 16KB size limit' }, { status: 413 })
  }

  // Rate limit check
  const ip = getClientIp(req)
  const now = Date.now()
  const userRate = rateLimitMap.get(ip) ?? { count: 0, resetAt: now + 3600_000 }
  if (now > userRate.resetAt) {
    userRate.count = 0
    userRate.resetAt = now + 3600_000
  }
  if (userRate.count >= MAX_CALLS_PER_HOUR) {
    return NextResponse.json({ error: 'Rate limit exceeded: maximum 10 AI queries per hour' }, { status: 429 })
  }
  userRate.count += 1
  rateLimitMap.set(ip, userRate)

  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = aiRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid AI request schema', details: parsed.error.format() }, { status: 400 })
  }

  const { task, payload, anonymize } = parsed.data

  // Security redaction layer: pre-flight check
  const redaction = redactAiPayload(payload, anonymize)
  if (!redaction.allowed) {
    return NextResponse.json({ error: `Security check rejected payload: ${redaction.rejectedReason}` }, { status: 400 })
  }

  // Check response cache
  const cacheKey = `${task}:${JSON.stringify(redaction.redactedPayload)}`
  const cached = responseCache.get(cacheKey)
  if (cached && now < cached.expiresAt) {
    return NextResponse.json({ ok: true, result: cached.response, cached: true, aliases: redaction.addressMap })
  }

  const modelId = (process.env.GEMINI_MODEL ?? 'gemini-3.8-flash').trim()
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  })

  let systemInstruction = 'You are a cryptocurrency blockchain security analyst. Respond in Vietnamese. Be concise.'
  if (task === 'nl_filter') {
    systemInstruction = 'You parse user questions into JSON wallet filter objects. Output valid JSON only.'
  }

  try {
    const prompt = `Task: ${task}\nData: ${JSON.stringify(redaction.redactedPayload, null, 2)}`
    const aiResponse = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: task === 'nl_filter' ? 'application/json' : 'text/plain',
      },
    })

    const text = aiResponse.text ?? ''
    let resultPayload: unknown = text
    if (task === 'nl_filter') {
      try { resultPayload = JSON.parse(text) } catch { resultPayload = { query: text } }
    }

    responseCache.set(cacheKey, { response: resultPayload, expiresAt: now + CACHE_TTL_MS })
    return NextResponse.json({
      ok: true,
      result: resultPayload,
      cached: false,
      modelUsed: modelId,
      aliases: redaction.addressMap,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gemini AI API call failed' },
      { status: 502 }
    )
  }
}
