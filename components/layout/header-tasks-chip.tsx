// components/layout/header-tasks-chip.tsx — Global header "Tasks" chip, keyboard-safe mobile panel (Pause/Resume/Cancel/Check now), completion toast, and reload resume prompt
'use client'

import { useEffect, useRef, useState } from 'react'
import { Activity, CheckCircle2, FastForward, Pause, Play, RotateCcw, X, XCircle } from 'lucide-react'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { formatTasksChipLabel, isTaskActiveStatus } from '@/lib/tasks/task-manager-helpers'
import { bindTaskVisibilityListener, useBackgroundTaskStore } from '@/store/background-tasks'

export const HeaderTasksChip = (): React.ReactElement => {
  const tasks = useBackgroundTaskStore((s) => s.tasks)
  const pausedByVisibility = useBackgroundTaskStore((s) => s.pausedByVisibility)
  const reloadPromptTasks = useBackgroundTaskStore((s) => s.reloadPromptTasks)
  const completionToast = useBackgroundTaskStore((s) => s.completionToast)
  const pauseTask = useBackgroundTaskStore((s) => s.pauseTask)
  const resumeTask = useBackgroundTaskStore((s) => s.resumeTask)
  const cancelTask = useBackgroundTaskStore((s) => s.cancelTask)
  const checkNowTask = useBackgroundTaskStore((s) => s.checkNowTask)
  const clearFinishedTasks = useBackgroundTaskStore((s) => s.clearFinishedTasks)
  const hydrateReloadTasks = useBackgroundTaskStore((s) => s.hydrateReloadTasks)
  const acceptReloadTask = useBackgroundTaskStore((s) => s.acceptReloadTask)
  const dismissReloadPrompt = useBackgroundTaskStore((s) => s.dismissReloadPrompt)
  const clearCompletionToast = useBackgroundTaskStore((s) => s.clearCompletionToast)

  const [open, setOpen] = useState<boolean>(false)
  const chipRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    void hydrateReloadTasks()
    return bindTaskVisibilityListener()
  }, [hydrateReloadTasks])

  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [panelRef], anchorRefs: [chipRef] })

  const activeCount = tasks.filter((t) => isTaskActiveStatus(t.status)).length
  const hasFinished = tasks.some((t) => !isTaskActiveStatus(t.status))
  const chipLabel = formatTasksChipLabel({ tasks, reloadCount: reloadPromptTasks.length, pausedByVisibility })

  return (
    <>
      <div className="relative shrink-0">
        <button
          ref={chipRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Background tasks"
          className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
            activeCount > 0 || reloadPromptTasks.length > 0
              ? 'bg-sky-950/70 border-sky-500/50 text-sky-200 hover:bg-sky-900/70'
              : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Activity className={`w-3.5 h-3.5 shrink-0 ${activeCount > 0 && !pausedByVisibility ? 'text-sky-400 animate-pulse' : 'text-slate-400'}`} />
          <span>{chipLabel}</span>
        </button>

        {open && (
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Background tasks panel"
            className="wallets-popover-enter fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-[400px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto z-50 rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-slate-100">Background Tasks</span>
                {pausedByVisibility && <span className="px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-500/40 text-[10px]">Tab hidden</span>}
              </div>
              <div className="flex items-center gap-1.5">
                {hasFinished && (
                  <button type="button" onClick={clearFinishedTasks} className="min-h-[44px] sm:min-h-7 px-2 rounded border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer">
                    Clear done
                  </button>
                )}
                <button type="button" onClick={() => setOpen(false)} aria-label="Close tasks panel" className="min-h-[44px] min-w-[44px] sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {tasks.length === 0 ? (
              <p className="text-slate-400 py-3 text-center">No active or recent background RPC tasks.</p>
            ) : (
              <div className="space-y-2.5">
                {tasks.map((task) => {
                  const active = isTaskActiveStatus(task.status)
                  return (
                    <div key={task.id} className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-100 truncate">{task.label}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono uppercase text-slate-300">{task.status}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                        <span>{task.checked}/{task.total} checked{task.type === 'wallet-balance-check' ? ` · ${task.funded} funded · ${task.errors} err` : ''}</span>
                        {active && task.nextBatchInSec > 0 && <span className="text-amber-300">Next batch in {task.nextBatchInSec}s</span>}
                        {task.status === 'error' && task.errorMessage && <span className="text-rose-300 truncate">{task.errorMessage}</span>}
                      </div>
                      {active && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1">
                          {task.status === 'paused' ? (
                            <button type="button" onClick={() => resumeTask(task.id)} className="min-h-[44px] sm:min-h-8 inline-flex items-center justify-center gap-1 rounded border border-emerald-600/60 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60 cursor-pointer">
                              <Play className="w-3.5 h-3.5" /><span>Resume</span>
                            </button>
                          ) : (
                            <button type="button" onClick={() => pauseTask(task.id)} className="min-h-[44px] sm:min-h-8 inline-flex items-center justify-center gap-1 rounded border border-amber-600/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60 cursor-pointer">
                              <Pause className="w-3.5 h-3.5" /><span>Pause</span>
                            </button>
                          )}
                          <button type="button" onClick={() => checkNowTask(task.id)} className="min-h-[44px] sm:min-h-8 inline-flex items-center justify-center gap-1 rounded border border-sky-600/60 bg-sky-950/60 text-sky-200 hover:bg-sky-900/60 cursor-pointer">
                            <FastForward className="w-3.5 h-3.5" /><span>Check now</span>
                          </button>
                          <button type="button" onClick={() => void cancelTask(task.id)} className="min-h-[44px] sm:min-h-8 inline-flex items-center justify-center gap-1 rounded border border-rose-600/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60 cursor-pointer">
                            <XCircle className="w-3.5 h-3.5" /><span>Cancel</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {reloadPromptTasks.length > 0 && (
        <div role="status" className="fixed bottom-16 sm:bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:w-[400px] z-50 rounded-xl border border-amber-500/50 bg-slate-900/95 p-3 shadow-2xl space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-200 inline-flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              Resume pending task after reload ({reloadPromptTasks[0].label} · {reloadPromptTasks[0].pendingItems.length} left)
            </span>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => void dismissReloadPrompt(reloadPromptTasks[0].id)} className="min-h-[44px] sm:min-h-8 px-3 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer">Dismiss</button>
            <button type="button" onClick={() => void acceptReloadTask(reloadPromptTasks[0].id)} className="min-h-[44px] sm:min-h-8 px-3.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 cursor-pointer">Resume</button>
          </div>
        </div>
      )}

      {completionToast && (
        <div role="status" className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-50 rounded-lg border border-emerald-500/50 bg-slate-900/95 px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-3 text-xs text-emerald-200">
          <span className="inline-flex items-center gap-2 min-w-0 truncate"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span className="truncate">{completionToast}</span></span>
          <button type="button" onClick={clearCompletionToast} aria-label="Dismiss task notification" className="min-h-[44px] min-w-[44px] sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>
      )}
    </>
  )
}
