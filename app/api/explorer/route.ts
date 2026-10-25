// app/api/explorer/route.ts — Server-side Etherscan V2 proxy passing chainid, reporting chain coverage, and falling back to RPC-only

import { NextRequest, NextResponse } from 'next/server'
import {
  enqueueExplorerCall,
  executeRpcFallbackForAction,
  type ExplorerProxyResponse,
  getCachedExplorerResult,
  getExplorerChainCoverage,
  listAllExplorerChainCoverage,
  setCachedExplorerResult,
  validateExplorerParams,
} from '@/lib/explorer-proxy'
import { formatDecimalAmount } from '@/lib/rpc'

const ETHERSCAN_V2_BASE_URL = 'https://api.etherscan.io/v2/api'

export async function GET(req: NextRequest): Promise<NextResponse<ExplorerProxyResponse>> {
  const { searchParams } = new URL(req.url)
  const validation = validateExplorerParams(searchParams)
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, errorCode: validation.errorCode, message: validation.message },
      { status: validation.status }
    )
  }

  const q = validation.data
  const apiKey = (process.env.ETHERSCAN_API_KEY ?? '').trim()
  const hasApiKey = apiKey.length > 0
  const coverage = getExplorerChainCoverage(q.chainId, hasApiKey)
  const supportedChains = listAllExplorerChainCoverage(hasApiKey)

  if (q.action === 'coverage') {
    return NextResponse.json({
      ok: true,
      action: 'coverage',
      chainKey: q.chainKey,
      chainId: q.chainId,
      source: coverage.mode === 'Etherscan V2' ? 'etherscan-v2' : 'rpc-only',
      coveredByKey: coverage.mode === 'Etherscan V2',
      coverageMode: coverage.mode,
      coverageNote: coverage.note,
      supportedChains,
      result: supportedChains,
    })
  }

  const cacheKey = `${q.action}:${q.chainId}:${q.addresses.map((a) => a.toLowerCase()).join(',')}:${q.page}:${q.offset}:${q.sort}`
  const cached = getCachedExplorerResult(cacheKey)
  if (cached) {
    return NextResponse.json(cached)
  }

  if (hasApiKey && coverage.freeTierSupported) {
    try {
      const upstreamData = await enqueueExplorerCall(async () => {
        const url = new URL(ETHERSCAN_V2_BASE_URL)
        url.searchParams.set('chainid', String(q.chainId))
        url.searchParams.set('module', 'account')
        url.searchParams.set('action', q.action)
        url.searchParams.set('address', q.addresses.join(','))
        if (q.action === 'balancemulti') {
          url.searchParams.set('tag', 'latest')
        } else {
          url.searchParams.set('startblock', '0')
          url.searchParams.set('endblock', '99999999')
          url.searchParams.set('page', String(q.page))
          url.searchParams.set('offset', String(q.offset))
          url.searchParams.set('sort', q.sort)
        }
        url.searchParams.set('apikey', apiKey)

        const res = await fetch(url.toString(), { method: 'GET', headers: { Accept: 'application/json' } })
        if (res.status === 429) throw new Error('RATE_LIMITED')
        if (!res.ok) throw new Error(`HTTP_${res.status}`)
        return (await res.json()) as { status?: string; message?: string; result?: unknown }
      })

      if (upstreamData.status === '1' || (Array.isArray(upstreamData.result) && upstreamData.result.length === 0)) {
        const normalizedResult =
          q.action === 'balancemulti' && Array.isArray(upstreamData.result)
            ? upstreamData.result.map((item: { account?: string; balance?: string }) => {
                const raw = item.balance ?? '0'
                return { account: item.account ?? '', balance: raw, formatted: formatDecimalAmount(BigInt(raw), 18) }
              })
            : upstreamData.result ?? []

        const payload: ExplorerProxyResponse = {
          ok: true,
          action: q.action,
          chainKey: q.chainKey,
          chainId: q.chainId,
          source: 'etherscan-v2',
          coveredByKey: true,
          coverageMode: 'Etherscan V2',
          coverageNote: coverage.note,
          supportedChains,
          cached: false,
          result: normalizedResult,
        }
        setCachedExplorerResult(cacheKey, payload)
        return NextResponse.json(payload)
      }
      if (String(upstreamData.result ?? '').toLowerCase().includes('rate limit')) {
        return NextResponse.json({ ok: false, errorCode: 'RATE_LIMITED', message: 'Explorer API rate limit reached' }, { status: 429 })
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'RATE_LIMITED') {
        return NextResponse.json({ ok: false, errorCode: 'RATE_LIMITED', message: 'Explorer rate limit exceeded' }, { status: 429 })
      }
    }
  }

  try {
    const fallbackResult = await enqueueExplorerCall(() => executeRpcFallbackForAction(q))
    const payload: ExplorerProxyResponse = {
      ok: true,
      action: q.action,
      chainKey: q.chainKey,
      chainId: q.chainId,
      source: coverage.freeTierSupported ? 'rpc-fallback' : 'rpc-only',
      coveredByKey: false,
      coverageMode: 'RPC-only',
      coverageNote: coverage.note,
      supportedChains,
      cached: false,
      result: fallbackResult,
    }
    setCachedExplorerResult(cacheKey, payload)
    return NextResponse.json(payload)
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'RPC_FALLBACK_ERROR', message: 'Both Explorer V2 and RPC fallback failed' },
      { status: 502 }
    )
  }
}
