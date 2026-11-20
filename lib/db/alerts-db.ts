// lib/db/alerts-db.ts — Tracked wallet alert rules (max 50), deduplicated history, and hardened RPC manual evaluator
import { Collection, Db } from 'mongodb'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { getMongoDb, getWalletAddressesCollection } from '@/lib/db/mongo'
import { enqueueBalanceRequest, fetchNativeBalance } from '@/lib/rpc'
import { nowVietnamIsoString } from '@/lib/time-vn'

export const MAX_ALERT_RULES = 50
export const MAX_CRON_CHECKS_PER_RUN = 50

export type AlertRuleMode = 'any_increase' | 'threshold'

export interface WalletAlertRuleDocument {
  id: string
  userId: string
  walletId: string
  address: string
  addressLower: string
  chain: string
  label: string
  enabled: boolean
  mode: AlertRuleMode
  thresholdAmount: number
  lastBalanceFormatted: string | null
  lastCheckedAt: string | null
  updatedAt: string
}

export interface WalletAlertHistoryDocument {
  id: string
  userId: string
  dedupeKey: string
  ruleId: string
  address: string
  chain: string
  symbol: string
  previousBalance: string
  newBalance: string
  deltaFormatted: string
  explorerUrl: string
  triggeredAt: string
}

let alertIndexesEnsured = false

const ensureAlertIndexes = async (
  rulesCol: Collection<WalletAlertRuleDocument>,
  histCol: Collection<WalletAlertHistoryDocument>
): Promise<void> => {
  if (alertIndexesEnsured) return
  try {
    await Promise.all([
      rulesCol.createIndex({ userId: 1, addressLower: 1, chain: 1 }, { unique: true, name: 'idx_alert_rules_user_addr_chain' }),
      rulesCol.createIndex({ enabled: 1 }, { name: 'idx_alert_rules_enabled' }),
      histCol.createIndex({ dedupeKey: 1 }, { unique: true, name: 'idx_alert_history_dedupe_unique' }),
      histCol.createIndex({ userId: 1, triggeredAt: -1 }, { name: 'idx_alert_history_user_time' }),
    ])
    alertIndexesEnsured = true
  } catch {}
}

export const getAlertRulesCollection = async (): Promise<Collection<WalletAlertRuleDocument>> => {
  const db: Db = await getMongoDb()
  const rulesCol = db.collection<WalletAlertRuleDocument>('wallet_alert_rules')
  const histCol = db.collection<WalletAlertHistoryDocument>('wallet_alert_history')
  await ensureAlertIndexes(rulesCol, histCol)
  return rulesCol
}

export const getAlertHistoryCollection = async (): Promise<Collection<WalletAlertHistoryDocument>> => {
  const db: Db = await getMongoDb()
  const rulesCol = db.collection<WalletAlertRuleDocument>('wallet_alert_rules')
  const histCol = db.collection<WalletAlertHistoryDocument>('wallet_alert_history')
  await ensureAlertIndexes(rulesCol, histCol)
  return histCol
}

export const runCronAlertChecks = async (userIdFilter?: string): Promise<{
  checkedCount: number
  triggeredCount: number
  alerts: WalletAlertHistoryDocument[]
}> => {
  const rulesCol = await getAlertRulesCollection()
  const histCol = await getAlertHistoryCollection()
  const addrCol = await getWalletAddressesCollection()

  const query = userIdFilter ? { enabled: true, userId: userIdFilter } : { enabled: true }
  const enabledRules = await rulesCol.find(query).limit(MAX_CRON_CHECKS_PER_RUN).toArray()

  const triggeredAlerts: WalletAlertHistoryDocument[] = []
  let checkedCount = 0

  for (const rule of enabledRules) {
    checkedCount += 1
    const slug = normalizeChainSlug(rule.chain, undefined, rule.address)
    const chainMeta = getChainRegistryEntry(slug)
    try {
      const balRes = await enqueueBalanceRequest(() =>
        fetchNativeBalance({ address: rule.address, chain: slug, timeoutMs: 7000 })
      )
      const nowIso = nowVietnamIsoString()
      const walletDoc = await addrCol.findOne({ userId: rule.userId, addressLower: rule.addressLower })
      const snapshotEth = walletDoc?.balances?.[slug]?.eth?.formatted ?? walletDoc?.balance?.eth?.formatted ?? null
      const prevStr = rule.lastBalanceFormatted ?? snapshotEth ?? '0.0000'
      const prevVal = parseFloat(prevStr) || 0
      const nextVal = parseFloat(balRes.formatted) || 0
      const delta = nextVal - prevVal

      const shouldNotify =
        rule.lastBalanceFormatted !== null &&
        delta > 0 &&
        (rule.mode === 'any_increase' ? delta > 0 : delta >= rule.thresholdAmount)

      await rulesCol.updateOne(
        { id: rule.id },
        { $set: { lastBalanceFormatted: balRes.formatted, lastCheckedAt: nowIso, updatedAt: nowIso } }
      )

      if (shouldNotify) {
        const deltaFormatted = delta.toFixed(6)
        const dedupeKey = `${rule.userId}:${slug}:${rule.addressLower}:${balRes.rawWei}:${balRes.blockNumber ?? 0}`
        const existing = await histCol.findOne({ dedupeKey })
        if (!existing) {
          const explorerUrl = chainMeta.explorer.address(rule.address)
          const histDoc: WalletAlertHistoryDocument = {
            id: `alh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userId: rule.userId,
            dedupeKey,
            ruleId: rule.id,
            address: rule.address,
            chain: slug,
            symbol: chainMeta.symbol,
            previousBalance: prevStr,
            newBalance: balRes.formatted,
            deltaFormatted,
            explorerUrl,
            triggeredAt: nowIso,
          }
          await histCol.insertOne(histDoc)
          triggeredAlerts.push(histDoc)
        }
      }
    } catch {}
  }

  return { checkedCount, triggeredCount: triggeredAlerts.length, alerts: triggeredAlerts }
}
