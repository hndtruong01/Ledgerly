// hooks/use-idle-lock.ts — Hook no-op since vault locking is removed
'use client'

export const useIdleLock = (
  _isUnlocked: boolean,
  _lockVault: () => void
): void => {
  // Vault lock feature removed: no idle locking
}
