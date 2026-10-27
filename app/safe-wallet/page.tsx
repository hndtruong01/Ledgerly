// app/safe-wallet/page.tsx — Safe Wallet Generation Wizard page
import type { Metadata } from 'next'
import { SafeWalletWizard } from '@/components/vault/safe-wallet-wizard'

export const metadata: Metadata = {
  title: 'Safe Wallet Wizard | Ledgerly',
  description: 'Air-gapped safe wallet generator with offline readiness verification, dual-engine derivation, and zero-leakage ephemeral reveal.',
}

export default function SafeWalletPage(): React.ReactElement {
  return (
    <div className="container mx-auto px-4 py-8">
      <SafeWalletWizard />
    </div>
  )
}
