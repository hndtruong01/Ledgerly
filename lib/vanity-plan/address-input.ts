// lib/vanity-plan/address-input.ts — Pure source attribution helpers (MongoDB/Sheet) and multi-address 0x paste parser for Address Plan
import { createDefaultAddressPlanConfig } from '@/lib/vanity-plan/build-plan'
import { normalizePlanTypeParams } from '@/lib/vanity-plan/default-kinds'
import type { AddressPlanItemConfig, VanityPlanKind, VanityPlanTypeParams } from '@/lib/vanity-plan/types'
import type { PickableWalletOption } from '@/lib/pickable-wallets'

export type AddressPlanSourceFilter = 'all' | 'mongodb' | 'sheet'

export interface AddressPlanSourceCounts {
  total: number
  mongodb: number
  sheet: number
}

export interface ParsedPasteAddressesResult {
  validAddresses: string[]
  invalidTokens: string[]
  duplicateCount: number
  cappedCount: number
}

const VALID_EVM_ADDRESS_RE = /^0[xX][0-9a-fA-F]{40}$/

export const computePickableSourceCounts = (
  options: readonly PickableWalletOption[],
): AddressPlanSourceCounts => {
  let mongodb = 0
  let sheet = 0
  for (const opt of options) {
    if (opt.storageOrigin === 'sheet') sheet += 1
    else mongodb += 1
  }
  return { total: options.length, mongodb, sheet }
}

export const filterPickableBySource = (
  options: readonly PickableWalletOption[],
  sourceFilter: AddressPlanSourceFilter = 'all',
): PickableWalletOption[] => {
  if (sourceFilter === 'all') return [...options]
  return options.filter((opt) =>
    sourceFilter === 'sheet' ? opt.storageOrigin === 'sheet' : opt.storageOrigin !== 'sheet',
  )
}

export const isValidEvmAddressInput = (token: string): boolean =>
  VALID_EVM_ADDRESS_RE.test(token.trim())

export const parsePastedEvmAddresses = (
  rawInput: string,
  existingAddresses: readonly string[],
  maxAddresses?: number,
): ParsedPasteAddressesResult => {
  const tokens = rawInput
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)

  const seen = new Set(existingAddresses.map((a) => a.trim().toLowerCase()).filter(Boolean))
  const hasLimit = typeof maxAddresses === 'number' && Number.isFinite(maxAddresses)
  const remainingSlots = hasLimit ? Math.max(0, maxAddresses - seen.size) : Number.POSITIVE_INFINITY
  const validAddresses: string[] = []
  const invalidTokens: string[] = []
  let duplicateCount = 0
  let cappedCount = 0

  for (const token of tokens) {
    if (!isValidEvmAddressInput(token)) {
      invalidTokens.push(token)
      continue
    }
    const normalized = `0x${token.slice(2)}`
    const lower = normalized.toLowerCase()
    if (seen.has(lower)) {
      duplicateCount += 1
      continue
    }
    if (validAddresses.length >= remainingSlots) {
      cappedCount += 1
      continue
    }
    seen.add(lower)
    validAddresses.push(normalized)
  }

  return { validAddresses, invalidTokens, duplicateCount, cappedCount }
}

export const applyAddressesToPlanState = (params: {
  addressesToAdd: readonly string[]
  prevAddresses: readonly string[]
  prevConfigs: Record<string, AddressPlanItemConfig>
  maxAddresses?: number
  knownLabels?: ReadonlyMap<string, string>
  defaultKinds?: readonly VanityPlanKind[]
  defaultParams?: Partial<VanityPlanTypeParams>
}): { nextAddresses: string[]; nextConfigs: Record<string, AddressPlanItemConfig> } => {
  const seen = new Set(params.prevAddresses.map((a) => a.toLowerCase()))
  const nextAddresses = [...params.prevAddresses]
  const nextConfigs: Record<string, AddressPlanItemConfig> = { ...params.prevConfigs }
  const hasLimit = typeof params.maxAddresses === 'number' && Number.isFinite(params.maxAddresses)
  const mergedParams = params.defaultParams ? normalizePlanTypeParams(params.defaultParams) : undefined
  for (const rawAddr of params.addressesToAdd) {
    const clean = rawAddr.trim()
    const lower = clean.toLowerCase()
    if (!clean || seen.has(lower) || (hasLimit && nextAddresses.length >= (params.maxAddresses ?? 0))) continue
    seen.add(lower)
    nextAddresses.push(clean)
    if (!nextConfigs[lower]) {
      const base = createDefaultAddressPlanConfig(
        params.knownLabels?.get(lower) ?? 'Pasted address',
        params.defaultKinds,
      )
      nextConfigs[lower] = mergedParams ? { ...base, ...mergedParams } : base
    }
  }
  return { nextAddresses, nextConfigs }
}

export const removeAddressesFromPlanState = (params: {
  addressesToRemove: readonly string[]
  prevAddresses: readonly string[]
  prevConfigs: Record<string, AddressPlanItemConfig>
}): { nextAddresses: string[]; nextConfigs: Record<string, AddressPlanItemConfig> } => {
  const removeSet = new Set(params.addressesToRemove.map((a) => a.trim().toLowerCase()).filter(Boolean))
  if (removeSet.size === 0) return { nextAddresses: [...params.prevAddresses], nextConfigs: { ...params.prevConfigs } }
  const nextAddresses = params.prevAddresses.filter((a) => !removeSet.has(a.trim().toLowerCase()))
  const nextConfigs: Record<string, AddressPlanItemConfig> = {}
  for (const [k, v] of Object.entries(params.prevConfigs)) {
    if (!removeSet.has(k.toLowerCase())) nextConfigs[k] = v
  }
  return { nextAddresses, nextConfigs }
}
