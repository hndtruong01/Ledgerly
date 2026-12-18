// lib/partial-key-recovery/worker-runner.ts — Core batched-affine worker search loop for tests and fallback execution
import { createTemplateBatchStepper } from './batch-stepper'
import { parseKeyTemplate } from './key-template'
import type {
  PartialKeyRecoveryLogSample,
  PartialKeyRecoveryWorkerMessage,
  PartialKeyRecoveryWorkerStartPayload,
} from './worker-types'

const BATCH_SIZE = 2048
const PROGRESS_CADENCE_MS = 250

export const runPartialKeyRecoverySearch = (
  payload: PartialKeyRecoveryWorkerStartPayload,
  postMessageFn: (msg: PartialKeyRecoveryWorkerMessage) => void,
): void => {
  const parsed = parseKeyTemplate(payload.template, payload.granularity)
  if (!parsed.isValid) {
    postMessageFn({ type: 'error', message: parsed.error ?? 'Invalid template' })
    return
  }

  const { shard, startOffset, targetAddress, matchAddresses } = payload
  const normalizedTarget = targetAddress ? targetAddress.trim().toLowerCase() : undefined
  const stepper = createTemplateBatchStepper(parsed, normalizedTarget, matchAddresses)

  let currentOffset = startOffset >= shard.startIndex && startOffset <= shard.endIndex ? startOffset : shard.startIndex
  let testedCount = 0
  const startTime = Date.now()
  let lastProgressTime = startTime
  let latestSample: PartialKeyRecoveryLogSample | null = null

  const reportProgress = (): void => {
    const now = Date.now()
    const elapsedMs = Math.max(1, now - startTime)
    const ratePerSec = Math.round((testedCount * 1000) / elapsedMs)
    const sampleToSend = latestSample
    latestSample = null
    postMessageFn({
      type: 'progress',
      shardIndex: shard.shardIndex,
      testedCount,
      currentOffset: currentOffset.toString(),
      elapsedMs,
      ratePerSec,
      ...(sampleToSend ? { latestSample: sampleToSend } : {}),
    })
    lastProgressTime = now
  }

  while (currentOffset < shard.endIndex) {
    let emittedStopMatch = false
    const res = stepper.stepSlice(currentOffset, shard.endIndex, BATCH_SIZE, (hit) => {
      testedCount += 1
      emittedStopMatch = Boolean(normalizedTarget)
      postMessageFn({
        type: 'match',
        shardIndex: shard.shardIndex,
        foundKey: hit.privateKey,
        derivedAddress: hit.address,
        index: hit.index.toString(),
        testedCount,
      })
    })

    const uncounted = res.stepsDone - (emittedStopMatch ? 1 : 0)
    if (uncounted > 0) testedCount += uncounted
    currentOffset = res.nextOffset
    if (res.latestAddress && res.latestIndex !== null) {
      latestSample = { address: res.latestAddress, offset: res.latestIndex.toString(), timeMs: Date.now() }
    }

    if (res.stoppedOnTarget) {
      reportProgress()
      postMessageFn({
        type: 'finished',
        shardIndex: shard.shardIndex,
        testedCount,
        finalOffset: currentOffset.toString(),
        found: true,
      })
      return
    }

    if (Date.now() - lastProgressTime >= PROGRESS_CADENCE_MS) {
      reportProgress()
    }
  }

  reportProgress()
  postMessageFn({
    type: 'finished',
    shardIndex: shard.shardIndex,
    testedCount,
    finalOffset: currentOffset.toString(),
    found: false,
  })
}
