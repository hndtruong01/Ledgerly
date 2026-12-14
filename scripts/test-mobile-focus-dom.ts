// scripts/test-mobile-focus-dom.ts — Happy-DOM component tests for WalletPickerSection and PickFromWallets (pointerdown inside/outside, search typing, keyboard resize, open state & focus)
import assert from 'node:assert/strict'
import { findButtonByText, flushAsyncTicks, setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const MOCK_WALLETS = Array.from({ length: 12 }, (_, idx) => ({
  id: `w-${idx + 1}`,
  label: idx === 0 ? 'Alpha-Treasury' : idx === 1 ? 'Beta-Hot' : `Vault-${idx + 1}`,
  address: `0x${(idx + 0x1000).toString(16).padStart(40, '0')}`,
  chain: 'ethereum', chainFamily: 'evm', type: 'seed', tracked: false, batchTag: 'MobileTest',
  derivationPath: "m/44'/60'/0'/0/0", createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z', storageOrigin: 'mongodb',
}))

const installMockFetch = (): (() => void) => {
  const prevFetch = globalThis.fetch
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  const mockFetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (url.includes('/api/addresses')) return json({ addresses: MOCK_WALLETS, deletedIds: [], migratedIds: [] })
    if (url.includes('/api/settings')) return json({ settings: { key: 'global', customChains: [], rpcUrls: {}, tokens: [] } })
    if (url.includes('/api/secrets/status')) return json({ ids: [] })
    if (url.includes('/api/lists')) return json({ ok: true, lists: [], memberships: [] })
    if (url.includes('/api/address-book')) return json({ items: [] })
    return json({ ok: true })
  }
  Reflect.set(globalThis, 'fetch', mockFetch)
  return () => { Reflect.set(globalThis, 'fetch', prevFetch) }
}

const dispatchPointerDown = (target: HTMLElement): void => {
  const EventCtor = globalThis.PointerEvent ?? globalThis.MouseEvent
  target.dispatchEvent(new EventCtor('pointerdown', { bubbles: true, cancelable: true }))
}

const run = async (): Promise<void> => {
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const restoreFetch = installMockFetch()
  const passes: string[] = []

  try {
    Reflect.set(globalThis.window, 'matchMedia', (query: string) => ({
      matches: query.includes('coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {},
    }))
    const React = (await import('react')).default
    const { flushSync } = await import('react-dom')
    const ReactDOMClient = await import('react-dom/client')
    const { useWalletStore } = await import('../store/wallets')
    const { WalletPickerSection } = await import('../components/vault/wallet-picker-section')
    const { PickFromWallets } = await import('../components/vault/pick-from-wallets')

    await useWalletStore.getState().syncWithMongo()
    await flushAsyncTicks(40)

    const host = dom.doc.createElement('div')
    const outsideEl = dom.doc.createElement('button')
    outsideEl.textContent = 'Outside Spot'
    dom.doc.body.appendChild(host); dom.doc.body.appendChild(outsideEl)

    // 1. WalletPickerSection tests
    const root1 = ReactDOMClient.createRoot(host)
    const SectionHarness = (): React.ReactElement => {
      const [selected, setSelected] = React.useState<string[]>([])
      return React.createElement(WalletPickerSection, {
        selectedAddresses: selected,
        onToggleAddress: (w) => setSelected((p) => p.includes(w.address) ? p.filter((a) => a !== w.address) : [...p, w.address]),
        onBulkSelect: (ws) => setSelected((p) => Array.from(new Set([...p, ...ws.map((w) => w.address)]))),
        onClearSelection: () => setSelected([]),
      })
    }
    flushSync(() => { root1.render(React.createElement(SectionHarness)) })
    await flushAsyncTicks(80)

    const openBtn = findButtonByText(host, /^Open$/)
    assert.ok(openBtn, 'WalletPickerSection Open button exists')
    flushSync(() => { openBtn.click() })
    await flushAsyncTicks(40)

    const secSearch = host.querySelector('input[placeholder*="Search MongoDB"]')
    assert.ok(secSearch instanceof globalThis.HTMLInputElement, 'WalletPickerSection search input rendered')
    secSearch.focus()
    assert.equal(dom.doc.activeElement, secSearch, 'WalletPickerSection search input focused')

    dispatchPointerDown(secSearch)
    await flushAsyncTicks(20)
    assert.ok(findButtonByText(host, /Done \(/), 'WalletPickerSection stays open on pointerdown inside')
    assert.equal(dom.doc.activeElement, secSearch, 'WalletPickerSection keeps focus on pointerdown inside')
    passes.push('PASS: WalletPickerSection stays open and keeps input focus on pointerdown inside')

    flushSync(() => { triggerReactInputChange(secSearch, 'Alpha') })
    await flushAsyncTicks(60)
    assert.equal(secSearch.value, 'Alpha')
    assert.equal(dom.doc.activeElement, secSearch, 'WalletPickerSection keeps focus while typing search')
    assert.ok(host.textContent?.includes('Alpha-Treasury'), 'WalletPickerSection filters rows on search')
    passes.push('PASS: WalletPickerSection filters search without losing input focus')

    dom.setVisualViewportHeight(520)
    await flushAsyncTicks(40)
    assert.ok(findButtonByText(host, /Done \(/), 'WalletPickerSection stays open on keyboard resize')
    assert.equal(dom.doc.activeElement, secSearch, 'WalletPickerSection retains input focus on keyboard resize')
    passes.push('PASS: WalletPickerSection stays open and retains focus on simulated keyboard resize')

    dispatchPointerDown(outsideEl)
    await flushAsyncTicks(25)
    assert.ok(findButtonByText(host, /Done \(/), 'WalletPickerSection inline section ignores outside pointerdown')
    passes.push('PASS: WalletPickerSection inline section remains open on pointerdown outside')
    root1.unmount(); await flushAsyncTicks(30)

    // 2. PickFromWallets portal mode (useMobileLayer) tests
    dom.setVisualViewportHeight(844)
    const root2 = ReactDOMClient.createRoot(host)
    let pickedPortalAddr = ''
    flushSync(() => { root2.render(React.createElement(PickFromWallets, { onSelect: (w) => { pickedPortalAddr = w.address } })) })
    await flushAsyncTicks(60)

    const triggerPortal = findButtonByText(host, /Pick from Wallets/)
    assert.ok(triggerPortal, 'PickFromWallets portal trigger button exists')
    flushSync(() => { triggerPortal.click() })
    await flushAsyncTicks(40)

    const dialog = dom.doc.body.querySelector('[role="dialog"][aria-label="Pick from saved wallets"]')
    assert.ok(dialog instanceof globalThis.HTMLElement, 'PickFromWallets portal dialog opened')
    const portalSearch = dialog.querySelector('input[type="text"]')
    assert.ok(portalSearch instanceof globalThis.HTMLInputElement, 'PickFromWallets search input rendered')
    portalSearch.focus()
    assert.equal(dom.doc.activeElement, portalSearch, 'PickFromWallets search input focused')

    dispatchPointerDown(portalSearch)
    await flushAsyncTicks(25)
    assert.ok(dom.doc.body.querySelector('[role="dialog"][aria-label="Pick from saved wallets"]'), 'PickFromWallets stays open on pointerdown inside')
    assert.equal(dom.doc.activeElement, portalSearch, 'PickFromWallets keeps focus on pointerdown inside')
    passes.push('PASS: PickFromWallets (portal) stays open and keeps input focus on pointerdown inside')

    flushSync(() => { triggerReactInputChange(portalSearch, 'Beta') })
    await flushAsyncTicks(40)
    assert.equal(portalSearch.value, 'Beta')
    assert.equal(dom.doc.activeElement, portalSearch, 'PickFromWallets keeps focus while typing search')
    assert.ok(dialog.textContent?.includes('Beta-Hot'), 'PickFromWallets filters rows while typing')
    passes.push('PASS: PickFromWallets (portal) filters search without losing input focus')

    dom.setVisualViewportHeight(520)
    await flushAsyncTicks(40)
    assert.ok(dom.doc.body.querySelector('[role="dialog"][aria-label="Pick from saved wallets"]'), 'PickFromWallets stays open on keyboard resize')
    assert.equal(dom.doc.activeElement, portalSearch, 'PickFromWallets retains search input focus on keyboard resize')
    passes.push('PASS: PickFromWallets (portal) stays open and retains focus on simulated keyboard resize')

    dispatchPointerDown(outsideEl)
    await flushAsyncTicks(30)
    assert.equal(dom.doc.body.querySelector('[role="dialog"][aria-label="Pick from saved wallets"]'), null, 'PickFromWallets closes on pointerdown outside')
    assert.equal(pickedPortalAddr, '', 'no unintended selection happened')
    passes.push('PASS: PickFromWallets (portal) closes cleanly on pointerdown outside')
    root2.unmount(); await flushAsyncTicks(30)

    // 3. PickFromWallets inline mode test
    dom.setVisualViewportHeight(844)
    const root3 = ReactDOMClient.createRoot(host)
    flushSync(() => { root3.render(React.createElement(PickFromWallets, { inline: true, onSelect: () => {} })) })
    await flushAsyncTicks(60)

    const triggerInline = findButtonByText(host, /Pick from Wallets/)
    assert.ok(triggerInline)
    flushSync(() => { triggerInline.click() })
    await flushAsyncTicks(40)

    assert.equal(dom.doc.body.querySelector('[role="dialog"][aria-label="Pick from saved wallets"]'), null, 'Inline PickFromWallets does not spawn portal')
    const region = host.querySelector('[role="region"][aria-label="Pick from saved wallets"]')
    assert.ok(region instanceof globalThis.HTMLElement, 'Inline PickFromWallets renders inline region')
    const inlineSearch = region.querySelector('input[type="text"]')
    assert.ok(inlineSearch instanceof globalThis.HTMLInputElement)
    inlineSearch.focus()
    flushSync(() => { triggerReactInputChange(inlineSearch, 'Alpha') })
    dom.setVisualViewportHeight(520)
    dispatchPointerDown(outsideEl)
    await flushAsyncTicks(40)
    assert.ok(host.querySelector('[role="region"][aria-label="Pick from saved wallets"]'), 'Inline PickFromWallets stays open on keyboard resize and outside pointerdown')
    assert.equal(dom.doc.activeElement, inlineSearch, 'Inline PickFromWallets retains focus across typing, resize, and outside pointerdown')
    passes.push('PASS: PickFromWallets (inline) stays open and keeps focus across typing, keyboard resize, and outside pointerdown')
    root3.unmount(); await flushAsyncTicks(30)

    for (const line of passes) console.log(line)
  } finally {
    restoreFetch()
    dom.cleanup()
  }
}

void run()
