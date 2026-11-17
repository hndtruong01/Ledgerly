// lib/settings-sync.ts — Helpers to read and write app-level automation & routing settings to MongoDB /api/settings with localStorage cache fallback
import {
  clampAutostartDelay,
  clampRollingBufferCap,
  readAllowLinkAutostart,
  readAutostartDelay,
  readRollingBufferCap,
  writeAllowLinkAutostart,
  writeAutostartDelay,
  writeRollingBufferCap,
} from '@/lib/autostart-manager'
import {
  readSaveResultsToSheet,
  writeSaveResultsToSheet,
} from '@/lib/storage-backend/routing'
import { fetchRemoteSettings, putRemoteSettings } from '@/lib/sync'

export interface AutomationSettingsState {
  allowLinkAutostart: boolean
  autostartDelaySeconds: number
  rollingBufferCap: number
  saveResultsToSheet: boolean
}

export const loadAutomationSettings = async (): Promise<AutomationSettingsState> => {
  const localAllow = readAllowLinkAutostart()
  const localDelay = readAutostartDelay()
  const localCap = readRollingBufferCap()
  const localSheet = readSaveResultsToSheet()

  try {
    const remote = await fetchRemoteSettings()
    let effectiveAllow = localAllow
    let effectiveDelay = localDelay
    let effectiveCap = localCap
    let effectiveSheet = localSheet

    if (typeof remote.allowLinkAutostart === 'boolean') {
      effectiveAllow = remote.allowLinkAutostart
      writeAllowLinkAutostart(effectiveAllow)
    }
    if (typeof remote.autostartDelaySeconds === 'number') {
      effectiveDelay = writeAutostartDelay(remote.autostartDelaySeconds)
    }
    if (typeof remote.rollingBufferCap === 'number') {
      effectiveCap = clampRollingBufferCap(remote.rollingBufferCap)
      writeRollingBufferCap(effectiveCap)
    }
    if (typeof remote.saveResultsToSheet === 'boolean') {
      effectiveSheet = remote.saveResultsToSheet
      writeSaveResultsToSheet(effectiveSheet)
    }

    return {
      allowLinkAutostart: effectiveAllow,
      autostartDelaySeconds: effectiveDelay,
      rollingBufferCap: effectiveCap,
      saveResultsToSheet: effectiveSheet,
    }
  } catch {
    return {
      allowLinkAutostart: localAllow,
      autostartDelaySeconds: localDelay,
      rollingBufferCap: localCap,
      saveResultsToSheet: localSheet,
    }
  }
}

export const saveAutomationSettingsRemote = async (patch: {
  allowLinkAutostart?: boolean
  autostartDelaySeconds?: number
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}): Promise<void> => {
  if (patch.allowLinkAutostart !== undefined) {
    writeAllowLinkAutostart(patch.allowLinkAutostart)
  }
  if (patch.autostartDelaySeconds !== undefined) {
    writeAutostartDelay(patch.autostartDelaySeconds)
  }
  if (patch.rollingBufferCap !== undefined) {
    writeRollingBufferCap(patch.rollingBufferCap)
  }
  if (patch.saveResultsToSheet !== undefined) {
    writeSaveResultsToSheet(patch.saveResultsToSheet)
  }

  try {
    const remote = await fetchRemoteSettings()
    await putRemoteSettings({
      customChains: remote.customChains ?? [],
      rpcUrls: remote.rpcUrls ?? {},
      tokens: remote.tokens ?? [],
      allowLinkAutostart:
        patch.allowLinkAutostart !== undefined
          ? patch.allowLinkAutostart
          : (remote.allowLinkAutostart ?? readAllowLinkAutostart()),
      autostartDelaySeconds:
        patch.autostartDelaySeconds !== undefined
          ? clampAutostartDelay(patch.autostartDelaySeconds)
          : clampAutostartDelay(remote.autostartDelaySeconds ?? readAutostartDelay()),
      rollingBufferCap:
        patch.rollingBufferCap !== undefined
          ? patch.rollingBufferCap
          : (remote.rollingBufferCap ?? readRollingBufferCap()),
      saveResultsToSheet:
        patch.saveResultsToSheet !== undefined
          ? patch.saveResultsToSheet
          : (remote.saveResultsToSheet ?? readSaveResultsToSheet()),
    })
  } catch {
    // Local settings are already saved
  }
}

export const applyRemoteAutomationSettingsToLocal = (remote: {
  allowLinkAutostart?: boolean
  autostartDelaySeconds?: number
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}): void => {
  if (typeof remote.allowLinkAutostart === 'boolean') {
    writeAllowLinkAutostart(remote.allowLinkAutostart)
  }
  if (typeof remote.autostartDelaySeconds === 'number') {
    writeAutostartDelay(remote.autostartDelaySeconds)
  }
  if (typeof remote.rollingBufferCap === 'number') {
    writeRollingBufferCap(clampRollingBufferCap(remote.rollingBufferCap))
  }
  if (typeof remote.saveResultsToSheet === 'boolean') {
    writeSaveResultsToSheet(remote.saveResultsToSheet)
  }
}
