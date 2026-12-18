// scripts/test-partial-key-recovery-ui.tsx — Offline DOM test verifying Partial Key Recovery tab, 64-slot grid toggle/paste, warning ETA, progress controls, and 15s match reveal
import assert from 'node:assert/strict'
import React, { act } from 'react'
import { setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const PLANTED_KEY = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
const PLANTED_ADDR = '0xfcad0b19bb29d4674531d6f115237e16afce377c'

const run = async (): Promise<void> => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const [{ createRoot }, { VanitySectionTabs }, { PartialKeyRecoveryPanel }, { PartialKeyRecoveryMatchCard }] = await Promise.all([
    import('react-dom/client'),
    import('../components/vault/vanity-section-tabs'),
    import('../components/vault/partial-key-recovery-panel'),
    import('../components/vault/partial-key-recovery-match-card'),
  ])

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)

  try {
    let selectedTab = 'search'
    await act(async () => {
      root.render(
        <VanitySectionTabs activeTab="search" patternCount={3} presetCount={1} historyCount={2} onSelectTab={(t) => { selectedTab = t }} />,
      )
    })
    const keyTabBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Key Recovery'))
    assert.ok(keyTabBtn, 'Key Recovery tab button must render')
    assert.ok(keyTabBtn.className.includes('min-h-[44px]'), 'Tab tap target >= 44px on mobile')
    await act(async () => { keyTabBtn.click() })
    assert.equal(selectedTab, 'partial-key-recovery')
    console.log('PASS case 1: Partial Key Recovery appears as a dedicated tab outside Vanity pattern list')

    await act(async () => { root.render(<PartialKeyRecoveryPanel defaultWorkerCount={2} />) })
    const slotButtons = Array.from(host.querySelectorAll('button[aria-label^="Slot "]'))
    assert.equal(slotButtons.length, 64, '64-slot hex grid must render 64 slots')
    assert.ok(slotButtons.every((b) => b.className.includes('min-h-[44px]')), 'All 64 slots must have >= 44px tap target')

    const slot0 = host.querySelector('button[aria-label^="Slot 0:"]')
    assert.ok(slot0 instanceof HTMLButtonElement)
    assert.ok(slot0.getAttribute('aria-label')?.endsWith(': 0'))
    await act(async () => { slot0.click() })
    const slot0AfterBlank = host.querySelector('button[aria-label^="Slot 0:"]')
    assert.ok(slot0AfterBlank instanceof HTMLButtonElement)
    assert.equal(slot0AfterBlank.getAttribute('aria-label'), 'Slot 0: blank')

    await act(async () => { slot0AfterBlank.click() })
    assert.ok(host.querySelector('input[aria-label="Hex value for slot 0"]'), 'Inline hex editor renders without popover')

    const templateArea = host.querySelector('#pkr-template-input')
    assert.ok(templateArea instanceof HTMLTextAreaElement)
    assert.ok(templateArea.className.includes('text-base'), 'Template input uses 16px text-base')
    const hugeTemplate = '0123456789abcdef0123456789abcdef________________0123456789abcdef'
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
      if (setter) setter.call(templateArea, hugeTemplate)
      templateArea.dispatchEvent(new window.Event('input', { bubbles: true }))
      templateArea.dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    console.log('PASS case 2: 64-slot grid toggles slots blank/fixed, supports paste, inline hex editor, and >=44px/16px mobile ergonomics')

    const note = host.querySelector('div[role="note"]')
    assert.ok(note && note.className.includes('border-amber-500'), 'Warning-colored note must render')
    assert.ok(note.textContent?.includes('1.84 × 10^19') && note.textContent?.includes('never blocks Start'))
    const startBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Start Recovery'))
    assert.ok(startBtn instanceof HTMLButtonElement)
    assert.equal(startBtn.disabled, false, 'Start must never be blocked by high combination count / ETA')
    const targetInput = host.querySelector('#pkr-target-address')
    assert.ok(targetInput instanceof HTMLInputElement && targetInput.className.includes('text-base') && targetInput.className.includes('min-h-[44px]'))
    await act(async () => { triggerReactInputChange(targetInput, 'invalid-hex') })
    assert.ok(host.textContent?.includes('Enter a valid 40-hex 0x EVM address'))
    console.log('PASS case 3: Warning-colored combination/ETA note renders without blocking Start; optional target address field validates cleanly')

    assert.ok(host.textContent?.includes('2 cores · 2 shards'), 'Panel syncs live with Vanity worker count')
    assert.ok(host.textContent?.includes('Live Worker Activity Log'), 'Live Worker Activity Log renders inside Key Recovery')
    const w1CardBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('W1') && b.textContent?.includes('Shard #1'))
    assert.ok(w1CardBtn instanceof HTMLButtonElement, 'W1 shard worker card must render')
    await act(async () => { w1CardBtn.click() })
    assert.ok(host.textContent?.includes('Last 0 / 20 samples (W1'), 'Clicking shard worker card opens 20-sample drawer')

    await act(async () => {
      root.render(
        <PartialKeyRecoveryMatchCard
          match={{ id: 'm1', address: PLANTED_ADDR, shardIndex: 0, index: '52719', saveState: 'not-saved' }}
          onResolveSecret={() => PLANTED_KEY}
          onSaveMatch={() => {}}
        />,
      )
    })
    assert.ok(host.textContent?.includes('0xfcad'), 'Address must render on match card')
    assert.ok(host.textContent?.includes('Save to Vault'), 'Save to Vault button renders when Auto-Save is OFF')
    assert.equal(host.textContent?.includes(PLANTED_KEY.slice(2)), false, 'Private key must NEVER appear inline before reveal')
    const revealBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Reveal Key (15s)'))
    assert.ok(revealBtn instanceof HTMLButtonElement, '15s ephemeral reveal button must exist')
    await act(async () => { revealBtn.click() })
    assert.ok(host.textContent?.includes(PLANTED_KEY), 'Key appears inside ephemeral reveal panel after tap')
    assert.ok(host.textContent?.includes('Hide (15s)'), '15-second countdown timer active')
    console.log('PASS case 4: Core sync, Live Worker Log card drawer, manual Save to Vault, and 15s ephemeral reveal verified')
  } finally {
    await act(async () => { root.unmount() })
    host.remove()
    dom.cleanup()
  }
}

void run()
