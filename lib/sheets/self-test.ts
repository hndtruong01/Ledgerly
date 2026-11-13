// lib/sheets/self-test.ts — 9-step end-to-end Sheet self-test using an ephemeral fake wallet (never touches real wallets, always attempts delete)
import { getAddress } from 'viem'
import { isRecord, postSheetStoreAction } from '@/lib/sheets/client'
import { toHoChiMinhDateKey } from '@/lib/sheets/wallets-sync'

export const SELFTEST_MARKER_SECRET = 'SELFTEST-NOT-A-KEY'
export const SELFTEST_RUN_ID = 'selftest'

export interface SheetSelfTestStepResult {
  step: number
  label: string
  status: 'PASS' | 'FAIL'
  durationMs: number
  error?: string
}

export interface SheetSelfTestReport {
  ok: boolean
  steps: SheetSelfTestStepResult[]
  totalDurationMs: number
  testAddress: string
}

const generateSyntheticTestAddress = (): string => {
  const bytes = new Uint8Array(20)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return getAddress(`0x${hex}`)
}

const timedStep = async (
  step: number,
  label: string,
  fn: () => Promise<void>,
): Promise<SheetSelfTestStepResult> => {
  const t0 = performance.now()
  try {
    await fn()
    return { step, label, status: 'PASS', durationMs: Math.max(1, Math.round(performance.now() - t0)) }
  } catch (err: unknown) {
    return {
      step,
      label,
      status: 'FAIL',
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
      error: err instanceof Error ? err.message : 'Step failed',
    }
  }
}

const matchesSyntheticTarget = (item: Record<string, unknown>, walletId: string, address: string): boolean => {
  const itemId = typeof item.walletId === 'string' ? item.walletId : typeof item.id === 'string' ? item.id : ''
  const itemAddr = typeof item.address === 'string' ? item.address : ''
  return itemId.trim().toLowerCase() === walletId.toLowerCase() || itemAddr.trim().toLowerCase() === address.toLowerCase()
}

const checkWalletListedToday = async (dateKey: string, walletId: string, address: string): Promise<void> => {
  const limit = 500
  let offset = 0
  while (true) {
    const res = await postSheetStoreAction('list', { date: dateKey, offset, limit })
    if (!res.ok) throw new Error(res.error ?? `list failed (HTTP ${res.status})`)
    const items = res.raw && Array.isArray(res.raw.items) ? res.raw.items.filter(isRecord) : []
    if (items.some((it) => matchesSyntheticTarget(it, walletId, address))) return
    const total = res.raw && typeof res.raw.total === 'number' ? res.raw.total : items.length
    offset += items.length
    if (items.length < limit || offset >= total) break
  }
  const byRunRes = await postSheetStoreAction('listByRun', { runId: SELFTEST_RUN_ID, date: dateKey, offset: 0, limit: 200 })
  const byRunItems = byRunRes.raw && Array.isArray(byRunRes.raw.items) ? byRunRes.raw.items.filter(isRecord) : []
  if (byRunRes.ok && byRunItems.some((it) => matchesSyntheticTarget(it, walletId, address))) return
  throw new Error('Fake wallet not found in Sheet list results')
}

export const runSheetSelfTest = async (
  onStepUpdate?: (steps: readonly SheetSelfTestStepResult[]) => void,
): Promise<SheetSelfTestReport> => {
  const tStart = performance.now()
  const randSuffix = crypto.getRandomValues(new Uint32Array(1))[0].toString(16)
  const fakeWalletId = `selftest-${Date.now()}-${randSuffix}`
  const fakeAddress = generateSyntheticTestAddress()
  const todayKey = toHoChiMinhDateKey()
  const staleIso = new Date(Date.now() - 48 * 3_600_000).toISOString()

  const steps: SheetSelfTestStepResult[] = []
  const pushStep = (r: SheetSelfTestStepResult): void => {
    steps.push(r)
    onStepUpdate?.([...steps])
  }

  let abortedEarly = false
  const runPreDelete = async (step: number, label: string, fn: () => Promise<void>): Promise<void> => {
    if (abortedEarly) {
      pushStep({ step, label, status: 'FAIL', durationMs: 0, error: 'Skipped after earlier step failure' })
      return
    }
    const res = await timedStep(step, label, fn)
    pushStep(res)
    if (res.status === 'FAIL') abortedEarly = true
  }

  await runPreDelete(1, 'ping', async () => {
    const res = await postSheetStoreAction('ping')
    if (!res.ok) throw new Error(res.error ?? `ping failed (HTTP ${res.status})`)
  })

  await runPreDelete(2, 'Write fake wallet', async () => {
    const res = await postSheetStoreAction('upsertWallets', {
      items: [{
        id: fakeWalletId, walletId: fakeWalletId, label: `SelfTest-${randSuffix}`, chain: 'ethereum', family: 'evm',
        address: fakeAddress, type: 'key', secretType: 'key', secret: SELFTEST_MARKER_SECRET,
        runId: SELFTEST_RUN_ID, source: 'selftest', tracked: false, createdAt: staleIso,
      }],
    })
    if (!res.ok || res.failedCount > 0 || res.succeededCount < 1) {
      throw new Error(res.error ?? res.failures[0]?.error ?? `upsertWallets failed (HTTP ${res.status})`)
    }
  })

  await runPreDelete(3, 'List fake wallet', async () => {
    await checkWalletListedToday(todayKey, fakeWalletId, fakeAddress)
  })

  await runPreDelete(4, 'revealSecretsBatch', async () => {
    const res = await postSheetStoreAction('revealSecretsBatch', { walletIds: [fakeWalletId] })
    if (!res.ok) throw new Error(res.error ?? `revealSecretsBatch failed (HTTP ${res.status})`)
    const items = res.raw && Array.isArray(res.raw.items) ? res.raw.items.filter(isRecord) : []
    const matched = items.find((it) => matchesSyntheticTarget(it, fakeWalletId, fakeAddress))
    const secretVal = matched && typeof matched.secret === 'string' ? matched.secret.trim() : ''
    if (secretVal !== SELFTEST_MARKER_SECRET) {
      throw new Error(matched ? 'Returned secret mismatch' : 'Fake secret missing from Keys tab')
    }
  })

  await runPreDelete(5, 'updateBalances', async () => {
    const res = await postSheetStoreAction('updateBalances', {
      items: [{
        walletId: fakeWalletId, address: fakeAddress, chain: 'ethereum',
        balance: '0', usdt: '0', usdc: '0', symbol: 'ETH', lastCheckedAt: staleIso, checkStatus: 'ok',
      }],
    })
    if (!res.ok || res.failedCount > 0) {
      throw new Error(res.error ?? res.failures[0]?.error ?? `updateBalances failed (HTTP ${res.status})`)
    }
  })

  await runPreDelete(6, 'listForCheck (stale + runId)', async () => {
    const res = await postSheetStoreAction('listForCheck', {
      mode: 'stale', olderThanHours: 24, runId: SELFTEST_RUN_ID, limit: 100,
    })
    if (!res.ok) throw new Error(res.error ?? `listForCheck failed (HTTP ${res.status})`)
    const items = res.raw && Array.isArray(res.raw.items) ? res.raw.items.filter(isRecord) : []
    if (!items.some((it) => matchesSyntheticTarget(it, fakeWalletId, fakeAddress))) {
      throw new Error('Stale fake wallet not returned by listForCheck(mode=stale, runId=selftest)')
    }
  })

  pushStep(await timedStep(7, 'deleteWallets (cleanup)', async () => {
    const res = await postSheetStoreAction('deleteWallets', {
      ids: [fakeWalletId], walletIds: [fakeWalletId], addresses: [fakeAddress],
      items: [{ id: fakeWalletId, walletId: fakeWalletId, address: fakeAddress }],
    })
    if (!res.ok || res.failedCount > 0) {
      throw new Error(res.error ?? res.failures[0]?.error ?? `deleteWallets failed (HTTP ${res.status})`)
    }
  }))

  pushStep(await timedStep(8, 'rollup', async () => {
    const res = await postSheetStoreAction('rollup', { date: todayKey })
    if (!res.ok) throw new Error(res.error ?? `rollup failed (HTTP ${res.status})`)
  }))

  pushStep(await timedStep(9, 'Check Keys has no leftover', async () => {
    const res = await postSheetStoreAction('revealSecretsBatch', { walletIds: [fakeWalletId] })
    if (!res.ok) throw new Error(res.error ?? `revealSecretsBatch verification failed (HTTP ${res.status})`)
    const items = res.raw && Array.isArray(res.raw.items) ? res.raw.items.filter(isRecord) : []
    if (items.some((it) => matchesSyntheticTarget(it, fakeWalletId, fakeAddress))) {
      throw new Error('Leftover secret still present in Keys tab after deleteWallets + rollup')
    }
  }))

  return {
    ok: steps.every((s) => s.status === 'PASS'),
    steps,
    totalDurationMs: Math.max(1, Math.round(performance.now() - tStart)),
    testAddress: fakeAddress,
  }
}
