// lib/settings-sync.ts — Helpers to read and write app-level automation settings to MongoDB /api/settings with localStorage cache fallback
import { fetchRemoteSettings, putRemoteSettings } from '@/lib/sync'
import {
  ALLOW_LINK_AUTOSTART_KEY,
  clampRollingBufferCap,
  DEFAULT_ROLLING_BUFFER_CAP,
  readAllowLinkAutostart,
  readRollingBufferCap,
  ROLLING_BUFFER_CAP_KEY,
  writeAllowLinkAutostart,
  writeRollingBufferCap,
} from '@/lib/autostart-manager'

export interface AutomationSettingsState {
  allowLinkAutostart: boolean
  rollingBufferCap: number
}

export const loadAutomationSettings = async (): Promise<AutomationSettingsState> => {
  const localAllow = readAllowLinkAutostart()
  const localCap = readRollingBufferCap()

  try {
    const remote = await fetchRemoteSettings()
    let effectiveAllow = localAllow
    let effectiveCap = localCap

    if (typeof remote.allowLinkAutostart === 'boolean') {
      effectiveAllow = remote.allowLinkAutostart
      writeAllowLinkAutostart(effectiveAllow)
    }
    if (typeof remote.rollingBufferCap === 'number') {
      effectiveCap = clampRollingBufferCap(remote.rollingBufferCap)
      writeRollingBufferCap(effectiveCap)
    }

    return {
      allowLinkAutostart: effectiveAllow,
      rollingBufferCap: effectiveCap,
    }
  } catch {
    return {
      allowLinkAutostart: localAllow,
      rollingBufferCap: localCap,
    }
  }
}

export const saveAutomationSettingsRemote = async (patch: {
  allowLinkAutostart?: boolean
  rollingBufferCap?: number
}): Promise<void> => {
  if (patch.allowLinkAutostart !== undefined) {
    writeAllowLinkAutostart(patch.allowLinkAutostart)
  }
  if (patch.rollingBufferCap !== undefined) {
    writeRollingBufferCap(patch.rollingBufferCap)
  }

  try {
    const remote = await fetchRemoteSettings()
    await putRemoteSettings({
      customChains: remote.customChains ?? [],
      rpcUrls: remote.rpcUrls ?? {},
      tokens: remote.tokens ?? [],
      allowLinkAutostart: patch.allowLinkAutostart !== undefined ? patch.allowLinkAutostart : remote.allowLinkAutostart ?? readAllowLinkAutostart(),
      rollingBufferCap: patch.rollingBufferCap !== undefined ? patch.rollingBufferCap : remote.rollingBufferCap ?? readRollingBufferCap(),
    })
  } catch {
    // If offline or network error, local settings are already saved
  }
}

export const applyRemoteAutomationSettingsToLocal = (remote: {
  allowLinkAutostart?: boolean
  rollingBufferCap?: number
}): void => {
  if (typeof remote.allowLinkAutostart === 'boolean') {
    writeAllowLinkAutostart(remote.allowLinkAutostart)
  }
  if (typeof remote.rollingBufferCap === 'number') {
    writeRollingBufferCap(clampRollingBufferCap(remote.rollingBufferCap))
  }
}
