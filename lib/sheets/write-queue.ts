// lib/sheets/write-queue.ts — Single-in-flight Sheet write queue with state subscription for header indicators and post-run saves

export interface SheetWriteQueueSnapshot {
  inFlight: boolean
  queuedJobs: number
  queuedItems: number
  processedItems: number
  totalItems: number
  lastError: string | null
}

let queueTail: Promise<void> = Promise.resolve()
let snapshot: SheetWriteQueueSnapshot = {
  inFlight: false,
  queuedJobs: 0,
  queuedItems: 0,
  processedItems: 0,
  totalItems: 0,
  lastError: null,
}

const listeners = new Set<() => void>()

const emitSnapshot = (): void => {
  for (const fn of listeners) fn()
}

export const getSheetWriteQueueSnapshot = (): SheetWriteQueueSnapshot => ({ ...snapshot })

export const subscribeSheetWriteQueue = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const updateSheetWriteQueueItemProgress = (processedDelta: number): void => {
  if (processedDelta <= 0) return
  snapshot = {
    ...snapshot,
    processedItems: Math.min(snapshot.totalItems, snapshot.processedItems + processedDelta),
  }
  emitSnapshot()
}

export const enqueueSheetWrite = <T>(
  itemCount: number,
  task: () => Promise<T>,
): Promise<T> => {
  const safeCount = Math.max(0, Math.floor(itemCount))
  snapshot = {
    ...snapshot,
    queuedJobs: snapshot.queuedJobs + 1,
    queuedItems: snapshot.queuedItems + safeCount,
    totalItems: snapshot.totalItems + safeCount,
  }
  emitSnapshot()

  const runTask = async (): Promise<T> => {
    snapshot = {
      ...snapshot,
      inFlight: true,
      queuedJobs: Math.max(0, snapshot.queuedJobs - 1),
      queuedItems: Math.max(0, snapshot.queuedItems - safeCount),
      lastError: null,
    }
    emitSnapshot()
    try {
      return await task()
    } catch (err: unknown) {
      snapshot = {
        ...snapshot,
        lastError: err instanceof Error ? err.message : 'Sheet write failed',
      }
      throw err
    } finally {
      const hasMore = snapshot.queuedJobs > 0
      snapshot = {
        ...snapshot,
        inFlight: hasMore,
        ...(hasMore ? {} : { processedItems: 0, totalItems: 0 }),
      }
      emitSnapshot()
    }
  }

  const nextPromise = queueTail.then(runTask, runTask)
  queueTail = nextPromise.then(
    () => undefined,
    () => undefined,
  )
  return nextPromise
}
