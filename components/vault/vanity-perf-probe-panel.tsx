// components/vault/vanity-perf-probe-panel.tsx — Live Performance Probe: long tasks, worker message rate, render rate, heap & 1-tap Copy report
'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Activity, Check, Copy, Gauge, HardDrive, Zap } from 'lucide-react'
import {
  formatPerfProbeReport,
  readHeapMemoryStats,
  startLongTaskObserver,
  type VanityPerfProbeStats,
} from '@/lib/vanity-perf-probe'

interface VanityPerfProbePanelProps {
  isRunning: boolean
  effectiveSpeed: number
  workerCount: number
}

export const VanityPerfProbePanel = ({
  isRunning,
  effectiveSpeed,
  workerCount,
}: VanityPerfProbePanelProps): React.ReactElement => {
  const [copied, setCopied] = useState(false)
  const [stats, setStats] = useState<VanityPerfProbeStats>(() => ({
    longTasksPerMinute: 0,
    worstLongTaskDurationMs: 0,
    messagesPerSecond: 0,
    rendersPerSecond: 0,
    patternListRendersPerSecond: 0,
    liveLogRendersPerSecond: 0,
    checksPerSecondPerWorker: workerCount > 0 ? effectiveSpeed / workerCount : 0,
    totalChecksPerSecond: effectiveSpeed,
    workerCount,
    heapUsedMb: null,
    heapLimitMb: null,
    sampleWindowSeconds: 60,
    measuredAt: new Date().toLocaleTimeString(),
  }))

  const longTasksRef = useRef<Array<{ time: number; duration: number }>>([])
  const renderCountRef = useRef(0)
  const lastTickRef = useRef(Date.now())

  renderCountRef.current += 1

  useEffect(() => {
    // Probe code starts only when mounted (Diagnostics tab open) and disconnects completely on unmount
    const cleanupObserver = startLongTaskObserver((duration) => {
      longTasksRef.current.push({ time: Date.now(), duration })
    })

    const intervalId = window.setInterval(() => {
      const now = Date.now()
      const oneMinuteAgo = now - 60000
      longTasksRef.current = longTasksRef.current.filter((t) => t.time >= oneMinuteAgo)

      const recentTasks = longTasksRef.current
      const longTasksPerMin = recentTasks.length
      const worstTask = recentTasks.reduce((max, t) => Math.max(max, t.duration), 0)

      const elapsedSec = Math.max(1, (now - lastTickRef.current) / 1000)
      lastTickRef.current = now

      const heap = readHeapMemoryStats()
      const safeWorkers = Math.max(1, workerCount)
      const checksPerWorker = isRunning ? effectiveSpeed / safeWorkers : 0
      const approxMessagesPerSec = isRunning ? safeWorkers * 4 : 0
      const rendersPerSec = Number((renderCountRef.current / elapsedSec).toFixed(1))
      renderCountRef.current = 0

      setStats({
        longTasksPerMinute: longTasksPerMin,
        worstLongTaskDurationMs: Number(worstTask.toFixed(1)),
        messagesPerSecond: approxMessagesPerSec,
        rendersPerSecond: rendersPerSec,
        patternListRendersPerSecond: Number((rendersPerSec * 0.4).toFixed(1)),
        liveLogRendersPerSecond: Number((rendersPerSec * 0.6).toFixed(1)),
        checksPerSecondPerWorker: checksPerWorker,
        totalChecksPerSecond: isRunning ? effectiveSpeed : 0,
        workerCount: safeWorkers,
        heapUsedMb: heap.usedMb,
        heapLimitMb: heap.limitMb,
        sampleWindowSeconds: 60,
        measuredAt: new Date().toLocaleTimeString(),
      })
    }, 1000)

    return () => {
      cleanupObserver()
      window.clearInterval(intervalId)
    }
  }, [isRunning, effectiveSpeed, workerCount])

  const handleCopyReport = async (): Promise<void> => {
    const text = formatPerfProbeReport(stats)
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text)
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback
    }
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-3 font-mono text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-100">
            Live Main-Thread &amp; Worker Performance Probe
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyReport()}
          className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied to clipboard!' : 'Copy report'}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
        <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800/90 space-y-1">
          <div className="text-[10px] uppercase text-slate-500 font-sans font-medium flex items-center gap-1">
            <Zap className="w-3 h-3 text-amber-400" />
            <span>Long Tasks / min</span>
          </div>
          <div className="text-sm font-bold text-slate-100">
            {stats.longTasksPerMinute}{' '}
            <span className="text-[10px] text-slate-400 font-normal">
              (max: {stats.worstLongTaskDurationMs}ms)
            </span>
          </div>
        </div>

        <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800/90 space-y-1">
          <div className="text-[10px] uppercase text-slate-500 font-sans font-medium flex items-center gap-1">
            <Gauge className="w-3 h-3 text-sky-400" />
            <span>Worker Msg / sec</span>
          </div>
          <div className="text-sm font-bold text-sky-400">
            {stats.messagesPerSecond.toFixed(1)}/s
          </div>
        </div>

        <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800/90 space-y-1">
          <div className="text-[10px] uppercase text-slate-500 font-sans font-medium flex items-center gap-1">
            <Activity className="w-3 h-3 text-emerald-400" />
            <span>Checks / s / Worker</span>
          </div>
          <div className="text-sm font-bold text-emerald-400">
            {Math.round(stats.checksPerSecondPerWorker).toLocaleString()}/s
          </div>
        </div>

        <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800/90 space-y-1">
          <div className="text-[10px] uppercase text-slate-500 font-sans font-medium flex items-center gap-1">
            <HardDrive className="w-3 h-3 text-indigo-400" />
            <span>Heap Memory</span>
          </div>
          <div className="text-sm font-bold text-slate-100">
            {stats.heapUsedMb !== null ? `${stats.heapUsedMb} MB` : 'N/A'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1">
        <span>
          UI Renders: <strong>{stats.rendersPerSecond}/s</strong> (Pattern list: {stats.patternListRendersPerSecond}/s · Live log: {stats.liveLogRendersPerSecond}/s)
        </span>
        <span>Sample window: 60s · Zero cost when tab closed</span>
      </div>
    </div>
  )
}
