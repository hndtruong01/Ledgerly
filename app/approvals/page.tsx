// app/approvals/page.tsx — Token Approvals inspection and revocation page
import { ApprovalsPanel } from '@/components/vault/approvals-panel'

export default function ApprovalsPage(): React.ReactElement {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <ApprovalsPanel />
    </main>
  )
}
