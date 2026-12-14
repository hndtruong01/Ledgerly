// scripts/test-wallet-picker-wiring.ts — Offline component test driving WalletPickerSection + real usePickableWallets (151 MongoDB wallets, 26 ETH list, quick-select, zero Sheet calls)
import assert from 'node:assert/strict'
import type React from 'react'
import { hasLoadedSheetWalletsOnce, isSheetWalletsCacheLoading, type PickableWalletOption } from '../lib/pickable-wallets'
import { removeAddressesFromPlanState } from '../lib/vanity-plan/address-input'
import type { AddressPlanItemConfig } from '../lib/vanity-plan/types'
import type { RemoteAddressDto } from '../types/wallet'
import { findButtonByText, flushAsyncTicks, setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const makeAddr = (i: number): string => `0x${(i + 0x1000).toString(16).padStart(40, '0')}`

const ETH_LIST_ID = 'list-eth-address'
const TOTAL_MONGO = 151
const ETH_LIST_COUNT = 26

const mockRemoteDocs: RemoteAddressDto[] = Array.from({ length: TOTAL_MONGO }, (_, i) => ({
  id: `mongo-w-${i + 1}`,
  label: `Vault-${String(i + 1).padStart(3, '0')}`,
  address: makeAddr(i + 1),
  chain: 'ethereum',
  chainFamily: 'evm',
  type: 'seed',
  tracked: false,
  derivationPath: "m/44'/60'/0'/0/0",
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  storageOrigin: 'mongodb',
}))

const ethMemberAddrs = mockRemoteDocs.slice(0, ETH_LIST_COUNT).map((w) => w.address)

interface HarnessApi {
  seedExtra: (addr: string) => void
  getSelected: () => string[]
}

const run = async (): Promise<void> => {
  const dom = setupHappyDomEnv({ width: 1024, height: 840 })
  const originalFetch = globalThis.fetch
  let sheetLoaderCalls = 0
  let mongoAddressesCalls = 0

  Reflect.set(globalThis, 'fetch', async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (url.includes('sheets')) sheetLoaderCalls += 1
    if (url.includes('/api/addresses')) {
      mongoAddressesCalls += 1
      return new Response(JSON.stringify({ addresses: mockRemoteDocs, deletedIds: [], migratedIds: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.includes('/api/settings')) {
      return new Response(JSON.stringify({ settings: { key: 'global', customChains: [], rpcUrls: {}, tokens: [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.includes('/api/secrets/status')) {
      return new Response(JSON.stringify({ ids: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.includes('/api/lists')) {
      return new Response(JSON.stringify({
        ok: true,
        lists: [{ id: ETH_LIST_ID, name: 'ETH Address', color: 'sky', createdAt: '2026-01-01T00:00:00.000Z' }],
        memberships: ethMemberAddrs.map((addr, idx) => ({
          listId: ETH_LIST_ID, walletId: `mongo-w-${idx + 1}`, address: addr, addressLower: addr.toLowerCase(), chain: 'ethereum',
        })),
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.includes('/api/address-book')) {
      return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  })

  const ReactRuntime = (await import('react')).default
  const { flushSync } = await import('react-dom')
  const { createRoot } = await import('react-dom/client')
  const { WalletPickerSection } = await import('../components/vault/wallet-picker-section')

  const Harness = ({ onReady }: { onReady: (api: HarnessApi) => void }): React.ReactElement => {
    const [selected, setSelected] = ReactRuntime.useState<string[]>([])
    const [configs, setConfigs] = ReactRuntime.useState<Record<string, AddressPlanItemConfig>>({})
    const selRef = ReactRuntime.useRef<string[]>(selected)
    selRef.current = selected

    ReactRuntime.useEffect(() => {
      onReady({
        seedExtra: (addr: string) => setSelected((p) => (p.includes(addr) ? p : [...p, addr])),
        getSelected: () => selRef.current,
      })
    }, [onReady])

    return ReactRuntime.createElement(WalletPickerSection, {
      selectedAddresses: selected,
      onToggleAddress: (w: PickableWalletOption) => {
        const lower = w.address.toLowerCase()
        setSelected((p) => (p.some((x) => x.toLowerCase() === lower) ? p.filter((x) => x.toLowerCase() !== lower) : [...p, w.address]))
      },
      onBulkSelect: (ws: readonly PickableWalletOption[]) => {
        setSelected((p) => {
          const seen = new Set(p.map((x) => x.toLowerCase()))
          const added = ws.map((w) => w.address).filter((a) => !seen.has(a.toLowerCase()))
          return [...p, ...added]
        })
      },
      onRemoveAddresses: (toRemove: readonly string[]) => {
        const next = removeAddressesFromPlanState({ addressesToRemove: toRemove, prevAddresses: selected, prevConfigs: configs })
        setSelected(next.nextAddresses)
        setConfigs(next.nextConfigs)
      },
      onClearSelection: () => { setSelected([]); setConfigs({}) },
    })
  }

  try {
    const host = dom.doc.createElement('div')
    dom.doc.body.appendChild(host)
    const harnessRef: { current: HarnessApi | null } = { current: null }
    const root = createRoot(host)
    flushSync(() => { root.render(ReactRuntime.createElement(Harness, { onReady: (a) => { harnessRef.current = a } })) })
    await flushAsyncTicks(80)

    const openBtn = findButtonByText(host, /^Open/)
    assert.ok(openBtn, 'Expected Open toggle button')
    flushSync(() => { openBtn.click() })
    await flushAsyncTicks(50)

    assert.ok(mongoAddressesCalls >= 1, 'Expected usePickableWallets to sync from MongoDB (/api/addresses)')
    const headerText = host.textContent ?? ''
    assert.ok(headerText.includes('0 in plan / 151 available'), `Expected "0 in plan / 151 available", got: ${headerText.slice(0, 120)}`)
    assert.ok(findButtonByText(host, 'Available (151)'), 'Expected Available (151) tab')
    assert.ok(findButtonByText(host, 'In plan (0)'), 'Expected In plan (0) tab')
    assert.equal(host.querySelectorAll('[role="option"]').length, TOTAL_MONGO)
    console.log('PASS: WalletPickerSection renders 151 real MongoDB wallets via usePickableWallets with 151 Available / 0 In plan')

    const selectEl = host.querySelector('select[aria-label="Filter by list"]')
    assert.ok(selectEl instanceof globalThis.HTMLSelectElement, 'Expected list filter select')
    flushSync(() => { triggerReactInputChange(selectEl, ETH_LIST_ID) })
    await flushAsyncTicks(30)
    assert.ok(findButtonByText(host, 'Available (26)'), 'Expected Available (26) after ETH list filter')
    assert.ok(findButtonByText(host, 'In plan (0)'), 'Expected In plan (0) after ETH list filter')
    assert.equal(host.querySelectorAll('[role="option"]').length, ETH_LIST_COUNT)
    console.log('PASS: ETH list filter narrows visible wallets to 26 with Available (26) / In plan (0)')

    const top5Btn = findButtonByText(host, /^Top 5$/)
    const top10Btn = findButtonByText(host, /^Top 10$/)
    const top20Btn = findButtonByText(host, /^Top 20$/)
    const allBtn = findButtonByText(host, /^All$/)
    const topNInput = host.querySelector('input[aria-label="Custom Top N count"]')
    const goBtn = host.querySelector('button[aria-label="Apply custom Top N selection"]')
    assert.ok(top5Btn && top10Btn && top20Btn && allBtn && topNInput instanceof globalThis.HTMLInputElement && goBtn instanceof globalThis.HTMLButtonElement)

    flushSync(() => { top5Btn.click() })
    assert.equal(harnessRef.current?.getSelected().length, 5)
    assert.ok(findButtonByText(host, 'Available (21)') && findButtonByText(host, 'In plan (5)'))

    flushSync(() => { top10Btn.click() })
    assert.equal(harnessRef.current?.getSelected().length, 10)
    assert.ok(findButtonByText(host, 'Available (16)') && findButtonByText(host, 'In plan (10)'))

    flushSync(() => { top20Btn.click() })
    assert.equal(harnessRef.current?.getSelected().length, 20)
    assert.ok(findButtonByText(host, 'Available (6)') && findButtonByText(host, 'In plan (20)'))

    flushSync(() => { triggerReactInputChange(topNInput, '22') })
    flushSync(() => { goBtn.click() })
    assert.equal(harnessRef.current?.getSelected().length, 22)
    assert.ok(findButtonByText(host, 'Available (4)') && findButtonByText(host, 'In plan (22)'))

    flushSync(() => { allBtn.click() })
    assert.equal(harnessRef.current?.getSelected().length, 26)
    assert.ok(findButtonByText(host, 'Available (0)') && findButtonByText(host, 'In plan (26)'))
    console.log('PASS: Quick-select All, Top 5, Top 10, Top 20, custom Top N (22) act on filtered 26-wallet list with live tab counts')

    const nonEthAddr = mockRemoteDocs[150].address
    flushSync(() => { harnessRef.current?.seedExtra(nonEthAddr) })
    assert.equal(harnessRef.current?.getSelected().length, 27)
    const clearBtn = findButtonByText(host, /^Clear$/)
    assert.ok(clearBtn, 'Expected Clear button')
    flushSync(() => { clearBtn.click() })
    assert.deepEqual(harnessRef.current?.getSelected(), [nonEthAddr], 'Clear must remove only the 26 filtered ETH wallets and preserve outside selections')
    assert.ok(findButtonByText(host, 'Available (26)') && findButtonByText(host, 'In plan (0)'))
    console.log('PASS: Quick-select Clear removes only filtered ETH wallets while preserving selections outside the filter')

    assert.equal(sheetLoaderCalls, 0, 'Sheet fetch must never be called')
    assert.equal(hasLoadedSheetWalletsOnce(), false)
    assert.equal(isSheetWalletsCacheLoading(), false)
    console.log('PASS: Zero Google Sheet loader calls during WalletPickerSection mount, filtering, and selection')

    root.unmount()
    await flushAsyncTicks(30)
  } finally {
    Reflect.set(globalThis, 'fetch', originalFetch)
    dom.cleanup()
  }
}

void run()
