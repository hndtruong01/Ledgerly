// lib/btc-esplora.ts — Bitcoin balance checks via Esplora endpoints (mempool.space & blockstream.info) with failover, 8s timeout, and 429 cooldown

import { isValidBitcoinAddress } from '@/lib/btc'
import {
  checkEndpointsCooldown,
  isEndpointCoolingDown,
  recordEndpoint429,
  recordEndpointSuccess,
  recordRpcHttpRequest,
} from '@/lib/rpc-queue'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import type { FetchBalanceResult } from '@/types/wallet'

export const BITCOIN_ESPLORA_ENDPOINTS: readonly string[] = [
  'https://mempool.space/api',
  'https://blockstream.info/api',
]

export const BITCOIN_ESPLORA_TIMEOUT_MS = 8000
export const SATS_PER_BTC = 100_000_000

interface EsploraStatsBucket {
  funded_txo_count?: number
  funded_txo_sum?: number
  spent_txo_count?: number
  spent_txo_sum?: number
  tx_count?: number
}

interface EsploraAddressResponse {
  address?: string
  chain_stats?: EsploraStatsBucket
  mempool_stats?: EsploraStatsBucket
}

export interface BitcoinEsploraBalanceResult extends FetchBalanceResult {
  confirmedSats: number
  unconfirmedSats: number
  totalSats: number
  txCount: number
}

export const formatSatsToBtc8 = (sats: number | bigint): string => {
  const n = typeof sats === 'bigint' ? sats : BigInt(Math.trunc(sats))
  const isNeg = n < BigInt(0)
  const abs = isNeg ? -n : n
  const whole = abs / BigInt(SATS_PER_BTC)
  const frac = (abs % BigInt(SATS_PER_BTC)).toString(10).padStart(8, '0')
  return `${isNeg ? '-' : ''}${whole.toString(10)}.${frac}`
}

export const isBitcoinChain = (chain: string): boolean => {
  const clean = chain.trim().toLowerCase()
  return clean === 'bitcoin' || clean === 'btc'
}

export const fetchBitcoinEsploraBalance = async (params: {
  address: string
  timeoutMs?: number
  endpoints?: readonly string[]
}): Promise<BitcoinEsploraBalanceResult> => {
  const cleanAddress = params.address.trim()
  if (!isValidBitcoinAddress(cleanAddress)) {
    throw new Error('Invalid Bitcoin address')
  }

  const candidateEndpoints = [...(params.endpoints ?? BITCOIN_ESPLORA_ENDPOINTS)]
  const timeoutMs = params.timeoutMs ?? BITCOIN_ESPLORA_TIMEOUT_MS
  const cdStatus = checkEndpointsCooldown(candidateEndpoints)
  if (cdStatus.allCoolingDown) {
    throw new Error(
      `HTTP 429 Rate limited: All Bitcoin Esplora endpoints in cooldown. Next retry at ${cdStatus.retryTimeFormatted} (${cdStatus.secondsLeft}s).`
    )
  }

  const errors: string[] = []

  for (const baseUrl of candidateEndpoints) {
    if (isEndpointCoolingDown(baseUrl)) continue
    const cleanBase = baseUrl.replace(/\/+$/, '')
    const requestUrl = `${cleanBase}/address/${cleanAddress}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const start = performance.now()
    let status = 0

    try {
      const res = await fetch(requestUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      status = res.status
      if (res.status === 429) {
        const waitMs = recordEndpoint429(baseUrl)
        errors.push(`${cleanBase}: HTTP 429 (cooldown ${Math.round(waitMs / 1000)}s)`)
        continue
      }
      if (!res.ok) {
        throw new Error(`Esplora HTTP ${res.status}: ${res.statusText}`)
      }
      const data = (await res.json()) as EsploraAddressResponse
      const chainFunded = Number(data.chain_stats?.funded_txo_sum ?? 0)
      const chainSpent = Number(data.chain_stats?.spent_txo_sum ?? 0)
      const mempoolFunded = Number(data.mempool_stats?.funded_txo_sum ?? 0)
      const mempoolSpent = Number(data.mempool_stats?.spent_txo_sum ?? 0)
      const confirmedSats = chainFunded - chainSpent
      const unconfirmedSats = mempoolFunded - mempoolSpent
      const totalSats = Math.max(0, confirmedSats + unconfirmedSats)
      const txCount =
        Number(data.chain_stats?.tx_count ?? 0) +
        Number(data.mempool_stats?.tx_count ?? 0)

      recordEndpointSuccess(baseUrl)
      const latencyMs = Math.round(performance.now() - start)
      const activityState: 'Fresh' | 'Active' = totalSats === 0 && txCount === 0 ? 'Fresh' : 'Active'
      return {
        rawWei: String(totalSats),
        formatted: formatSatsToBtc8(totalSats),
        symbol: 'BTC',
        rpcUrl: cleanBase,
        endpointUsed: cleanBase,
        blockNumber: 0,
        latencyMs,
        fetchedAt: formatVietnamIsoTimestamp(),
        confirmedSats,
        unconfirmedSats,
        totalSats,
        txCount,
        nonce: txCount,
        hasCode: false,
        activityState,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Esplora fetch failed'
      errors.push(`${cleanBase}: ${msg}`)
    } finally {
      clearTimeout(timer)
      recordRpcHttpRequest({
        url: requestUrl,
        httpMethod: 'GET',
        rpcMethods: ['esplora_address_stats'],
        batchSize: 1,
        status,
        latencyMs: Math.round(performance.now() - start),
      })
    }
  }

  throw new Error(
    `All Bitcoin Esplora endpoints failed. Details: ${errors.join('; ')}`
  )
}
