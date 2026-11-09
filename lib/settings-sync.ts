// lib/settings-sync.ts — Helpers to read and write app-level automation & routing settings to MongoDB /api/settings with localStorage cache fallback
import {
  clampRollingBufferCap,
  readAllowLinkAutostart,
  readRollingBufferCap,
  writeAllowLinkAutostart,
  writeRollingBufferCap,
} from '@/lib/autostart-manager'
import {
  readSaveResultsToSheet,
  writeSaveResultsToSheet,
} from '@/lib/storage-backend/routing'
import { fetchRemoteSettings, putRemoteSettings } from '@/lib/sync'

export interface AutomationSettingsState {
  allowLinkAutostart: boolean
  rollingBufferCap: number
  saveResultsToSheet: boolean
}

export const loadAutomationSettings = async (): Promise<AutomationSettingsState> => {
  const localAllow = readAllowLinkAutostart()
  const localCap = readRollingBufferCap()
  const localSheet = readSaveResultsToSheet()

  try {
    const remote = await fetchRemoteSettings()
    let effectiveAllow = localAllow
    let effectiveCap = localCap
    let effectiveSheet = localSheet

    if (typeof remote.allowLinkAutostart === 'boolean') {
      effectiveAllow = remote.allowLinkAutostart
      writeAllowLinkAutostart(effectiveAllow)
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
      rollingBufferCap: effectiveCap,
      saveResultsToSheet: effectiveSheet,
    }
  } catch {
    return {
      allowLinkAutostart: localAllow,
      rollingBufferCap: localCap,
      saveResultsToSheet: localSheet,
    }
  }
}

export const saveAutomationSettingsRemote = async (patch: {
  allowLinkAutostart?: boolean
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}): Promise<void> => {
  if (patch.allowLinkAutostart !== undefined) {
    writeAllowLinkAutostart(patch.allowLinkAutostart)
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
  rollingBufferCap?: number
  saveResultsToSheet?: boolean
}): void => {
  if (typeof remote.allowLinkAutostart === 'boolean') {
    writeAllowLinkAutostart(remote.allowLinkAutostart)
  }
  if (typeof remote.rollingBufferCap === 'number') {
    writeRollingBufferCap(clampRollingBufferCap(remote.rollingBufferCap))
  }
  if (typeof remote.saveResultsToSheet === 'boolean') {
    writeSaveResultsToSheet(remote.saveResultsToSheet)
  }
}
