// components/vault/vault-lock-gate.tsx — Pass-through vault lock gate wrapper
'use client'

export const VaultLockGate = ({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement => {
  return <>{children}</>
}
