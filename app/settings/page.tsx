// app/settings/page.tsx — Application settings page for RPC endpoints, tokens, explorers, automation, storage, and backups
import React from 'react'
import { AutomationSettingsPanel } from '@/components/vault/automation-settings-panel'
import { BackupPanel } from '@/components/vault/backup-panel'
import { ChainExplorerSettingsPanel } from '@/components/vault/chain-explorer-settings-panel'
import { RpcConfigPanel } from '@/components/vault/rpc-config-panel'
import { StorageManagementPanel } from '@/components/vault/storage-management-panel'
import { TokenManagerPanel } from '@/components/vault/token-manager-panel'

export default function SettingsPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-slate-100">Settings &amp; Configuration</h1>
        <p className="text-xs text-slate-400">
          Manage RPC endpoints, custom chains, ERC-20 tokens, explorer APIs, automation caps, storage limits, and encrypted vault backups
        </p>
      </div>
      <AutomationSettingsPanel />
      <StorageManagementPanel />
      <RpcConfigPanel />
      <ChainExplorerSettingsPanel />
      <TokenManagerPanel />
      <BackupPanel />
    </div>
  )
}
