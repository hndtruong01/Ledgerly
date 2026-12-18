// scripts/test-partial-key-recovery-worker.ts — Equivalence and worker pool test for Partial Key Recovery
import assert from 'node:assert/strict'
import { privateKeyToAddress } from 'viem/accounts'
import {
  createRecoveryShards,
  indexToPrivateKey,
  parseKeyTemplate,
  runPartialKeyRecoverySearch,
  startPartialKeyRecoveryPool,
  type PartialKeyRecoveryWorkerMessage,
} from '../lib/partial-key-recovery'

const run = async (): Promise<void> => {
  // Case 1: Equivalence test — full enumeration over a small blank set finds a known planted answer
  const targetPrivKey = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  const targetAddr = privateKeyToAddress(targetPrivKey as `0x${string}`).toLowerCase()

  // Plant blanks on the last 4 nibbles (16 combinations)
  const template = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'
  const parsed = parseKeyTemplate(template, 'nibble')
  assert.equal(parsed.isValid, true)
  assert.equal(parsed.totalCombinations, BigInt(16) ** BigInt(4)) // 65536 combinations

  let matchedKey = ''
  let matchedAddr = ''
  let matchedIndex = ''

  const shards = createRecoveryShards(parsed.totalCombinations, 4)
  assert.equal(shards.length, 4)

  let completedShards = 0
  const messages: PartialKeyRecoveryWorkerMessage[] = []

  await new Promise<void>((resolve) => {
    for (const shard of shards) {
      runPartialKeyRecoverySearch(
        {
          template,
          granularity: 'nibble',
          shard,
          startOffset: shard.startIndex,
          targetAddress: targetAddr,
        },
        (msg) => {
          messages.push(msg)
          if (msg.type === 'match') {
            matchedKey = msg.foundKey
            matchedAddr = msg.derivedAddress
            matchedIndex = msg.index
          } else if (msg.type === 'finished') {
            completedShards += 1
            if (completedShards === shards.length) {
              resolve()
            }
          }
        },
      )
    }
  })

  const normalizedMatchedKey = matchedKey.startsWith('0x') ? matchedKey : `0x${matchedKey}`
  assert.equal(normalizedMatchedKey, targetPrivKey)
  assert.equal(matchedAddr, targetAddr)
  assert.ok(messages.some((m) => m.type === 'progress'))
  console.log(`PASS case 1: Equivalence test found planted key '${matchedKey}' at index ${matchedIndex} matching address ${targetAddr}`)

  // Case 2: Pool orchestrator test with target matching and shard progress batching
  let poolMatchCalled = false
  let poolFinishedCalled = false

  const handle = startPartialKeyRecoveryPool({
    template,
    granularity: 'nibble',
    workerCount: 2,
    targetAddress: targetAddr,
    onMatch: (shardIdx, key, addr) => {
      poolMatchCalled = true
      const normKey = key.startsWith('0x') ? key : `0x${key}`
      assert.equal(normKey, targetPrivKey)
      assert.equal(addr, targetAddr)
    },
    onFinished: (found) => {
      poolFinishedCalled = true
      assert.equal(found, true)
    },
  })

  // Wait for async worker search pool
  await new Promise<void>((resolve) => {
    const check = setInterval(() => {
      if (poolMatchCalled && poolFinishedCalled) {
        clearInterval(check)
        resolve()
      }
    }, 20)
    setTimeout(() => {
      clearInterval(check)
      resolve()
    }, 2000)
  })

  assert.equal(poolMatchCalled, true)
  assert.equal(poolFinishedCalled, true)
  handle.stop()
  console.log('PASS case 2: Worker pool successfully coordinated shards, matched target, and invoked secure callbacks')
}

void run()
