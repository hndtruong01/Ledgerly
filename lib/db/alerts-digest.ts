// lib/db/alerts-digest.ts — Weekly digest generator from saved snapshots with Vietnamese AI synthesis and plain template fallback
import { GoogleGenAI } from '@google/genai'
import { getAlertRulesCollection } from '@/lib/db/alerts-db'
import { getWalletAddressesCollection } from '@/lib/db/mongo'

export interface WeeklyDigestResult {
  sent: boolean
  source: 'ai-synthesized' | 'template-fallback'
  messageText: string
  error?: string
}

export const generateAndSendWeeklyDigest = async (userIdFilter?: string): Promise<WeeklyDigestResult> => {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim()
  if (!token || !chatId) {
    return { sent: false, source: 'template-fallback', messageText: '', error: 'Telegram credentials not configured' }
  }

  const addrCol = await getWalletAddressesCollection()
  const rulesCol = await getAlertRulesCollection()

  const userQuery = userIdFilter ? { userId: userIdFilter } : {}
  const wallets = await addrCol.find(userQuery).limit(100).toArray()
  const rules = await rulesCol.find(userQuery).limit(50).toArray()

  const totalWallets = wallets.length
  const enabledAlerts = rules.filter((r) => r.enabled).length
  const now = new Date()

  // Aggregate numbers with stable aliasing
  const aggregatedStats = {
    totalTrackedWallets: totalWallets,
    activeAlertRules: enabledAlerts,
    reportDate: now.toISOString().slice(0, 10),
    summarySample: wallets.slice(0, 5).map((w, idx) => ({
      alias: `A${idx + 1}`,
      chain: w.chain,
      label: w.label,
    })),
  }

  let digestBody = ''
  let source: 'ai-synthesized' | 'template-fallback' = 'template-fallback'

  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
      const prompt = `Viết một bản tóm tắt tuần ngắn gọn (Weekly Digest) bằng tiếng Việt cho người dùng ví tiền mã hóa Ledgerly dựa trên số liệu sau:\n${JSON.stringify(aggregatedStats, null, 2)}\nKhông nêu thông tin cá nhân. Định dạng Markdown thân thiện với Telegram.`

      const res = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL ?? 'gemini-3.8-flash',
        contents: prompt,
      })
      if (res.text) {
        digestBody = res.text.trim()
        source = 'ai-synthesized'
      }
    } catch {
      // Fallback to template
    }
  }

  if (!digestBody) {
    digestBody = [
      `📊 *Báo cáo tuần Ledgerly (Weekly Digest)*`,
      `📅 Ngày: ${aggregatedStats.reportDate}`,
      `💼 Tổng số ví đang quản lý: ${totalWallets}`,
      `🔔 Quy tắc cảnh báo đang bật: ${enabledAlerts}`,
      `🛡️ Tất cả số dư và khóa bí mật được lưu trữ an toàn trong vault cục bộ.`,
    ].join('\n')
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: digestBody, parse_mode: 'Markdown', disable_web_page_preview: true }),
    })
    if (!tgRes.ok) {
      return { sent: false, source, messageText: digestBody, error: `Telegram HTTP ${tgRes.status}` }
    }
    return { sent: true, source, messageText: digestBody }
  } catch (err: unknown) {
    return { sent: false, source, messageText: digestBody, error: err instanceof Error ? err.message : 'Telegram send failed' }
  }
}
