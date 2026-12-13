// scripts/test-wallet-picker-wiring.ts — Unit tests verifying inline WalletPickerSection behavior, session persistence, and MongoDB count parity
import {
  shouldCloseMobileLayer,
  isKeyboardOnlyResize,
  type ViewportDimensions,
} from '../lib/mobile-layer-close'
import {
  computeWalletPickerCounts,
  isMongoCountParity,
  readWalletPickerSessionOpen,
  writeWalletPickerSessionOpen,
} from '../lib/wallet-picker-section'
import type { PickableWalletOption } from '../lib/pickable-wallets'

console.log('NOTE: Playwright cannot run in this sandbox (PW_EXIT:1, headless browser binaries not installed).')
console.log('Per RULES.md instructions, visual pass is never claimed. Running offline behavioral verification suite instead.\n')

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

const mockMongoWallets: PickableWalletOption[] = [
  {
    rowKey: 'w-1',
    walletId: '1',
    address: '0x1000000000000000000000000000000000000001',
    label: 'Main Ops',
    chain: 'eth',
    chainFamily: 'evm',
    batchTag: 'main',
    isFunded: true,
    isWatch: false,
    isTracked: false,
    listIds: [],
    storageOrigin: 'mongodb',
  },
  {
    rowKey: 'w-2',
    walletId: '2',
    address: '0x2000000000000000000000000000000000000002',
    label: 'Cold Storage',
    chain: 'eth',
    chainFamily: 'evm',
    batchTag: 'cold',
    isFunded: false,
    isWatch: false,
    isTracked: false,
    listIds: [],
    storageOrigin: 'mongodb',
  },
  {
    rowKey: 'w-3',
    walletId: '3',
    address: '0x3000000000000000000000000000000000000003',
    label: 'Trading Bot',
    chain: 'eth',
    chainFamily: 'evm',
    batchTag: 'bot',
    isFunded: true,
    isWatch: false,
    isTracked: false,
    listIds: [],
    storageOrigin: 'mongodb',
  },
]

const viewportNormal: ViewportDimensions = {
  innerWidth: 390,
  innerHeight: 844,
  visualWidth: 390,
  visualHeight: 844,
}

const viewportKeyboardOpen: ViewportDimensions = {
  innerWidth: 390,
  innerHeight: 844,
  visualWidth: 390,
  visualHeight: 520,
}

interface TestCase {
  name: string
  run: () => boolean
}

const tests: TestCase[] = [
  {
    name: 'Section stays open and never closes when user types in search box (blur/typing event)',
    run: () => {
      const decision = shouldCloseMobileLayer({
        event: 'blur',
        hasFocusedEditableInsideLayer: true,
      })
      return decision.shouldClose === false && decision.reason === 'ignore-blur'
    },
  },
  {
    name: 'Simulated on-screen keyboard resize at 390px preserves section open state',
    run: () => {
      const isHeightOnly = isKeyboardOnlyResize(viewportNormal, viewportKeyboardOpen)
      const decision = shouldCloseMobileLayer({
        event: 'resize',
        prevViewport: viewportNormal,
        nextViewport: viewportKeyboardOpen,
        hasFocusedEditableInsideLayer: true,
      })
      return isHeightOnly === true && decision.shouldClose === false && decision.reason === 'keyboard-open-resize'
    },
  },
  {
    name: 'Simulated inner scroll within the wallet options list preserves section open state',
    run: () => {
      const decision = shouldCloseMobileLayer({
        event: 'scroll',
        scrollInsideLayer: true,
        hasFocusedEditableInsideLayer: false,
      })
      return decision.shouldClose === false && decision.reason === 'inner-scroll'
    },
  },
  {
    name: 'Tapping quick-select buttons or list filters preserves section open state',
    run: () => {
      const decision = shouldCloseMobileLayer({
        event: 'pointerdown',
        targetInLayer: true,
        targetInAnchor: false,
      })
      return decision.shouldClose === false && decision.reason === 'inside-pointerdown'
    },
  },
  {
    name: 'Section open state persists across session via sessionStorage',
    run: () => {
      const storage = createMockStorage()
      const originalWindow = globalThis.window
      globalThis.window = { sessionStorage: storage } as unknown as Window & typeof globalThis

      try {
        writeWalletPickerSessionOpen(true)
        const open1 = readWalletPickerSessionOpen()
        writeWalletPickerSessionOpen(false)
        const open2 = readWalletPickerSessionOpen()
        return open1 === true && open2 === false
      } finally {
        globalThis.window = originalWindow
      }
    },
  },
  {
    name: 'Available wallet count in section strictly matches Wallets page MongoDB count',
    run: () => {
      const totalWalletsPageMongo = 3
      const counts = computeWalletPickerCounts(mockMongoWallets, [])
      const parity = isMongoCountParity(counts.availableCount, totalWalletsPageMongo)
      return parity === true && counts.availableCount === totalWalletsPageMongo
    },
  },
]

let allPassed = true
console.log('Running test-wallet-picker-wiring suite...')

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
console.log(`All ${tests.length} wiring verification tests passed successfully.`)
