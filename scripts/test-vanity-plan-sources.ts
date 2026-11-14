// scripts/test-vanity-plan-sources.ts — Pure unit tests for Address Plan MongoDB/Sheet source counts/filter and pasted 0x addresses
import type { PickableWalletOption } from '../lib/pickable-wallets'
import {
  applyAddressesToPlanState,
  buildPlan,
  computePickableSourceCounts,
  filterPickableBySource,
  MAX_PLAN_ADDRESSES,
  parsePastedEvmAddresses,
} from '../lib/vanity-plan'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`FAIL: ${msg}`)
}

const makeOpt = (addr: string, label: string, storageOrigin?: 'mongodb' | 'sheet'): PickableWalletOption => ({
  rowKey: `evm:${addr.toLowerCase()}`,
  walletId: addr,
  address: addr,
  label,
  chain: 'ethereum',
  chainFamily: 'evm',
  batchTag: 'V',
  isFunded: false,
  isWatch: false,
  isTracked: false,
  listIds: [],
  ...(storageOrigin ? { storageOrigin } : {}),
})

const A1 = '0xdeadbeefcafebabe111122223333444455556666'
const A2 = '0x1234567890abcdef1234567890abcdef12345678'
const A3 = '0xaaaa0000bbbb1111cccc2222dddd3333eeee4444'

const options: PickableWalletOption[] = [
  makeOpt(A1, 'Mongo-1', 'mongodb'),
  makeOpt(A2, 'Sheet-1', 'sheet'),
  makeOpt(A3, 'Sheet-2', 'sheet'),
]

const counts = computePickableSourceCounts(options)
assert(counts.total === 3 && counts.mongodb === 1 && counts.sheet === 2, `Unexpected counts: ${JSON.stringify(counts)}`)
assert(filterPickableBySource(options, 'all').length === 3, 'All filter should return 3')
assert(filterPickableBySource(options, 'mongodb').length === 1, 'MongoDB filter should return 1')
assert(filterPickableBySource(options, 'sheet').length === 2, 'Sheet filter should return 2')

const parsed = parsePastedEvmAddresses(`${A1}, badaddr ${A2.toUpperCase()}\n${A2} 0x123`, [A1], MAX_PLAN_ADDRESSES)
assert(parsed.validAddresses.length === 1 && parsed.validAddresses[0] === `0x${A2.slice(2).toUpperCase()}`, 'Should accept 1 new valid 0x address')
assert(parsed.duplicateCount === 2, `Expected 2 duplicates (existing + repeat in paste), got ${parsed.duplicateCount}`)
assert(parsed.invalidTokens.length === 2, `Expected 2 invalid tokens, got ${parsed.invalidTokens.length}`)

const knownLabels = new Map<string, string>([[A2.toLowerCase(), 'Sheet-1']])
const applied = applyAddressesToPlanState({
  addressesToAdd: [A2, A3],
  prevAddresses: [],
  prevConfigs: {},
  maxAddresses: MAX_PLAN_ADDRESSES,
  knownLabels,
})
assert(applied.nextAddresses.length === 2, 'Expected 2 addresses in plan state')
assert(applied.nextConfigs[A2.toLowerCase()]?.addressLabel === 'Sheet-1', 'Expected known Sheet label preserved')
assert(applied.nextConfigs[A3.toLowerCase()]?.addressLabel === 'Pasted address', 'Expected Pasted address fallback label')

const plan = buildPlan(applied.nextAddresses, applied.nextConfigs, { speed: 100_000 })
assert(plan.patterns.length > 0 && plan.patterns.every((p) => p.feasibility.positionCount <= 9 && !p.feasibility.blocked), 'Built plan must produce valid patterns obeying 9-pos block')

console.log('PASS: Address Plan source filter & multi-address paste unit tests passed.')
