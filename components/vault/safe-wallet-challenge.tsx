// components/vault/safe-wallet-challenge.tsx — Step 5: Re-enter verification test for words 3, 7, and 11
'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, KeyRound, ShieldAlert, XCircle } from 'lucide-react'

interface Props {
  words: string[]
  challengeIndices: [number, number, number]
  onVerified: () => void
  onRestart: () => void
}

export const SafeWalletChallenge = ({
  words,
  challengeIndices,
  onVerified,
  onRestart,
}: Props): React.ReactElement => {
  const [inputs, setInputs] = useState<{ [pos: number]: string }>({})

  const results = useMemo(() => {
    return challengeIndices.map((pos) => {
      const userVal = (inputs[pos] ?? '').trim().toLowerCase()
      const expected = (words[pos - 1] ?? '').trim().toLowerCase()
      const isFilled = userVal.length > 0
      const isMatch = isFilled && userVal === expected
      return { pos, userVal, expected, isFilled, isMatch }
    })
  }, [challengeIndices, inputs, words])

  const allPassed = results.every((r) => r.isMatch)

  const handleInputChange = (pos: number, val: string) => {
    setInputs((prev) => ({ ...prev, [pos]: val }))
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-sky-400" />
          Step 4: Backup Verification Challenge
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Prove that you accurately recorded your mnemonic by typing the requested positions from your paper backup.
        </p>
      </div>

      <div className="space-y-4">
        {results.map(({ pos, userVal, isFilled, isMatch }) => (
          <div key={pos} className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">
                Word #{pos}
              </label>
              {isFilled && (
                <span className="flex items-center gap-1 text-[11px] font-medium">
                  {isMatch ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Correct
                    </span>
                  ) : (
                    <span className="text-rose-400 flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> Mismatch
                    </span>
                  )}
                </span>
              )}
            </div>
            <input
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={userVal}
              onChange={(e) => handleInputChange(pos, e.target.value)}
              placeholder={`Enter word #${pos}`}
              className={`w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border text-base sm:text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none transition-colors ${
                isFilled
                  ? isMatch
                    ? 'border-emerald-500/50 focus:border-emerald-500'
                    : 'border-rose-500/50 focus:border-rose-500'
                  : 'border-slate-800 focus:border-sky-500'
              }`}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>I did not write it down (Restart)</span>
        </button>

        <button
          type="button"
          disabled={!allPassed}
          onClick={onVerified}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Confirm & View Public Address</span>
        </button>
      </div>
    </div>
  )
}
