// lib/vanity-plan/slot-allocation.ts — Per-address occupied slot computation, free-slot Fixed allocation, clamping notes, and 40-slot map
import { isValidAddressBody, normalizeAddressBody } from '@/lib/vanity-positions'
import {
  clampFixedCount, clampOverlapPercent, clampPlanLen, orderFixedCandidatePool,
  resolveContainsOffset, selectEligibleFromOrdered,
} from './slot-ordering'
import type {
  AddressPlanItemConfig, AddressPlanSlotAllocation, PlanContainsMode,
  PlanOverlapMode, PlanSlotInfo, PlanSlotRole, VanityPlanKind,
} from './types'

const TOTAL_SLOTS = 40

export const computeAddressSlotAllocation = (
  rawAddress: string,
  cfg: AddressPlanItemConfig,
  allWallets?: readonly string[],
): AddressPlanSlotAllocation => {
  const body = normalizeAddressBody(rawAddress).toLowerCase()
  const safeBody = isValidAddressBody(body) ? body : '0'.repeat(TOTAL_SLOTS)
  const address = `0x${safeBody}`
  const enabled = cfg.enabledKinds
  const overlapMode: PlanOverlapMode = cfg.overlapMode ?? 'avoid'
  const overlapMaxPercent = clampOverlapPercent(cfg.overlapMaxPercent, 25)
  const rolesBySlot: VanityPlanKind[][] = Array.from({ length: TOTAL_SLOTS }, () => [])
  const addRole = (slot: number, kind: VanityPlanKind): void => {
    if (slot >= 0 && slot < TOTAL_SLOTS && !rolesBySlot[slot]?.includes(kind)) rolesBySlot[slot]?.push(kind)
  }

  if (enabled.includes('prefix')) {
    const len = clampPlanLen(cfg.prefixLen, 4, 12)
    for (let i = 0; i < len; i += 1) addRole(i, 'prefix')
  }
  if (enabled.includes('suffix')) {
    const len = clampPlanLen(cfg.suffixLen, 4, 12)
    for (let i = TOTAL_SLOTS - len; i < TOTAL_SLOTS; i += 1) addRole(i, 'suffix')
  }
  if (enabled.includes('both')) {
    const pLen = clampPlanLen(cfg.bothPrefixLen, 2, 12)
    const sLen = clampPlanLen(cfg.bothSuffixLen, 2, 12)
    for (let i = 0; i < pLen; i += 1) addRole(i, 'both')
    for (let i = TOTAL_SLOTS - sLen; i < TOTAL_SLOTS; i += 1) addRole(i, 'both')
  }

  const occupiedBeforeContains = new Set<number>()
  for (let s = 0; s < TOTAL_SLOTS; s += 1) if ((rolesBySlot[s]?.length ?? 0) > 0) occupiedBeforeContains.add(s)

  let containsOffset: number | null = null
  const containsSlots: number[] = []
  if (enabled.includes('contains')) {
    const cLen = clampPlanLen(cfg.containsLen, 4, 12)
    const cMode: PlanContainsMode = cfg.containsMode === 'random' ? 'random' : 'middle'
    containsOffset = resolveContainsOffset({
      len: cLen, mode: cMode, seed: Math.floor(cfg.containsSeed ?? 1337),
      explicitOffset: cfg.containsOffset, occupiedBeforeContains, overlapMode,
    })
    for (let i = 0; i < cLen; i += 1) { const slot = containsOffset + i; containsSlots.push(slot); addRole(slot, 'contains') }
  }

  const occupiedSet = new Set<number>(), occupiedSlots: number[] = [], freeSlots: number[] = [], occupyingKinds: VanityPlanKind[] = []
  for (let s = 0; s < TOTAL_SLOTS; s += 1) {
    const list = rolesBySlot[s] ?? []
    if (list.length > 0) {
      occupiedSet.add(s); occupiedSlots.push(s)
      for (const k of list) if (!occupyingKinds.includes(k)) occupyingKinds.push(k)
    } else freeSlots.push(s)
  }

  const reqFixed = clampFixedCount(cfg.fixedCount, 4)
  const style = cfg.fixedStrategy ?? 'inner'
  const skippedCustomOverlapSlots: number[] = []
  let fixedSlots: number[] = [], wasFixedClamped = false, clampNote: string | undefined

  if (enabled.includes('fixed-positions')) {
    const basePool = overlapMode === 'avoid' ? freeSlots : Array.from({ length: TOTAL_SLOTS }, (_, i) => i)
    if (style === 'custom' || style === 'manual') {
      const validCustom: number[] = []
      for (const s of cfg.fixedManualSlots ?? []) if (Number.isInteger(s) && s >= 0 && s < TOTAL_SLOTS && !validCustom.includes(s)) validCustom.push(s)
      if (overlapMode === 'avoid') for (const s of validCustom) if (occupiedSet.has(s)) skippedCustomOverlapSlots.push(s)
      fixedSlots = selectEligibleFromOrdered(validCustom, Math.min(reqFixed, 9), occupiedSet, overlapMode, overlapMaxPercent)
      if (skippedCustomOverlapSlots.length > 0) {
        wasFixedClamped = true
        clampNote = `Skipped custom slot(s) ${skippedCustomOverlapSlots.join(', ')} used by active types (${fixedSlots.length} kept)`
      } else if (fixedSlots.length === 0) {
        wasFixedClamped = true; clampNote = 'No valid custom slots (0–39) configured'
      }
    } else {
      const ordered = orderFixedCandidatePool({
        style, basePool, freeSlots, occupiedSet, reqFixed,
        fixedSeed: Math.floor(cfg.fixedSeed ?? 1337),
        blockStart: Math.max(0, Math.min(39, Math.floor(cfg.fixedBlockStart ?? 0))),
        body: safeBody, caseSensitive: cfg.caseSensitive, allWallets,
      })
      fixedSlots = selectEligibleFromOrdered(ordered, reqFixed, occupiedSet, overlapMode, overlapMaxPercent)
      if (fixedSlots.length < reqFixed) {
        wasFixedClamped = true
        clampNote = `Clamped Fixed from ${reqFixed} to ${fixedSlots.length} (${freeSlots.length} free slot${freeSlots.length === 1 ? '' : 's'} left)`
      }
    }
    for (const s of fixedSlots) addRole(s, 'fixed-positions')
  }

  const slots: PlanSlotInfo[] = Array.from({ length: TOTAL_SLOTS }, (_, slot) => {
    const list = rolesBySlot[slot] ?? []
    let role: PlanSlotRole = 'free'
    if (list.includes('both')) role = 'both'
    else if (list.includes('prefix')) role = 'prefix'
    else if (list.includes('suffix')) role = 'suffix'
    else if (list.includes('contains')) role = 'contains'
    else if (list.includes('fixed-positions')) role = 'fixed'
    return { slot, char: safeBody[slot] ?? '0', role, occupiedBy: [...list] }
  })

  const occupiedLabels = occupyingKinds.map((k) => k === 'prefix' ? 'Prefix' : k === 'suffix' ? 'Suffix' : k === 'both' ? 'Both' : 'Contains')
  const skipNote = occupiedLabels.length === 0 ? undefined
    : overlapMode === 'avoid' ? `Skips positions used by ${occupiedLabels.join(', ')}`
    : overlapMode === 'up-to' ? `Allows up to ${overlapMaxPercent}% overlap with ${occupiedLabels.join(', ')}`
    : `Overlap allowed with ${occupiedLabels.join(', ')} (subsets dropped)`

  return {
    address, occupiedSlots, containsSlots, containsOffset, fixedSlots, freeSlots, slots,
    requestedFixedCount: reqFixed, actualFixedCount: fixedSlots.length, wasFixedClamped,
    skippedCustomOverlapSlots, ...(clampNote ? { clampNote } : {}), ...(skipNote ? { skipNote } : {}),
  }
}
