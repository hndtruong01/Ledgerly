// components/vault/safe-wallet-reveal.tsx — Step 4: Word reveal once, large, one-at-a-time with Next button, zero storage/history, clear on leave
'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, ShieldAlert } from 'lucide-react'

interface Props {
  words: string[]
  onCompleteReveal: () => void
  onAbort: () => void
}

export const SafeWalletReveal = ({
  words,
  onCompleteReveal,
  onAbort,
}: Props): React.ReactElement => {
  const [currentIndex, setCurrentIndex] = useState<number>(0)
  const total = words.length
  const currentWord = words[currentIndex] ?? ''

  // Enforce zero DOM history & clear on leave
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        // Tab hidden during sensitive display -> security abort
        onAbort()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [onAbort])

  const handleNext = () => {
    if (currentIndex < total - 1) {
      setCurrentIndex((prev) => prev + 1)
    } else {
      onCompleteReveal()
    }
  }

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1)
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Eye className="w-5 h-5 text-sky-400" />
            Step 3: Sequential Offline Word Reveal
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Words are displayed sequentially. Record each word in order on paper or metal plate.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-mono font-semibold bg-sky-950/40 text-sky-400 border border-sky-800/50">
          Word {currentIndex + 1} of {total}
        </span>
      </div>

      {/* Large Single Word Card */}
      <div className="p-8 sm:p-12 rounded-2xl bg-slate-900/90 border border-slate-800 text-center space-y-4 shadow-xl">
        <div className="text-xs font-mono uppercase tracking-widest text-slate-500">
          Position #{currentIndex + 1}
        </div>
        <div className="text-4xl sm:text-5xl font-mono font-bold text-sky-400 tracking-wider select-none">
          {currentWord}
        </div>
        <p className="text-[11px] text-slate-500">
          Never write to cloud notes or take a screenshot. Write this word on paper.
        </p>
      </div>

      {/* Progress Dots */}
      <div className="flex items-center justify-center gap-1.5 flex-wrap px-4">
        {words.map((_, idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full transition-all ${
              idx === currentIndex
                ? 'w-6 bg-sky-400'
                : idx < currentIndex
                ? 'w-2 bg-slate-600'
                : 'w-2 bg-slate-800'
            }`}
          />
        ))}
      </div>

      {/* Security Notice */}
      <div className="p-3 rounded-xl border border-amber-500/20 bg-amber-950/10 flex items-center gap-2.5 text-xs text-amber-300">
        <ShieldAlert className="w-4 h-4 shrink-0" />
        <span>Words are strictly ephemeral and never written to storage, cache, or browser history.</span>
      </div>

      {/* Navigation Controls */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={handlePrev}
          disabled={currentIndex === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Previous Word</span>
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <span>{currentIndex === total - 1 ? 'Proceed to Verification Test' : 'Next Word'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
