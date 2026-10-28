// lib/prefunding-check.ts — Single-address Pre-funding fresh wallet verifier (EVM nonce, bytecode, EIP-7702, explorer history, UTXO stats)
import { isPublicBlockedKey, isPublicBlockedMnemonic } from '@/lib/guards/blocklist'
import { executeHardenedRpcCall, isPublicEvmAddress } from '@/lib/rpc'

export type PrefundingGrade = 'Fresh' | 'Received only' | 'Used before' | 'Unverified' | 'Do not use'

export interface PrefundingCheckResult {
  address: string
  chain: string
  grade: PrefundingGrade
  checkedAt: number
  nonce: number
  nativeBalance: string
  hasBytecode: boolean
  isEip7702Delegated: boolean
  historyStatus: 'clean' | 'has_txs' | 'not_verifiable' | 'error'
  firstActivityTime?: number | null
  lastActivityTime?: number | null
  outgoingCount: number
  incomingCount: number
  approvalCount: number
  summaryNote: string
}

const EIP7702_DESIGNATOR_PREFIX = '0xef0100'

export const runSinglePrefundingCheck = async (
  chain: string,
  address: string,
  isUtxo: boolean = false
): Promise<PrefundingCheckResult> => {
  const cleanAddr = address.trim()
  const checkedAt = Date.now()

  // 1. Check Tier 2 blocklist first
  if (isPublicBlockedMnemonic(cleanAddr)) {
    return {
      address: cleanAddr,
      chain,
      grade: 'Do not use',
      checkedAt,
      nonce: 0,
      nativeBalance: '0',
      hasBytecode: false,
      isEip7702Delegated: false,
      historyStatus: 'clean',
      outgoingCount: 0,
      incomingCount: 0,
      approvalCount: 0,
      summaryNote: 'CRITICAL: Address matches known public test mnemonic / dev wallet. Do NOT fund.',
    }
  }

  if (isUtxo) {
    try {
      const res = await fetch(`https://mempool.space/api/address/${cleanAddr}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      const chainStats = data.chain_stats ?? {}
      const mempoolStats = data.mempool_stats ?? {}
      const totalTx = (chainStats.tx_count ?? 0) + (mempoolStats.tx_count ?? 0)
      const funded = (chainStats.funded_txo_sum ?? 0) + (mempoolStats.funded_txo_sum ?? 0)
      const spent = (chainStats.spent_txo_sum ?? 0) + (mempoolStats.spent_txo_sum ?? 0)

      let grade: PrefundingGrade = 'Fresh'
      if (spent > 0) grade = 'Used before'
      else if (funded > 0) grade = 'Received only'

      return {
        address: cleanAddr,
        chain,
        grade,
        checkedAt,
        nonce: 0,
        nativeBalance: `${((funded - spent) / 1e8).toFixed(8)} BTC`,
        hasBytecode: false,
        isEip7702Delegated: false,
        historyStatus: 'clean',
        outgoingCount: spent > 0 ? 1 : 0,
        incomingCount: funded > 0 ? 1 : 0,
        approvalCount: 0,
        summaryNote: grade === 'Fresh' ? 'No UTXO history found on-chain.' : (grade === 'Received only' ? 'Received BTC funds without outgoing spends.' : 'Address has prior outgoing spends.'),
      }
    } catch {
      return {
        address: cleanAddr,
        chain,
        grade: 'Unverified',
        checkedAt,
        nonce: 0,
        nativeBalance: '0',
        hasBytecode: false,
        isEip7702Delegated: false,
        historyStatus: 'not_verifiable',
        outgoingCount: 0,
        incomingCount: 0,
        approvalCount: 0,
        summaryNote: 'UTXO endpoint check failed or rate limited.',
      }
    }
  }

  if (!isPublicEvmAddress(cleanAddr)) {
    return {
      address: cleanAddr,
      chain,
      grade: 'Unverified',
      checkedAt,
      nonce: 0,
      nativeBalance: '0',
      hasBytecode: false,
      isEip7702Delegated: false,
      historyStatus: 'not_verifiable',
      outgoingCount: 0,
      incomingCount: 0,
      approvalCount: 0,
      summaryNote: 'Non-EVM address format; automated EVM prefunding check not supported.',
    }
  }

  try {
    // Parallel RPC checks: Nonce, Code, Balance
    const [nonceRes, codeRes, balanceRes] = await Promise.all([
      executeHardenedRpcCall({ chain, method: 'eth_getTransactionCount', rpcParams: [cleanAddr, 'latest'] }),
      executeHardenedRpcCall({ chain, method: 'eth_getCode', rpcParams: [cleanAddr, 'latest'] }),
      executeHardenedRpcCall({ chain, method: 'eth_getBalance', rpcParams: [cleanAddr, 'latest'] }),
    ])

    const nonce = parseInt(nonceRes.resultHex ?? '0x0', 16)
    const codeHex = (codeRes.resultHex ?? '').toLowerCase()
    const hasBytecode = codeHex.length > 2 && codeHex !== '0x' && !/^0x0+$/.test(codeHex)
    const isEip7702Delegated = codeHex.startsWith(EIP7702_DESIGNATOR_PREFIX)
    const balanceWei = BigInt(balanceRes.resultHex ?? '0x0')
    const balanceFormatted = (Number(balanceWei) / 1e18).toFixed(6)

    // Explorer check
    let historyStatus: 'clean' | 'has_txs' | 'not_verifiable' | 'error' = 'not_verifiable'
    let outgoingCount = 0
    let incomingCount = 0
    let approvalCount = 0
    let firstTime: number | null = null
    let lastTime: number | null = null

    try {
      const expRes = await fetch(`/api/explorer?action=txlist&chain=${chain}&address=${cleanAddr}&page=1&offset=20&sort=asc`)
      if (expRes.ok) {
        const expData = await expRes.json()
        if (expData.source === 'rpc-only' || expData.coverageMode === 'RPC-only') {
          historyStatus = 'not_verifiable'
        } else if (Array.isArray(expData.result)) {
          const txs = expData.result as Array<{ from: string; to: string; timeStamp: string }>
          if (txs.length === 0) {
            historyStatus = 'clean'
          } else {
            historyStatus = 'has_txs'
            for (const t of txs) {
              if (t.from.toLowerCase() === cleanAddr.toLowerCase()) outgoingCount++
              if (t.to && t.to.toLowerCase() === cleanAddr.toLowerCase()) incomingCount++
              const ts = parseInt(t.timeStamp, 10)
              if (!isNaN(ts)) {
                if (firstTime === null || ts < firstTime) firstTime = ts
                if (lastTime === null || ts > lastTime) lastTime = ts
              }
            }
          }
        }
      }
    } catch {}

    let grade: PrefundingGrade = 'Fresh'
    let note = 'Wallet appears completely fresh (0 nonce, 0 balance, no bytecode, no history).'

    if (hasBytecode) {
      grade = isEip7702Delegated ? 'Used before' : 'Do not use'
      note = isEip7702Delegated
        ? 'Account contains EIP-7702 delegation designator.'
        : 'Address is a deployed Smart Contract (contains non-empty bytecode).'
    } else if (nonce > 0 || outgoingCount > 0) {
      grade = 'Used before'
      note = `Address has prior outgoing activity (nonce=${nonce}, outgoing txs=${outgoingCount}).`
    } else if (balanceWei > BigInt(0) || incomingCount > 0) {
      grade = 'Received only'
      note = 'Address has received incoming funds/transfers but has zero outgoing nonce (does not imply key compromise).'
    }

    return {
      address: cleanAddr,
      chain,
      grade,
      checkedAt,
      nonce,
      nativeBalance: balanceFormatted,
      hasBytecode,
      isEip7702Delegated,
      historyStatus,
      firstActivityTime: firstTime,
      lastActivityTime: lastTime,
      outgoingCount,
      incomingCount,
      approvalCount,
      summaryNote: note,
    }
  } catch (err: unknown) {
    return {
      address: cleanAddr,
      chain,
      grade: 'Unverified',
      checkedAt,
      nonce: 0,
      nativeBalance: '0',
      hasBytecode: false,
      isEip7702Delegated: false,
      historyStatus: 'error',
      outgoingCount: 0,
      incomingCount: 0,
      approvalCount: 0,
      summaryNote: `RPC probe failed: ${err instanceof Error ? err.message : 'Unknown network failure'}`,
    }
  }
}
