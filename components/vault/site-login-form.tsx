// components/vault/site-login-form.tsx — Single-field site passcode login form with one-time token fallback error banner
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, KeyRound, Lock } from 'lucide-react'
import { useDesktopOnlyAutoFocus } from '@/hooks/use-mobile-layer'
import { appendSafeHashIfPresent, sanitizeRedirectTarget } from '@/lib/auth/redirect-target'

export interface SiteLoginFormProps {
  initialError?: string | null
  redirectTo?: string
}

export const resolvePostLoginRedirectTarget = (rawRedirectTo?: string, currentHash?: string): string =>
  appendSafeHashIfPresent(sanitizeRedirectTarget(rawRedirectTo), currentHash)

export const SiteLoginForm = ({
  initialError = null,
  redirectTo = '/wallets',
}: SiteLoginFormProps): React.ReactElement => {
  const router = useRouter()
  const [passcode, setPasscode] = useState<string>('')
  const [error, setError] = useState<string | null>(initialError)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const passcodeInputRef = useDesktopOnlyAutoFocus<HTMLInputElement>(true)

  const submitAuthPayload = async (payload: { passcode?: string; token?: string }): Promise<void> => {
    if (isSubmitting) return
    setIsSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const raw: unknown = await res.json().catch(() => null)
      const ok = typeof raw === 'object' && raw !== null && 'ok' in raw && typeof raw.ok === 'boolean' ? raw.ok : false
      const errText = typeof raw === 'object' && raw !== null && 'error' in raw && typeof raw.error === 'string' ? raw.error : undefined
      if (!res.ok || !ok) {
        setError(errText || 'Invalid passcode')
        setIsSubmitting(false)
        return
      }
      const urlNext =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('next') : null
      const candidateTarget = redirectTo && redirectTo !== '/wallets' ? redirectTo : (urlNext ?? redirectTo)
      const currentHash = typeof window !== 'undefined' ? window.location.hash : undefined
      const safeTarget = resolvePostLoginRedirectTarget(candidateTarget, currentHash)
      if (typeof window !== 'undefined') {
        window.location.assign(safeTarget)
        return
      }
      router.push(safeTarget)
    } catch {
      setError('Network error while verifying passcode')
      setIsSubmitting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    if (!passcode || isSubmitting) return
    await submitAuthPayload({ passcode })
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-slate-800 bg-slate-900/70 p-6 shadow-xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-400">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-100">Ledgerly Site Login</h1>
            <p className="text-xs text-slate-400">Enter the site passcode to start a 30-day session</p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
          >
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="site-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
              Passcode
            </label>
            <div className="relative">
              <input
                ref={passcodeInputRef}
                id="site-passcode"
                name="passcode"
                type="password"
                autoComplete="current-password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter site passcode..."
                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base sm:text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <button
            type="submit"
            disabled={!passcode || isSubmitting}
            className="w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  )
}
