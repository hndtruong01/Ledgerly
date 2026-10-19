// lib/recovery-worker.ts — Web Worker for recovering 1 or 2 missing BIP-39 mnemonic words
import { validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { DEFAULT_DERIVATION_PATH, derive } from '@/lib/derive'

export interface RecoveryStartCommand {
  type: 'start'
  knownWords: string[]
  targetAddress: string
  derivationPath?: string
}

export type RecoveryCommand = RecoveryStartCommand | { type: 'stop' }

export type RecoveryWorkerEvent =
  | {
      type: 'progress'
      tested: number
      total: number
      validChecksums: number
      elapsedMs: number
      ratePerSec: number
    }
  | {
      type: 'found'
      phrase: string
      recoveredWords: Array<{ index: number; word: string }>
      address: string
      tested: number
      elapsedMs: number
    }
  | {
      type: 'finished'
      found: boolean
      tested: number
      elapsedMs: number
    }
  | { type: 'error'; message: string }

export type RecoveryFoundResult = Extract<RecoveryWorkerEvent, { type: 'found' }>
export type RecoveryProgressResult = Extract<RecoveryWorkerEvent, { type: 'progress' }>

let isRunning = false
let loopTimer: ReturnType<typeof setTimeout> | null = null

self.onmessage = (e: MessageEvent<RecoveryCommand>): void => {
  const data = e.data
  if (data.type === 'stop') {
    isRunning = false
    if (loopTimer) clearTimeout(loopTimer)
    return
  }

  if (data.type === 'start') {
    const { knownWords, targetAddress, derivationPath = DEFAULT_DERIVATION_PATH } = data
    const cleanTarget = targetAddress.trim().toLowerCase()
    if (!cleanTarget || !cleanTarget.startsWith('0x') || cleanTarget.length !== 42) {
      self.postMessage({ type: 'error', message: 'Target address must be a valid 42-character 0x EVM address.' })
      return
    }

    const missingIndices = knownWords
      .map((w, idx) => (!w || w.trim() === '?' || w.trim() === '' ? idx : -1))
      .filter((idx) => idx !== -1)

    if (missingIndices.length === 0) {
      try {
        const candidate = knownWords.join(' ')
        const addr = derive(candidate, derivationPath).toLowerCase()
        if (addr === cleanTarget) {
          self.postMessage({
            type: 'found',
            phrase: candidate,
            recoveredWords: [],
            address: addr,
            tested: 1,
            elapsedMs: 1,
          })
        } else {
          self.postMessage({ type: 'finished', found: false, tested: 1, elapsedMs: 1 })
        }
      } catch (err: unknown) {
        self.postMessage({ type: 'error', message: err instanceof Error ? err.message : 'Invalid phrase' })
      }
      return
    }

    if (missingIndices.length > 2) {
      self.postMessage({ type: 'error', message: 'Recovery supports at most 2 missing words.' })
      return
    }

    isRunning = true
    const totalCombinations = missingIndices.length === 1 ? wordlist.length : wordlist.length * wordlist.length
    const startTime = performance.now()
    let testedCount = 0
    let validChecksumCount = 0

    if (missingIndices.length === 1) {
      const idx0 = missingIndices[0]
      const words = [...knownWords]
      for (let i = 0; i < wordlist.length; i += 1) {
        words[idx0] = wordlist[i]
        const candidate = words.join(' ')
        testedCount += 1
        if (validateMnemonic(candidate, wordlist)) {
          validChecksumCount += 1
          try {
            const addr = derive(candidate, derivationPath).toLowerCase()
            if (addr === cleanTarget) {
              const elapsed = performance.now() - startTime
              self.postMessage({
                type: 'found',
                phrase: candidate,
                recoveredWords: [{ index: idx0, word: wordlist[i] }],
                address: addr,
                tested: testedCount,
                elapsedMs: Math.round(elapsed),
              })
              isRunning = false
              return
            }
          } catch {}
        }
      }
      const elapsed = performance.now() - startTime
      self.postMessage({ type: 'finished', found: false, tested: testedCount, elapsedMs: Math.round(elapsed) })
      isRunning = false
      return
    }

    // 2 missing words: process in chunks across outer loop to keep worker cancelable
    const [idx0, idx1] = missingIndices
    const words = [...knownWords]
    let outerIdx = 0
    const CHUNK_OUTER_SIZE = 32 // 32 * 2048 = 65,536 combinations per chunk

    const processNextChunk = (): void => {
      if (!isRunning) return
      const outerLimit = Math.min(outerIdx + CHUNK_OUTER_SIZE, wordlist.length)

      for (let o = outerIdx; o < outerLimit; o += 1) {
        words[idx0] = wordlist[o]
        for (let inner = 0; inner < wordlist.length; inner += 1) {
          words[idx1] = wordlist[inner]
          const candidate = words.join(' ')
          testedCount += 1

          if (validateMnemonic(candidate, wordlist)) {
            validChecksumCount += 1
            try {
              const addr = derive(candidate, derivationPath).toLowerCase()
              if (addr === cleanTarget) {
                const elapsed = performance.now() - startTime
                self.postMessage({
                  type: 'found',
                  phrase: candidate,
                  recoveredWords: [
                    { index: idx0, word: wordlist[o] },
                    { index: idx1, word: wordlist[inner] },
                  ],
                  address: addr,
                  tested: testedCount,
                  elapsedMs: Math.round(elapsed),
                })
                isRunning = false
                return
              }
            } catch {}
          }
        }
      }

      outerIdx = outerLimit
      const elapsed = performance.now() - startTime
      const rate = elapsed > 0 ? Math.round((testedCount / elapsed) * 1000) : 0

      self.postMessage({
        type: 'progress',
        tested: testedCount,
        total: totalCombinations,
        validChecksums: validChecksumCount,
        elapsedMs: Math.round(elapsed),
        ratePerSec: rate,
      })

      if (outerIdx < wordlist.length) {
        loopTimer = setTimeout(processNextChunk, 0)
      } else {
        self.postMessage({ type: 'finished', found: false, tested: testedCount, elapsedMs: Math.round(elapsed) })
        isRunning = false
      }
    }

    processNextChunk()
  }
}
