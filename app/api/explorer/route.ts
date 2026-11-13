// app/api/explorer/route.ts — Etherscan V2 proxy with rate queue, 60s cache, and RPC-only fallback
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

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const validation = validateExplorerParams(req.nextUrl.searchParams)
    if (!validation.ok) {
      return NextResponse.json(
        { ok: false, errorCode: validation.errorCode, message: validation.message },
        { status: validation.status },
      )
    }

    const q = validation.data
    const apiKey = (process.env.ETHERSCAN_API_KEY ?? '').trim()
    const hasKey = Boolean(apiKey)

    if (q.action === 'coverage') {
      const cov = getExplorerChainCoverage(q.chainId, hasKey)
      return NextResponse.json({
        ok: true,
        action: 'coverage',
        chainKey: q.chainKey,
        chainId: q.chainId,
        coveredByKey: cov.v2Supported && cov.freeTierSupported && hasKey,
        coverageMode: cov.mode,
        coverageNote: cov.note,
        supportedChains: listAllExplorerChainCoverage(hasKey),
      })
    }

    const cacheKey = `${q.action}:${q.chainId}:${q.addresses.join(',')}:${q.page}:${q.offset}:${q.sort}`
    const cached = getCachedExplorerResult(cacheKey)
    if (cached) return NextResponse.json(cached)

    const cov = getExplorerChainCoverage(q.chainId, hasKey)
    if (cov.mode === 'Etherscan V2' && hasKey) {
      try {
        const qs = new URLSearchParams({
          chainid: String(q.chainId),
          module: 'account',
          action: q.action,
          address: q.addresses.join(','),
          page: String(q.page),
          offset: String(q.offset),
          sort: q.sort,
          apikey: apiKey,
        })
        const upstreamRes = await enqueueExplorerCall(() =>
          fetch(`https://api.etherscan.io/v2/api?${qs.toString()}`, { headers: { Accept: 'application/json' } }),
        )
        const json: unknown = await upstreamRes.json().catch(() => null)
        if (upstreamRes.ok && isRecord(json) && Array.isArray(json.result)) {
          const payload: ExplorerProxyResponse = {
            ok: true, action: q.action, chainKey: q.chainKey, chainId: q.chainId,
            source: 'etherscan-v2', coveredByKey: true, coverageMode: cov.mode, coverageNote: cov.note,
            result: json.result,
          }
          setCachedExplorerResult(cacheKey, payload)
          return NextResponse.json(payload)
        }
      } catch {}
    }

    const fallbackResult = await executeRpcFallbackForAction(q)
    const fallbackPayload: ExplorerProxyResponse = {
      ok: true, action: q.action, chainKey: q.chainKey, chainId: q.chainId,
      source: cov.mode === 'RPC-only' ? 'rpc-only' : 'rpc-fallback',
      coveredByKey: false, coverageMode: cov.mode, coverageNote: cov.note,
      result: fallbackResult,
    }
    setCachedExplorerResult(cacheKey, fallbackPayload)
    return NextResponse.json(fallbackPayload)
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'RPC_FALLBACK_ERROR', message: 'Explorer query failed' },
      { status: 502 },
    )
  }
}
