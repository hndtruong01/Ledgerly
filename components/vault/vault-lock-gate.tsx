// components/vault/vault-lock-gate.tsx — Lock screen with APP_ACCESS_KEY cookie exchange, master password, and 5-min auto-lock
'use client'

import { useEffect, useState } from 'react'
import { KeyRound, Lock, Server, ShieldCheck } from 'lucide-react'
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
  const [accessKey, setAccessKey] = useState<string>('')
  const [apiAuthState, setApiAuthState] = useState<{
    authenticated: boolean
    keyConfigured: boolean
  }>({ authenticated: false, keyConfigured: false })
  const [apiMessage, setApiMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/auth', { method: 'GET' })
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
  }, [])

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
    for (const ev of events) window.addEventListener(ev, resetIdle, { passive: true })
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

  const handleExchangeAccessKey = async (): Promise<void> => {
    if (!accessKey.trim()) return
    setApiMessage(null)
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: accessKey.trim() }),
      })
      if (res.ok) {
        setApiAuthState((prev) => ({ ...prev, authenticated: true }))
        setAccessKey('')
        setApiMessage('httpOnly session cookie established.')
      } else {
        const err = (await res.json()) as { error?: string }
        setApiMessage(err.error ?? 'Access key rejected (401)')
      }
    } catch {
      setApiMessage('Failed to exchange access key')
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault()
    setErrorMessage(null)
    if (accessKey.trim() && !apiAuthState.authenticated) {
      await handleExchangeAccessKey()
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
      setIsSubmitting(true)
      try {
        await setupMasterPassword(password)
        setPassword('')
        setConfirmPassword('')
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Vault setup failed')
      } finally {
        setIsSubmitting(false)
      }
      return
    }
    setIsSubmitting(true)
    try {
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
            <span>
              {isFirstRun ? 'First-Run Vault Initialization' : 'Vault Locked · RAM Wiped'}
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">
            {isFirstRun ? 'Set Master Vault Password' : 'Unlock Ledgerly Vault'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Derives a 256-bit AES-GCM key via WebCrypto PBKDF2-SHA256. Auto-locks after 5
            minutes idle or immediately when this tab hides.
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

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                <Server className="w-3.5 h-3.5 text-sky-400" />
                <span>API Access Key (APP_ACCESS_KEY Cookie)</span>
              </span>
              <span className={apiAuthState.authenticated ? 'text-emerald-400' : 'text-slate-500'}>
                {apiAuthState.authenticated ? 'Cookie Active' : 'Not Authenticated'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Optional APP_ACCESS_KEY for /api/addresses..."
                className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => void handleExchangeAccessKey()}
                className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                Exchange Key
              </button>
            </div>
            {apiMessage && <p className="text-xs text-amber-400 font-mono">{apiMessage}</p>}
          </div>

          {errorMessage && <p className="text-xs text-rose-400 font-medium">{errorMessage}</p>}

          <button
            type="submit"
            disabled={isSubmitting || !password}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {isSubmitting
                ? 'Deriving PBKDF2 Key...'
                : isFirstRun
                  ? 'Initialize Encrypted Vault'
                  : 'Unlock Vault'}
            </span>
          </button>
        </form>
      </div>
    </main>
  )
}
