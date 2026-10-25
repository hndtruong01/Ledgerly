// app/settings/page.tsx — Settings page for RPC URLs, custom EVM chains, ERC-20 tokens, and encrypted backups
import { RpcConfigPanel } from '@/components/vault/rpc-config-panel'
import { TokenManagerPanel } from '@/components/vault/token-manager-panel'
import { AutomationSettingsPanel } from '@/components/vault/automation-settings-panel'
import { BackupPanel } from '@/components/vault/backup-panel'

const SettingsPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Network, Token & Encrypted Vault Settings
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Configure public RPC endpoints, register custom EVM chains and ERC-20
          contracts, test live node connectivity, and export or restore
          ciphertext-only vault backups.
        </p>
      </div>

      <AutomationSettingsPanel />
      <RpcConfigPanel />
      <TokenManagerPanel />
      <BackupPanel />
    </main>
  )
}

export default SettingsPage
