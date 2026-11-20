// lib/db/alerts-digest.ts — Weekly digest generator from saved snapshots with Vietnamese AI synthesis and plain template fallback
import { GoogleGenAI } from '@google/genai'
import { getAlertRulesCollection } from '@/lib/db/alerts-db'
import { getWalletAddressesCollection } from '@/lib/db/mongo'
import { toVietnamDateKey } from '@/lib/vietnam-time'

export interface WeeklyDigestResult {
  source: 'ai-synthesized' | 'template-fallback'
  messageText: string
}

export const generateWeeklyDigest = async (userIdFilter?: string): Promise<WeeklyDigestResult> => {
  const addrCol = await getWalletAddressesCollection()
  const rulesCol = await getAlertRulesCollection()

  const userQuery = userIdFilter ? { userId: userIdFilter } : {}
  const [wallets, rules] = await Promise.all([
    addrCol.find(userQuery).limit(100).toArray(),
    rulesCol.find(userQuery).limit(50).toArray(),
  ])

  const totalWallets = wallets.length
  const enabledAlerts = rules.filter((r) => r.enabled).length
  const now = new Date()

  const aggregatedStats = {
    totalTrackedWallets: totalWallets,
    activeAlertRules: enabledAlerts,
    reportDate: toVietnamDateKey(now),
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
      const prompt = `Viết một bản tóm tắt tuần ngắn gọn (Weekly Digest) bằng tiếng Việt cho người dùng ví tiền mã hóa Ledgerly dựa trên số liệu sau:\n${JSON.stringify(aggregatedStats, null, 2)}\nKhông nêu thông tin cá nhân.`

      const res = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash',
        contents: prompt,
      })
      if (res.text) {
        digestBody = res.text.trim()
        source = 'ai-synthesized'
      }
    } catch {}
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

  return { source, messageText: digestBody }
}
