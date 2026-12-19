// components/vault/dlp-algorithm-lab.tsx — Two-zone interactive DLP Lab comparing Linear, BSGS, Kangaroo, Rho, and Pohlig-Hellman + CRT on toy curves
'use client'

import React, { useMemo, useState } from 'react'
import { FlaskConical, Play, RotateCcw, Shuffle } from 'lucide-react'
import { DlpSecp256k1Matrix } from '@/components/vault/dlp-secp256k1-matrix'
import { runDlpToyRace, type DlpAlgorithmResult, type DlpRaceReport } from '@/lib/dlp-lab/algorithms'
import { getToyCurvePreset, TOY_CURVE_PRESETS, type ToyCurvePreset } from '@/lib/dlp-lab/toy-curve'

const DEFAULT_SECRET = 173

const STATUS_STYLE: Record<DlpAlgorithmResult['status'], { label: string; textCls: string; barCls: string }> = {
  solved: { label: 'Match verified', textCls: 'text-emerald-400', barCls: 'bg-sky-400' },
  'not-applicable': { label: 'Not applicable', textCls: 'text-amber-300', barCls: 'bg-amber-500/40' },
  'cap-reached': { label: 'Cap reached', textCls: 'text-rose-400', barCls: 'bg-rose-500/50' },
}

export const DlpAlgorithmLab = (): React.ReactElement => {
  const [curveId, setCurveId] = useState<ToyCurvePreset['id']>('smooth-240')
  const [secretInput, setSecretInput] = useState<string>(String(DEFAULT_SECRET))
  const [report, setReport] = useState<DlpRaceReport>(() => runDlpToyRace(getToyCurvePreset('smooth-240'), BigInt(DEFAULT_SECRET)))
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const curve = useMemo(() => getToyCurvePreset(curveId), [curveId])
  const maxOrder = Number(curve.n) - 1
  const maxSteps = useMemo(() => Math.max(1, ...report.results.map((r) => r.steps)), [report])

  const executeRace = (nextCurve: ToyCurvePreset, rawVal: string): void => {
    const trimmed = rawVal.trim()
    if (!/^\d+$/.test(trimmed)) {
      setErrorMsg(`Enter a whole integer between 1 and ${Number(nextCurve.n) - 1}.`)
      return
    }
    const val = BigInt(trimmed)
    if (val < BigInt(1) || val >= nextCurve.n) {
      setErrorMsg(`Secret scalar k must be between 1 and ${Number(nextCurve.n) - 1}.`)
      return
    }
    setErrorMsg(null)
    setReport(runDlpToyRace(nextCurve, val))
  }

  const handleSelectCurve = (id: ToyCurvePreset['id']): void => {
    const nextCurve = getToyCurvePreset(id)
    setCurveId(id)
    const fallback = Math.min(Number(secretInput) || DEFAULT_SECRET, Number(nextCurve.n) - 1)
    const safeK = String(Math.max(1, fallback))
    setSecretInput(safeK)
    executeRace(nextCurve, safeK)
  }

  const handleRandomSecret = (): void => {
    const k = Math.max(1, Math.floor(Math.random() * maxOrder) + 1)
    const str = String(k)
    setSecretInput(str)
    executeRace(curve, str)
  }

  const handleReset = (): void => {
    setSecretInput(String(DEFAULT_SECRET))
    executeRace(curve, String(DEFAULT_SECRET))
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section
          aria-label="Algorithm step comparison stage"
          className="lg:col-span-8 rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-sky-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100">Live 5-Way Collision Race</h3>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {curve.equationLabel} · n = {curve.n.toString()} · k = {report.targetK.toString()}
            </span>
          </div>

          <div className="space-y-3">
            {report.results.map((res) => {
              const meta = STATUS_STYLE[res.status]
              const widthPct = res.status === 'not-applicable' ? 0 : Math.max(3, Math.round((res.steps / maxSteps) * 100))
              return (
                <div key={res.id} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold text-slate-100">{res.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">{res.complexity}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-slate-400">{res.memoryClass}</span>
                    </div>
                    <div className="flex items-baseline gap-x-2 font-mono tabular-nums text-[11px]">
                      <span className="text-slate-100 font-semibold">
                        {res.status === 'not-applicable' ? '—' : `${res.steps.toLocaleString()} ops`}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400">{res.memoryEntries} mem</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className={meta.textCls}>
                        {res.verified && res.recoveredK !== null ? `k=${res.recoveredK.toString()} (${meta.label})` : meta.label}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-950 overflow-hidden">
                    <div
                      className={`h-full rounded transition-all duration-200 ${res.id === 'pohlig-hellman' && res.status === 'solved' ? 'bg-emerald-400' : meta.barCls}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">{res.note}</p>
                </div>
              )
            })}
          </div>

          {report.pohligSteps.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="text-xs font-semibold text-emerald-300">
                Pohlig-Hellman Subgroup Decomposition &amp; CRT Reconstruction
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                {report.pohligSteps.map((st) => (
                  <div key={st.modulus} className="rounded border border-slate-800/80 bg-slate-950/70 p-2 space-y-0.5">
                    <div className="text-slate-300 font-semibold">
                      p^{st.exponent} = {st.prime}^{st.exponent} ({st.modulus})
                    </div>
                    <div className="text-emerald-300">k ≡ {st.remainder} (mod {st.modulus})</div>
                    <div className="text-slate-400">{st.steps} subgroup steps</div>
                  </div>
                ))}
              </div>
              {report.crtFormula && (
                <p className="text-[11px] font-mono tabular-nums text-slate-300 break-words">
                  CRT: {report.crtFormula}
                </p>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Curve and secret controls"
          className="lg:col-span-4 rounded-lg border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-2">
              Curve &amp; Secret Controls
            </h3>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-400">Toy Elliptic Curve Preset</span>
              <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Select toy curve">
                {TOY_CURVE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={curveId === preset.id}
                    onClick={() => handleSelectCurve(preset.id)}
                    className={`min-h-[44px] text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                      curveId === preset.id
                        ? 'border-sky-400 bg-sky-400/10 text-slate-100'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="font-semibold">{preset.label}</div>
                    <div className="text-[11px] font-mono text-slate-400">{preset.summary}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dlp-secret-k" className="flex items-center justify-between text-xs text-slate-300">
                <span>Toy Secret Scalar k</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">1 – {maxOrder}</span>
              </label>
              <input
                id="dlp-secret-k"
                type="number"
                min={1}
                max={maxOrder}
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-base font-mono tabular-nums bg-slate-950 border border-slate-800 focus:border-sky-400 rounded-md text-slate-100 outline-none"
              />
              {errorMsg && <p role="alert" className="text-[11px] font-mono text-rose-400">{errorMsg}</p>}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => executeRace(curve, secretInput)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run All Algorithms</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRandomSecret}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-200 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Random Secret</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-300 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 border-t border-slate-800/80 pt-2.5">
            All experiments run purely in memory on educational toy curves with zero network calls and no access to vault keys.
          </p>
        </section>
      </div>

      <DlpSecp256k1Matrix />
    </div>
  )
}
