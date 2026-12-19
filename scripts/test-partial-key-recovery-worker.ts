// scripts/test-partial-key-recovery-worker.ts — Equivalence and worker pool test for Partial Key Recovery
import assert from 'node:assert/strict'
import { privateKeyToAddress } from 'viem/accounts'
import {
  clearRecoveryWorkerLog,
  createRecoveryLogState,
  createRecoveryShards,
  indexToPrivateKey,
  parseKeyTemplate,
  privateKeyToIndex,
  pushRecoveryShardProgress,
  recordRecoveryLogMatch,
  resetRecoveryLogForRun,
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
    onMatch: (_shardIdx, key, addr) => {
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

  // Case 3: Byte-granularity equivalence test over a small space (2 blank bytes = 65,536 keys)
  const byteTargetKey: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef01234567c3a9ef10'
  const byteTargetAddr = privateKeyToAddress(byteTargetKey).toLowerCase()
  const byteTemplate = '0123456789abcdef0123456789abcdef0123456789abcdef01234567????ef10'
  const parsedByte = parseKeyTemplate(byteTemplate, 'byte')
  assert.equal(parsedByte.isValid, true)
  assert.equal(parsedByte.blankCount, 2)
  assert.equal(parsedByte.totalCombinations, BigInt(256) ** BigInt(2))
  assert.equal(parsedByte.slots.every((s) => s.charLength === 2 && s.radix === 256), true)

  const byteShards = createRecoveryShards(parsedByte.totalCombinations, 4)
  let byteMatchedKey = ''
  let byteMatchedAddr = ''
  let byteMatchedIndex = ''
  let byteCompleted = 0

  await new Promise<void>((resolve) => {
    for (const shard of byteShards) {
      runPartialKeyRecoverySearch(
        { template: byteTemplate, granularity: 'byte', shard, startOffset: shard.startIndex, targetAddress: byteTargetAddr },
        (msg) => {
          if (msg.type === 'match') {
            byteMatchedKey = msg.foundKey
            byteMatchedAddr = msg.derivedAddress
            byteMatchedIndex = msg.index
          } else if (msg.type === 'finished') {
            byteCompleted += 1
            if (byteCompleted === byteShards.length) resolve()
          }
        },
      )
    }
  })

  assert.equal(`0x${byteMatchedKey}`, byteTargetKey)
  assert.equal(byteMatchedAddr, byteTargetAddr)
  assert.equal(byteMatchedIndex, String(0xc3 * 256 + 0xa9))
  console.log(`PASS case 3: Byte-granularity equivalence test found planted key at byte index ${byteMatchedIndex} matching ${byteTargetAddr}`)

  // Case 4: Non-adjacent scattered blank pattern across 5 shards confirms zero duplicates & worker match
  const scatteredTemplate = '0_23456789abcdef01?3456789abcdef012345?789abcdef0123456789abc_ef'
  const parsedScattered = parseKeyTemplate(scatteredTemplate, 'nibble')
  assert.equal(parsedScattered.isValid, true)
  assert.deepEqual(parsedScattered.slots.map((s) => s.charOffset), [1, 18, 38, 61])
  assert.equal(parsedScattered.totalCombinations, BigInt(16) ** BigInt(4))

  const scatteredShards = createRecoveryShards(parsedScattered.totalCombinations, 5)
  assert.equal(scatteredShards.length, 5)
  const seenKeys = new Set<string>()
  const seenIndices = new Set<bigint>()

  for (const shard of scatteredShards) {
    for (let idx = shard.startIndex; idx < shard.endIndex; idx += BigInt(1)) {
      const candidate = indexToPrivateKey(idx, parsedScattered)
      assert.equal(seenKeys.has(candidate), false, `Duplicate candidate '${candidate}' at index ${idx}`)
      seenKeys.add(candidate)
      const roundTrip = privateKeyToIndex(candidate, parsedScattered)
      assert.equal(roundTrip, idx)
      assert.equal(seenIndices.has(roundTrip), false)
      seenIndices.add(roundTrip)
    }
  }
  assert.equal(seenKeys.size, Number(parsedScattered.totalCombinations))

  const scatteredKey: `0x${string}` = '0x0d23456789abcdef01b3456789abcdef0123457789abcdef0123456789abcaef'
  const scatteredAddr = privateKeyToAddress(scatteredKey).toLowerCase()
  let scatteredMatched = ''
  let scatteredFinished = 0

  await new Promise<void>((resolve) => {
    for (const shard of scatteredShards) {
      runPartialKeyRecoverySearch(
        { template: scatteredTemplate, granularity: 'nibble', shard, startOffset: shard.startIndex, targetAddress: scatteredAddr },
        (msg) => {
          if (msg.type === 'match') scatteredMatched = msg.foundKey
          if (msg.type === 'finished') {
            scatteredFinished += 1
            if (scatteredFinished === scatteredShards.length) resolve()
          }
        },
      )
    }
  })

  assert.equal(`0x${scatteredMatched}`, scatteredKey)
  console.log(`PASS case 4: Non-adjacent scattered blank pattern enumerated ${seenKeys.size} unique keys across ${scatteredShards.length} shards with zero duplicates and matched ${scatteredAddr}`)

  // Case 5: Multi-address own-vault scan & zero-secret 20-event worker log ring buffer
  const multiKey1: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab0001'
  const multiKey2: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab8001'
  const multiAddr1 = privateKeyToAddress(multiKey1).toLowerCase()
  const multiAddr2 = privateKeyToAddress(multiKey2).toLowerCase()
  const logState = createRecoveryLogState(shards, parsed.totalCombinations)
  resetRecoveryLogForRun(logState, shards, parsed.totalCombinations)

  const multiFound: string[] = []
  let multiFinished = 0
  await new Promise<void>((resolve) => {
    for (const shard of shards) {
      runPartialKeyRecoverySearch(
        { template, granularity: 'nibble', shard, startOffset: shard.startIndex, matchAddresses: [multiAddr1, multiAddr2] },
        (msg) => {
          if (msg.type === 'progress') {
            pushRecoveryShardProgress(logState, msg.shardIndex, msg.testedCount, BigInt(msg.currentOffset), msg.ratePerSec, {
              totalTested: msg.testedCount, keysPerSec: msg.ratePerSec, elapsedMs: msg.elapsedMs, etaSeconds: 0,
            }, msg.latestSample)
          } else if (msg.type === 'match') {
            multiFound.push(msg.derivedAddress)
            recordRecoveryLogMatch(logState, { id: `m-${msg.index}`, address: msg.derivedAddress, shardIndex: msg.shardIndex, index: msg.index, saveState: 'not-saved' }, true)
          } else if (msg.type === 'finished') {
            multiFinished += 1
            if (multiFinished === shards.length) resolve()
          }
        },
      )
    }
  })

  assert.equal(multiFound.includes(multiAddr1), true)
  assert.equal(multiFound.includes(multiAddr2), true)
  const serializedSnap = JSON.stringify(logState.lastSnapshot, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))
  assert.equal(serializedSnap.includes('89ab0001'), false)
  assert.equal(serializedSnap.includes('89ab8001'), false)
  clearRecoveryWorkerLog(logState)
  assert.equal(logState.lastSnapshot.recentMatches.length, 0)
  console.log('PASS case 5: Own-vault multi-match completed all shards and worker log retained zero private keys')

  // Case 6: Pollard's Kangaroo O(sqrt(W)) accelerated solver test
  const { secp256k1 } = await import('@noble/curves/secp256k1')
  const { createKangarooSession } = await import('../lib/partial-key-recovery/kangaroo-coordinator')
  const { startKangarooWalker } = await import('../lib/partial-key-recovery/kangaroo-walker')
  const { findContiguousBlankRange, parseSecp256k1PublicKey } = await import('../lib/partial-key-recovery')

  const kPlantedKey: `0x${string}` = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab57c2'
  const kPlantedAddr = privateKeyToAddress(kPlantedKey).toLowerCase()
  const kPoint = secp256k1.ProjectivePoint.fromPrivateKey(BigInt(kPlantedKey))
  const kPubKeyHex = kPoint.toHex(false)

  const parsedPub = parseSecp256k1PublicKey(kPubKeyHex)
  assert.equal(parsedPub.x, kPoint.toAffine().x)
  assert.equal(parsedPub.y, kPoint.toAffine().y)
  assert.equal(parsedPub.evmAddress, kPlantedAddr)

  const parsedComp = parseSecp256k1PublicKey(kPoint.toHex(true))
  assert.equal(parsedComp.x, kPoint.toAffine().x)
  assert.equal(parsedComp.y, kPoint.toAffine().y)
  assert.equal(parsedComp.evmAddress, kPlantedAddr)

  const kTemplate = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____'
  const kParsedTemplate = parseKeyTemplate(kTemplate, 'nibble')
  const kRange = findContiguousBlankRange(kParsedTemplate)
  assert.equal(kRange.isContiguous, true)
  assert.equal(kRange.charLength, 4)
  assert.equal(kRange.totalCombinations, BigInt(65536))

  let kFoundKey = ''
  let kFoundAddr = ''
  let kTotalJumps = 0
  let kResolved = false

  const kSession = createKangarooSession({
    targetPublicKey: kPubKeyHex,
    range: kRange,
    workerCount: 2,
    onProgress: (jumps) => { kTotalJumps = jumps },
    onMatch: (foundKey, derivedAddress) => {
      kFoundKey = foundKey
      kFoundAddr = derivedAddress
    },
    onFinished: () => {},
  })

  const cmds = kSession.getCommands()
  assert.equal(cmds.length, 2)

  const walkers = cmds.map((cmd, i) =>
    startKangarooWalker(
      cmd,
      (dp) => {
        const resolved = kSession.handleWorkerMessage(i, dp)
        if (resolved) {
          kResolved = true
          walkers.forEach((w) => w.stop())
        }
      },
      (p) => {
        kSession.handleWorkerMessage(i, p)
      },
    ),
  )

  await new Promise<void>((resolve) => {
    const interval = setInterval(() => {
      if (kResolved || kTotalJumps > 100000) {
        clearInterval(interval)
        walkers.forEach((w) => w.stop())
        resolve()
      }
    }, 10)
    setTimeout(() => {
      clearInterval(interval)
      walkers.forEach((w) => w.stop())
      resolve()
    }, 4000)
  })

  assert.equal(kResolved, true)
  assert.equal(kFoundKey.toLowerCase(), kPlantedKey.toLowerCase().replace('0x', ''))
  assert.equal(kFoundAddr.toLowerCase(), kPlantedAddr.toLowerCase())
  assert.ok(kTotalJumps < 20000, `Expected O(sqrt(W)) jumps, got ${kTotalJumps}`)
  console.log(`PASS case 6: Pollard's Kangaroo solver recovered planted key '${kFoundKey}' in only ${kTotalJumps} jumps (vs 65,536 linear)`)
}

void run()
