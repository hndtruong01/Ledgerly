// app/settings/page.tsx — Settings page for RPC URLs, storage management & cleanup suggestions, per-chain explorer API capabilities, custom EVM chains, and encrypted backups
import { AutomationSettingsPanel } from '@/components/vault/automation-settings-panel'
import { BackupPanel } from '@/components/vault/backup-panel'
import { ChainExplorerSettingsPanel } from '@/components/vault/chain-explorer-settings-panel'
import { RpcConfigPanel } from '@/components/vault/rpc-config-panel'
import { StorageManagementPanel } from '@/components/vault/storage-management-panel'
import { TokenManagerPanel } from '@/components/vault/token-manager-panel'

const SettingsPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8 overflow-x-hidden">
      <div className="space-y-1 border-b border-slate-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
          Network, Storage, Token &amp; Encrypted Vault Settings
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Configure account storage limits &amp; cleanup suggestions, public RPC endpoints, per-chain explorer API keys &amp; capabilities, register custom EVM chains and ERC-20
          contracts, test live node connectivity, and export or restore ciphertext-only vault backups.
        </p>
      </div>

      <StorageManagementPanel />
      <AutomationSettingsPanel />
      <ChainExplorerSettingsPanel />
      <RpcConfigPanel />
      <TokenManagerPanel />
      <BackupPanel />
    </main>
  )
}

export default SettingsPage
