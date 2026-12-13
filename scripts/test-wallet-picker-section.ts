// scripts/test-wallet-picker-section.ts — Unit tests for inline WalletPickerSection state persistence, tab filtering, and MongoDB parity
import {
  computeWalletPickerCounts,
  filterOptionsByPickerTab,
  isMongoCountParity,
  readWalletPickerSessionOpen,
  WALLET_PICKER_SECTION_SESSION_KEY,
  writeWalletPickerSessionOpen,
} from '../lib/wallet-picker-section'
import type { PickableWalletOption } from '../lib/pickable-wallets'

interface MockStorage {
  getItem: (k: string) => string | null
  setItem: (k: string, v: string) => void
  removeItem: (k: string) => void
}

const createMockStorage = (): MockStorage => {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}

const mockWallets: PickableWalletOption[] = [
  {
    rowKey: 'mongo-1',
    walletId: 'w-1',
    address: '0x1111111111111111111111111111111111111111',
    label: 'Primary Treasury',
    chain: 'eth',
    chainFamily: 'evm',
    batchTag: 'vault',
    isFunded: true,
    isWatch: false,
    isTracked: false,
    listIds: [],
    storageOrigin: 'mongodb',
  },
  {
    rowKey: 'mongo-2',
    walletId: 'w-2',
    address: '0x2222222222222222222222222222222222222222',
    label: 'Staking Wallet',
    chain: 'eth',
    chainFamily: 'evm',
    batchTag: 'staking',
    isFunded: false,
    isWatch: false,
    isTracked: false,
    listIds: [],
    storageOrigin: 'mongodb',
  },
  {
    rowKey: 'mongo-3',
    walletId: 'w-3',
    address: '0x3333333333333333333333333333333333333333',
    label: 'Cold Reserve',
    chain: 'eth',
    chainFamily: 'evm',
    batchTag: 'reserve',
    isFunded: true,
    isWatch: true,
    isTracked: true,
    listIds: [],
    storageOrigin: 'mongodb',
  },
]

interface TestCase {
  name: string
  run: () => boolean
}

const tests: TestCase[] = [
  {
    name: 'filterOptionsByPickerTab correctly separates available wallets',
    run: () => {
      const selectedSet = new Set(['0x1111111111111111111111111111111111111111'])
      const available = filterOptionsByPickerTab(mockWallets, selectedSet, 'available')
      return (
        available.length === 2 &&
        available.every((w) => w.address !== '0x1111111111111111111111111111111111111111')
      )
    },
  },
  {
    name: 'filterOptionsByPickerTab correctly filters in-plan wallets',
    run: () => {
      const selectedSet = new Set(['0x1111111111111111111111111111111111111111'])
      const inPlan = filterOptionsByPickerTab(mockWallets, selectedSet, 'in_plan')
      return (
        inPlan.length === 1 &&
        inPlan[0]?.address === '0x1111111111111111111111111111111111111111'
      )
    },
  },
  {
    name: 'computeWalletPickerCounts accurately calculates inPlan and available counts',
    run: () => {
      const counts = computeWalletPickerCounts(mockWallets, [
        '0x1111111111111111111111111111111111111111',
      ])
      return (
        counts.inPlanCount === 1 &&
        counts.availableCount === 2 &&
        counts.totalMongoCount === 3
      )
    },
  },
  {
    name: 'isMongoCountParity asserts exact match between available and Wallets MongoDB count',
    run: () => isMongoCountParity(3, 3) === true && isMongoCountParity(3, 2) === false,
  },
  {
    name: 'session storage helper writes and reads open state correctly',
    run: () => {
      const storage = createMockStorage()
      const originalWindow = globalThis.window
      // Emulate window.sessionStorage
      const mockWindow = { sessionStorage: storage }
      globalThis.window = mockWindow as unknown as Window & typeof globalThis

      try {
        writeWalletPickerSessionOpen(true)
        const openVal = readWalletPickerSessionOpen()
        const storedDirect = storage.getItem(WALLET_PICKER_SECTION_SESSION_KEY)
        writeWalletPickerSessionOpen(false)
        const closedVal = readWalletPickerSessionOpen()
        return openVal === true && storedDirect === 'true' && closedVal === false
      } finally {
        globalThis.window = originalWindow
      }
    },
  },
]

let allPassed = true
console.log('Running test-wallet-picker-section...')

for (const t of tests) {
  const ok = t.run()
  if (ok) {
    console.log(`PASS: ${t.name}`)
  } else {
    console.error(`FAIL: ${t.name}`)
    allPassed = false
  }
}

if (!allPassed) {
  process.exit(1)
}
console.log(`All ${tests.length} tests passed successfully.`)
