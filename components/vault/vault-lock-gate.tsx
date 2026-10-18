// components/vault/vault-lock-gate.tsx — Simplified single-field Master Password unlock screen with PBKDF2 proof authentication
'use client'

import { useEffect, useState } from 'react'
import { KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { deriveAccessProof } from '@/lib/vault'
import { useWalletStore } from '@/store/wallets'

const IDLE_LOCK_TIMEOUT_MS = 5 * 60 * 1000

export const VaultLockGate = ({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement => {
  const vaultVerifier = useWalletStore((state) => state.vaultVerifier)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)
  const setupMasterPassword = useWalletStore((state) => state.setupMasterPassword)
  const unlockVault = useWalletStore((state) => state.unlockVault)
  const lockVault = useWalletStore((state) => state.lockVault)

  const [hydrated, setHydrated] = useState<boolean>(false)
  const [password, setPassword] = useState<string>('')
  const [confirmPassword, setConfirmPassword] = useState<string>('')
  const [apiAuthenticated, setApiAuthenticated] = useState<boolean>(false)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/auth', {
          method: 'GET',
          credentials: 'same-origin',
        })
        if (res.ok) {
          const data = (await res.json()) as { authenticated?: boolean }
          setApiAuthenticated(Boolean(data.authenticated))
        }
      } catch {
        // Server unreachable; keep apiAuthenticated false for local fallback
      } finally {
        setHydrated(true)
      }
    })()
  }, [isUnlocked])

  useEffect(() => {
    if (!isUnlocked) return
    let idleTimer = setTimeout(() => lockVault(), IDLE_LOCK_TIMEOUT_MS)
    const resetIdle = (): void => {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => lockVault(), IDLE_LOCK_TIMEOUT_MS)
    }
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(idleTimer)
        lockVault()
      }
    }
    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ]
    for (const ev of events) {
      window.addEventListener(ev, resetIdle, { passive: true })
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      clearTimeout(idleTimer)
      for (const ev of events) window.removeEventListener(ev, resetIdle)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isUnlocked, lockVault])

  if (!hydrated) {
    return (
      <div className="min-h-[calc(100vh-65px)] flex items-center justify-center p-6">
        <p className="text-xs font-mono text-slate-400">Initializing WebCrypto vault...</p>
      </div>
    )
  }

  if (isUnlocked) {
    return <>{children}</>
  }

  const isFirstRun: boolean = vaultVerifier === null

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    setErrorMessage(null)
    setIsSubmitting(true)

    try {
      if (isFirstRun) {
        if (password.trim().length < 8) {
          setErrorMessage('Master password must be at least 8 characters.')
          setIsSubmitting(false)
          return
        }
        if (password !== confirmPassword) {
          setErrorMessage('Master password confirmation does not match.')
          setIsSubmitting(false)
          return
        }
      }

      if (!apiAuthenticated) {
        try {
          const proof = await deriveAccessProof(password)
          const authRes = await fetch('/api/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ proof }),
          })

          if (authRes.ok) {
            setApiAuthenticated(true)
          } else if (authRes.status === 401) {
            const errBody = (await authRes.json().catch(() => ({}))) as { error?: string }
            setErrorMessage(errBody.error ?? 'Invalid master password proof (401).')
            setIsSubmitting(false)
            return
          }
        } catch {
          // If server is unreachable, proceed to unlock locally (Offline mode)
        }
      }

      if (isFirstRun) {
        await setupMasterPassword(password)
        setPassword('')
        setConfirmPassword('')
        return
      }

      const ok = await unlockVault(password)
      if (!ok) {
        setErrorMessage('Invalid master password. AES-GCM decryption failed.')
      } else {
        setPassword('')
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to unlock vault')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="min-h-[calc(100vh-65px)] flex items-center justify-center p-6">
      <div className="w-full max-w-md border border-slate-800 bg-slate-900/60 rounded-lg p-6 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-sky-400">
            {isFirstRun ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>{isFirstRun ? 'First-Run Vault Setup' : 'Vault Locked · Secrets Isolated'}</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">
            {isFirstRun ? 'Set Master Vault Password' : 'Unlock Ledgerly'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Enter your master password. Client derives PBKDF2 access proof for server sync and unlocks local AES-GCM ciphertext. Password never leaves your browser.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="vault-master-password" className="block text-xs font-medium text-slate-300 mb-1.5">
              Master Password
            </label>
            <input
              id="vault-master-password"
              type="password"
              autoFocus
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isFirstRun ? 'Minimum 8 characters...' : 'Enter master password...'}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          {isFirstRun && (
            <div>
              <label htmlFor="vault-confirm-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                Confirm Master Password
              </label>
              <input
                id="vault-confirm-password"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter master password..."
                className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          {errorMessage && <p className="text-xs text-rose-400 font-medium">{errorMessage}</p>}

          <button
            type="submit"
            disabled={isSubmitting || !password}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {isSubmitting
                ? 'Authenticating & Unlocking...'
                : isFirstRun
                  ? 'Initialize & Unlock Vault'
                  : 'Unlock'}
            </span>
          </button>
        </form>
      </div>
    </main>
  )
}
