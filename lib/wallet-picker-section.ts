// lib/wallet-picker-section.ts — Pure session-persistence and filtering helpers for the inline Vanity plan WalletPickerSection
import type { PickableWalletOption } from '@/lib/pickable-wallets'

export const WALLET_PICKER_SECTION_SESSION_KEY = 'vanity_address_plan_wallet_picker_open_v1'

export type WalletPickerTab = 'available' | 'in_plan'

export const readWalletPickerSessionOpen = (): boolean => {
  if (typeof window === 'undefined') return false
  try {
    return window.sessionStorage.getItem(WALLET_PICKER_SECTION_SESSION_KEY) === 'true'
  } catch {
    return false
  }
}

export const writeWalletPickerSessionOpen = (open: boolean): void => {
  if (typeof window === 'undefined') return
  try {
    if (open) {
      window.sessionStorage.setItem(WALLET_PICKER_SECTION_SESSION_KEY, 'true')
    } else {
      window.sessionStorage.removeItem(WALLET_PICKER_SECTION_SESSION_KEY)
    }
  } catch {
    // Ignore storage quota or security errors
  }
}

export const filterOptionsByPickerTab = (
  options: readonly PickableWalletOption[],
  selectedSet: ReadonlySet<string>,
  tab: WalletPickerTab
): PickableWalletOption[] => {
  if (tab === 'in_plan') {
    return options.filter((o) => selectedSet.has(o.address.toLowerCase()))
  }
  return options.filter((o) => !selectedSet.has(o.address.toLowerCase()))
}

export const computeWalletPickerCounts = (
  allMongoOptions: readonly PickableWalletOption[],
  selectedAddresses: readonly string[]
): { inPlanCount: number; availableCount: number; totalMongoCount: number } => {
  const selectedSet = new Set(selectedAddresses.map((a) => a.trim().toLowerCase()))
  let inPlanCount = 0
  let availableCount = 0

  for (const opt of allMongoOptions) {
    if (selectedSet.has(opt.address.toLowerCase())) {
      inPlanCount += 1
    } else {
      availableCount += 1
    }
  }

  return {
    inPlanCount,
    availableCount,
    totalMongoCount: allMongoOptions.length,
  }
}

export const isMongoCountParity = (
  totalAvailable: number,
  expectedMongoCount: number
): boolean => totalAvailable === expectedMongoCount
