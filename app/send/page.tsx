// app/send/page.tsx — EVM Send flow route page
import { SendPanel } from '@/components/vault/send-panel'

export default function SendPage(): React.ReactElement {
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SendPanel />
    </main>
  )
}
