// components/vault/vault-lock-gate.tsx — Lock screen with unified Access key cookie exchange, Master Password unlock, and 5-min auto-lock
'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { useWalletStore } from '@/store/wallets'

const IDLE_LOCK_TIMEOUT_MS = 5 * 60 * 1000

export const VaultLockGate = ({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement => {
  const vaultVerifier = useWalletStore((state) => state.vaultVerifier)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)
  const setupMasterPassword = useWalletStore(
    (state) => state.setupMasterPassword
  )
  const unlockVault = useWalletStore((state) => state.unlockVault)
  const lockVault = useWalletStore((state) => state.lockVault)

  const [hydrated, setHydrated] = useState<boolean>(false)
  const [accessKey, setAccessKey] = useState<string>('')
  const [password, setPassword] = useState<string>('')
  const [confirmPassword, setConfirmPassword] = useState<string>('')
  const [apiAuthState, setApiAuthState] = useState<{
    authenticated: boolean
    keyConfigured: boolean
  }>({ authenticated: false, keyConfigured: false })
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
          const data = (await res.json()) as {
            authenticated: boolean
            keyConfigured: boolean
          }
          setApiAuthState(data)
        }
      } catch {
        // Ignore network errors during initial status check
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
        <p className="text-xs font-mono text-slate-400">
          Initializing WebCrypto vault...
        </p>
      </div>
    )
  }

  if (isUnlocked) {
    return <>{children}</>
  }

  const isFirstRun: boolean = vaultVerifier === null

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault()
    setErrorMessage(null)
    setIsSubmitting(true)

    try {
      if (
        !apiAuthState.authenticated &&
        (accessKey.trim().length > 0 || apiAuthState.keyConfigured)
      ) {
        if (!accessKey.trim()) {
          setErrorMessage('Access key is required to authenticate session.')
          setIsSubmitting(false)
          return
        }
        const authRes = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ accessKey: accessKey.trim() }),
        })
        if (!authRes.ok) {
          const errBody = (await authRes.json().catch(() => ({}))) as {
            error?: string
          }
          setErrorMessage(errBody.error ?? 'Invalid Access key (401)')
          setIsSubmitting(false)
          return
        }
        setApiAuthState({ authenticated: true, keyConfigured: true })
        setAccessKey('')
      }

      if (isFirstRun) {
        if (password.trim().length < 8) {
          setErrorMessage('Master password must be at least 8 characters.')
          return
        }
        if (password !== confirmPassword) {
          setErrorMessage('Master password confirmation does not match.')
          return
        }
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
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to unlock vault'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="min-h-[calc(100vh-65px)] flex items-center justify-center p-6">
      <div className="w-full max-w-md border border-slate-800 bg-slate-900/60 rounded-lg p-6 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-sky-400">
            {isFirstRun ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <Lock className="w-4 h-4" />
            )}
            <span>
              {isFirstRun
                ? 'First-Run Vault Initialization'
                : 'Vault Locked · RAM Wiped'}
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">
            {isFirstRun ? 'Set Master Vault Password' : 'Unlock Ledgerly Vault'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Derives a 256-bit AES-GCM key via WebCrypto PBKDF2-SHA256. Never
            persists the master password or derived key.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {apiAuthState.authenticated ? (
            <div className="flex items-center justify-between px-3 py-2 rounded-md bg-slate-950 border border-emerald-500/40 text-xs">
              <span className="text-slate-300 font-medium">Access key</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Session active</span>
              </span>
            </div>
          ) : (
            <div>
              <label
                htmlFor="vault-access-key"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Access key
              </label>
              <input
                id="vault-access-key"
                type="password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Enter Access key..."
                className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="vault-master-password"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Master Password
            </label>
            <input
              id="vault-master-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                isFirstRun
                  ? 'Minimum 8 characters...'
                  : 'Enter master password...'
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          {isFirstRun && (
            <div>
              <label
                htmlFor="vault-confirm-password"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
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

          {errorMessage && (
            <p className="text-xs text-rose-400 font-medium">{errorMessage}</p>
          )}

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
