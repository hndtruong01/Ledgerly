// lib/bulk-save-controller.ts — Abortable Pause/Resume/Cancel controller, adaptive chunk sizing, frame yielding, and 4Hz progress throttling
export interface BulkSaveControlState {
  paused: boolean
  cancelled: boolean
}

export interface BulkSaveController {
  pause: () => void
  resume: () => void
  cancel: () => void
  getState: () => BulkSaveControlState
  waitIfPausedOrCancelled: () => Promise<'continue' | 'cancelled'>
  subscribe: (listener: (state: BulkSaveControlState) => void) => () => void
}

export interface BulkProgressEmitShape {
  processed: number
  total: number
  paused?: boolean
  cancelled?: boolean
}

export const createBulkSaveController = (): BulkSaveController => {
  let paused = false
  let cancelled = false
  let waitResolvers: Array<() => void> = []
  const listeners = new Set<(state: BulkSaveControlState) => void>()

  const getState = (): BulkSaveControlState => ({ paused, cancelled })

  const notify = (): void => {
    const snap = getState()
    for (const fn of listeners) fn(snap)
  }

  const releaseWaiters = (): void => {
    const pending = waitResolvers
    waitResolvers = []
    for (const resolve of pending) resolve()
  }

  const pause = (): void => {
    if (cancelled || paused) return
    paused = true
    notify()
  }

  const resume = (): void => {
    if (cancelled || !paused) return
    paused = false
    notify()
    releaseWaiters()
  }

  const cancel = (): void => {
    if (cancelled) return
    cancelled = true
    paused = false
    notify()
    releaseWaiters()
  }

  const waitIfPausedOrCancelled = async (): Promise<'continue' | 'cancelled'> => {
    if (cancelled) return 'cancelled'
    while (paused && !cancelled) {
      await new Promise<void>((resolve) => {
        waitResolvers.push(resolve)
      })
    }
    return cancelled ? 'cancelled' : 'continue'
  }

  const subscribe = (listener: (state: BulkSaveControlState) => void): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return { pause, resume, cancel, getState, waitIfPausedOrCancelled, subscribe }
}

export const yieldToBrowserFrame = async (): Promise<void> => {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    await new Promise<void>((resolve) => {
      let settled = false
      const done = (): void => {
        if (settled) return
        settled = true
        resolve()
      }
      window.requestAnimationFrame(done)
      window.setTimeout(done, 32)
    })
    return
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })
}

export const computeAdaptiveChunkSize = (
  items: ReadonlyArray<{ type?: string; secretType?: string }>,
  backend: 'mongodb' | 'sheet',
  explicitChunkSize?: number,
): number => {
  if (typeof explicitChunkSize === 'number' && Number.isFinite(explicitChunkSize) && explicitChunkSize > 0) {
    return Math.max(1, Math.min(500, Math.floor(explicitChunkSize)))
  }
  const hasSeed = items.some((it) => it.secretType === 'seed' || it.type === 'seed')
  if (backend === 'sheet') {
    return hasSeed ? 25 : 40
  }
  return hasSeed ? 50 : 100
}

export const createThrottledProgressEmitter = <T extends BulkProgressEmitShape>(
  onProgress?: (progress: T) => void,
  intervalMs: number = 250,
): ((progress: T, force?: boolean) => void) => {
  let lastEmitMs = 0
  return (progress: T, force: boolean = false): void => {
    if (!onProgress) return
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const isTerminal = progress.total === 0 || progress.processed >= progress.total || Boolean(progress.cancelled)
    if (force || isTerminal || lastEmitMs === 0 || now - lastEmitMs >= intervalMs) {
      lastEmitMs = now
      onProgress(progress)
    }
  }
}
