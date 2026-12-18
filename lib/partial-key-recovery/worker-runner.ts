// lib/partial-key-recovery/worker-runner.ts — Core worker search loop mapping shard indices to keys and deriving addresses
import { privateKeyToAddress } from 'viem/accounts'
import { indexToFillIn, materializePrivateKey } from './enumerator'
import { parseKeyTemplate } from './key-template'
import type { PartialKeyRecoveryWorkerStartPayload, PartialKeyRecoveryWorkerMessage } from './worker-types'

const BATCH_SIZE = 250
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

  const { shard, startOffset, targetAddress } = payload
  const normalizedTarget = targetAddress ? targetAddress.trim().toLowerCase() : undefined

  let currentOffset = startOffset >= shard.startIndex && startOffset <= shard.endIndex ? startOffset : shard.startIndex
  let testedCount = 0
  let lastProgressTime = Date.now()
  let startTime = lastProgressTime

  const reportProgress = (): void => {
    const now = Date.now()
    const elapsedMs = Math.max(1, now - startTime)
    const ratePerSec = Math.round((testedCount * 1000) / elapsedMs)
    postMessageFn({
      type: 'progress',
      shardIndex: shard.shardIndex,
      testedCount,
      currentOffset: currentOffset.toString(),
      elapsedMs,
      ratePerSec,
    })
    lastProgressTime = now
  }

  while (currentOffset < shard.endIndex) {
    const batchLimit = currentOffset + BigInt(BATCH_SIZE) > shard.endIndex ? shard.endIndex : currentOffset + BigInt(BATCH_SIZE)

    while (currentOffset < batchLimit) {
      const fillIn = indexToFillIn(currentOffset, parsed.slots)
      const privKey = materializePrivateKey(parsed.normalizedTemplate, parsed.slots, fillIn)
      const cleanHex = privKey.startsWith('0x') ? privKey.slice(2) : privKey
      const privKeyHex: `0x${string}` = `0x${cleanHex}`
      const derivedAddr = privateKeyToAddress(privKeyHex).toLowerCase()

      testedCount += 1
      currentOffset += BigInt(1)

      if (normalizedTarget && derivedAddr === normalizedTarget) {
        postMessageFn({
          type: 'match',
          shardIndex: shard.shardIndex,
          foundKey: privKey,
          derivedAddress: derivedAddr,
          index: (currentOffset - BigInt(1)).toString(),
          testedCount,
        })
        postMessageFn({
          type: 'finished',
          shardIndex: shard.shardIndex,
          testedCount,
          finalOffset: currentOffset.toString(),
          found: true,
        })
        return
      }
    }

    const now = Date.now()
    if (now - lastProgressTime >= PROGRESS_CADENCE_MS) {
      reportProgress()
    }
  }

  postMessageFn({
    type: 'finished',
    shardIndex: shard.shardIndex,
    testedCount,
    finalOffset: currentOffset.toString(),
    found: false,
  })
}
