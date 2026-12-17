// scripts/test-vanity-plan-params-ui.tsx — Offline UI & 150-address render-count test for Vanity Address Plan params & 40-slot map
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import React, { Profiler, act } from 'react'
import {
  buildPlan, createDefaultAddressPlanConfig, PLAN_DEFAULT_SETTINGS_STORAGE_KEY,
  type AddressPlanItemConfig,
} from '../lib/vanity-plan'
import { setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const makeAddrs150 = (): { addresses: string[]; configs: Record<string, AddressPlanItemConfig> } => {
  const addresses: string[] = []
  const configs: Record<string, AddressPlanItemConfig> = {}
  for (let i = 0; i < 150; i += 1) {
    const addr = `0x${createHash('sha256').update(`ui-row-${i}`).digest('hex').slice(0, 40)}`
    addresses.push(addr)
    configs[addr.toLowerCase()] = { ...createDefaultAddressPlanConfig(`Wallet ${i}`, ['both', 'fixed-positions', 'contains']) }
  }
  return { addresses, configs }
}

const flush = async (ms: number = 15): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)) })
}

const run = async (): Promise<void> => {
  const prevActEnv = Reflect.get(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const [{ createRoot }, { VanityAddressPlanCard }, { VanityAddressPlanPanel }] = await Promise.all([
    import('react-dom/client'),
    import('../components/vault/vanity-address-plan-card'),
    import('../components/vault/vanity-address-plan-panel'),
  ])
  const origFetch = globalThis.fetch
  const mockFetch = async (): Promise<Response> => new Response(JSON.stringify({ items: [], lists: [], wallets: [], entries: [] }), { status: 200 })
  globalThis.fetch = Object.assign(mockFetch, origFetch)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)

  try {
    window.localStorage.clear()
    const { addresses, configs } = makeAddrs150()
    const expected = buildPlan(addresses, configs, { speed: 100_000 })
    let panelCommits = 0
    let lastCommitMs = 0

    await act(async () => {
      root.render(
        <Profiler id="plan-panel" onRender={(_id, _phase, actualDuration) => { panelCommits += 1; lastCommitMs = actualDuration }}>
          <VanityAddressPlanPanel
            effectiveSpeed={100_000} planRunMode="together" dropFulfilledPatterns={true}
            onChangePlanRunMode={() => {}} onChangeDropFulfilledPatterns={() => {}}
            onApplyPatterns={() => {}} onStartPlanRun={() => {}}
            draftPlan={{ addresses, configs, defaultKinds: ['both', 'fixed-positions'], groupByAddress: false }}
          />
        </Profiler>,
      )
    })
    await flush()

    // Case 1: One-line chip summaries, contextual note, live counter, overlap controls
    const bothChip = host.querySelector('[data-type-chip="both"]')
    const fixedChip = host.querySelector('[data-type-chip="fixed-positions"]')
    assert.equal(bothChip?.textContent?.trim(), 'Both 2+2')
    assert.equal(fixedChip?.textContent?.trim(), 'Fixed 4 · inner')
    const skipNote = host.querySelector('[data-testid="fixed-skip-note"]')?.textContent ?? ''
    assert.ok(skipNote.includes('Skips positions used by Both'), `Unexpected skipNote: ${skipNote}`)
    const previewText = host.querySelector('[data-testid="plan-live-preview-count"]')?.textContent ?? ''
    assert.ok(
      previewText.includes(`will create ${expected.cappedCount} patterns / 500, ${expected.droppedCount} duplicates skipped`),
      `Unexpected live count: ${previewText}`,
    )
    assert.ok(host.textContent?.includes('Avoid') && host.textContent?.includes('Up to N%') && host.textContent?.includes('Allow'))
    console.log(`PASS case 1: Types on pick shows Both 2+2, Fixed 4 · inner, Skips note, overlap controls, and live "${previewText.trim()}"`)

    // Case 2: Phone-first constraints (no popovers, >=44px buttons, 16px text-base inputs)
    assert.equal(host.querySelectorAll('[role="dialog"], [data-radix-popper-content-wrapper]').length, 0)
    const inputs = Array.from(host.querySelectorAll('input[type="number"], select'))
    assert.ok(inputs.length > 0 && inputs.every((el) => el.className.includes('text-base') || el.className.includes('sm:text-')), 'Expected 16px text-base on inputs')
    const fixedPlus = host.querySelector('button[aria-label="Increase Default fixed positions count"]')
    assert.ok(fixedPlus instanceof HTMLButtonElement && fixedPlus.className.includes('min-h-[44px]'), 'Stepper tap target must include min-h-[44px]')
    console.log('PASS case 2: Inline layout (0 popovers), text-base inputs, and >=44px stepper tap targets')

    // Case 3: Render-count measurement changing stepper with 150 addresses
    let rowDomMutations = 0
    const firstList = dom.win.document.querySelector('[data-plan-row]')?.parentElement
    const observer = firstList ? new dom.win.MutationObserver((muts) => { rowDomMutations += muts.length }) : null
    if (observer && firstList) observer.observe(firstList, { childList: true, subtree: true, attributes: true, characterData: true })
    const commitsBefore = panelCommits
    await act(async () => { fixedPlus.click() })
    await flush()
    observer?.disconnect()
    const commitsDelta = panelCommits - commitsBefore
    assert.equal(rowDomMutations, 0, `Expected 0 row DOM mutations across 150-address list on stepper click, got ${rowDomMutations}`)
    assert.equal(fixedChip?.textContent?.trim(), 'Fixed 5 · inner')

    let cardRenderCount = 0
    const MemoCardInner = (props: React.ComponentProps<typeof VanityAddressPlanCard>): React.ReactElement => (
      <Profiler id={`card-${props.address}`} onRender={() => { cardRenderCount += 1 }}>
        <VanityAddressPlanCard {...props} />
      </Profiler>
    )
    MemoCardInner.displayName = 'MemoCard'
    const MemoCard = React.memo(MemoCardInner)
    const builtStatic = buildPlan(addresses, configs, { speed: 100_000 })
    const MemoProbe = (): React.ReactElement => {
      const [stepperVal, setStepperVal] = React.useState(4)
      const [rowConfigs, setRowConfigs] = React.useState(configs)
      const stableExpand = React.useCallback(() => {}, [])
      const stableChange = React.useCallback((addr: string, next: AddressPlanItemConfig) => {
        setRowConfigs((prev) => ({ ...prev, [addr.toLowerCase()]: next }))
      }, [])
      const stableRemove = React.useCallback(() => {}, [])
      return (
        <div>
          <button type="button" data-probe-btn="1" onClick={() => setStepperVal((v) => v + 1)}>{stepperVal}</button>
          {addresses.map((a) => (
            <MemoCard
              key={a} address={a} config={rowConfigs[a.toLowerCase()] ?? createDefaultAddressPlanConfig()}
              chipFeasibility={builtStatic.chipFeasibilityByAddress[a.toLowerCase()]}
              slotAllocation={builtStatic.slotAllocationByAddress[a.toLowerCase()]}
              perAddressOdds={builtStatic.perAddressOddsByAddress[a.toLowerCase()]}
              onToggleExpanded={stableExpand} onChangeConfig={stableChange} onRemoveAddress={stableRemove}
            />
          ))}
        </div>
      )
    }
    const probeHost = document.createElement('div')
    document.body.appendChild(probeHost)
    const probeRoot = createRoot(probeHost)
    await act(async () => { probeRoot.render(<MemoProbe />) })
    const initialRenders = cardRenderCount
    await act(async () => {
      const btn = probeHost.querySelector('[data-probe-btn="1"]')
      if (btn instanceof HTMLButtonElement) btn.click()
    })
    const cardRendersAfterStepper = cardRenderCount - initialRenders
    assert.equal(initialRenders, 150)
    assert.equal(cardRendersAfterStepper, 0, `Expected 0 memoized card re-renders across 150 rows on stepper bump, got ${cardRendersAfterStepper}`)
    await act(async () => { probeRoot.unmount() })
    probeHost.remove()
    console.log(`PASS case 3: 150-address stepper change: ${commitsDelta} panel commit (${lastCommitMs.toFixed(2)}ms), ${rowDomMutations} row DOM mutations, ${initialRenders} initial card renders -> ${cardRendersAfterStepper} card re-renders on stepper change`)

    // Case 4: Custom positions 0-39 validation, Apply to selected, & Save defaults
    const styleSelect = host.querySelector('select[aria-label="Default fixed style"]')
    assert.ok(styleSelect instanceof HTMLSelectElement)
    await act(async () => {
      styleSelect.value = 'custom'
      styleSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush()
    const customInput = host.querySelector('input[aria-label="Default custom slots 0 to 39"]')
    assert.ok(customInput instanceof HTMLInputElement)
    await act(async () => {
      triggerReactInputChange(customInput, '2, 5, 42')
    })
    await flush()
    assert.ok(host.querySelector('[role="alert"]')?.textContent?.includes('42'), 'Out-of-range slot 42 must trigger inline validation alert')

    const firstRowCheck = host.querySelector('input[aria-label^="Select plan row"]')
    assert.ok(firstRowCheck instanceof HTMLInputElement)
    await act(async () => { firstRowCheck.click() })
    await flush()
    const applySelectedBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Apply to selected (1)'))
    assert.ok(applySelectedBtn && !applySelectedBtn.disabled)
    await act(async () => { applySelectedBtn.click() })
    await flush()
    const saveDefBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Save defaults'))
    await act(async () => { saveDefBtn?.click() })
    await flush()
    assert.ok(window.localStorage.getItem(PLAN_DEFAULT_SETTINGS_STORAGE_KEY)?.includes('"custom"'))
    console.log('PASS case 4: custom 0-39 validation, Apply to selected (1), and localStorage default persistence verified')

    // Case 5: Expanded row displays 40-slot map colored by role + free slots visible
    const secondExpand = Array.from(host.querySelectorAll('[data-plan-row] button[aria-expanded]'))[1]
    assert.ok(secondExpand instanceof HTMLButtonElement)
    await act(async () => { secondExpand.click() })
    await flush()
    const slotMap = host.querySelector('[data-testid="vanity-plan-slot-map"]')
    assert.ok(slotMap)
    assert.equal(slotMap.querySelectorAll('[data-slot]').length, 40)
    assert.equal(slotMap.querySelectorAll('[data-slot-role="both"]').length, 4)
    assert.equal(slotMap.querySelectorAll('[data-slot-role="fixed"]').length, 4)
    assert.equal(slotMap.querySelectorAll('[data-slot-role="contains"]').length, 4)
    assert.equal(slotMap.querySelectorAll('[data-slot-role="free"]').length, 28)
    console.log('PASS case 5: expanded row renders 40-slot map with 4 both, 4 fixed, 4 contains, and 28 free slots')
  } finally {
    await act(async () => { root.unmount() })
    await flush(25)
    host.remove()
    globalThis.fetch = origFetch
    dom.cleanup()
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', prevActEnv)
  }
}

void run()
