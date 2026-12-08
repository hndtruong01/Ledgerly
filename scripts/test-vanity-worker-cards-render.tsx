// scripts/test-vanity-worker-cards-render.tsx — Measure memoized card render counts for 8 workers at 4 updates/s
import React, { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { VanityActivityLog } from '../components/vault/vanity-activity-log'
import {
  createWorkerLogState, forceWorkerLogSnapshot, getWorkerLogSnapshotIfDue,
  pushWorkerSample, type VanityWorkerLogSnapshot,
} from '../lib/vanity-worker-log'

class FakeNode {
  nodeType = 1
  tagName = 'DIV'
  style: Record<string, string> = {}
  attributes: Record<string, string> = {}
  children: FakeNode[] = []
  parentNode: FakeNode | null = null
  ownerDocument: FakeDocument | null = null
  textContent = ''
  listeners: Record<string, Array<(e: unknown) => void>> = {}
  constructor(tag: string, doc: FakeDocument | null) { this.tagName = tag.toUpperCase(); this.ownerDocument = doc }
  appendChild(child: FakeNode): FakeNode { child.parentNode = this; this.children.push(child); return child }
  removeChild(child: FakeNode): FakeNode { const i = this.children.indexOf(child); if (i >= 0) this.children.splice(i, 1); child.parentNode = null; return child }
  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
    child.parentNode = this
    const i = ref ? this.children.indexOf(ref) : -1
    if (i >= 0) this.children.splice(i, 0, child); else this.children.push(child)
    return child
  }
  setAttribute(k: string, v: string): void { this.attributes[k] = String(v) }
  removeAttribute(k: string): void { delete this.attributes[k] }
  getAttribute(k: string): string | null { return k in this.attributes ? this.attributes[k] : null }
  addEventListener(ev: string, fn: (e: unknown) => void): void { (this.listeners[ev] ??= []).push(fn) }
  removeEventListener(): void {}
  dispatchEvent(ev: { type: string; target?: unknown; currentTarget?: unknown; stopPropagation?: () => void; preventDefault?: () => void }): boolean {
    let cur: FakeNode | null = this
    while (cur) {
      const fns = cur.listeners[ev.type]
      if (fns) {
        ev.currentTarget = cur
        for (const fn of fns) fn(ev)
      }
      cur = cur.parentNode
    }
    return true
  }
  click(): void {
    this.dispatchEvent({ type: 'click', target: this, stopPropagation: () => {}, preventDefault: () => {} })
  }
  get firstChild(): FakeNode | null { return this.children[0] ?? null }
  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null
    const i = this.parentNode.children.indexOf(this)
    return i >= 0 && i + 1 < this.parentNode.children.length ? this.parentNode.children[i + 1] : null
  }
}

class FakeIFrameElement {}
class FakeDocument {
  nodeType = 9
  activeElement: FakeNode | null = null
  documentElement: FakeNode
  defaultView: Record<string, unknown> | null = null
  listeners: Record<string, Array<(e: unknown) => void>> = {}
  constructor() { this.documentElement = new FakeNode('html', this) }
  createElement(tag: string): FakeNode { return new FakeNode(tag, this) }
  createElementNS(_ns: string, tag: string): FakeNode { return new FakeNode(tag, this) }
  createTextNode(text: string): FakeNode { const n = new FakeNode('#text', this); n.nodeType = 3; n.textContent = text; return n }
  createComment(text: string): FakeNode { const n = new FakeNode('#comment', this); n.nodeType = 8; n.textContent = text; return n }
  getElementsByTagName(): FakeNode[] { return [] }
  addEventListener(ev: string, fn: (e: unknown) => void): void { (this.listeners[ev] ??= []).push(fn) }
  removeEventListener(): void {}
}

const installDomGlobals = (): void => {
  const doc = new FakeDocument()
  const win = {
    document: doc, HTMLIFrameElement: FakeIFrameElement,
    setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  }
  doc.defaultView = win
  Object.assign(globalThis, { document: doc, Node: FakeNode, HTMLElement: FakeNode, HTMLIFrameElement: FakeIFrameElement, window: win })
}

const assert = (cond: boolean, msg: string): void => {
  if (!cond) { console.error(`FAIL ${msg}`); process.exit(1) }
  console.log(`PASS ${msg}`)
}

const findExpandedButtons = (node: Element): Element[] => {
  const found: Element[] = node.getAttribute('aria-expanded') === 'true' ? [node] : []
  for (let i = 0; i < node.children.length; i += 1) found.push(...findExpandedButtons(node.children[i]))
  return found
}

const findAllCardButtons = (node: Element): HTMLElement[] => {
  const found: HTMLElement[] = node.getAttribute('aria-expanded') !== null && node instanceof HTMLElement ? [node] : []
  for (let i = 0; i < node.children.length; i += 1) found.push(...findAllCardButtons(node.children[i]))
  return found
}

function main(): void {
  installDomGlobals()
  const container = globalThis.document.createElement('div')
  const root = createRoot(container)
  const state = createWorkerLogState({ workerCount: 8, generationMode: 'seed-12', runStatus: 'running' })
  const initialSnap = forceWorkerLogSnapshot(state, 0)
  const rendersByWorker = new Map<number, number>()
  let pushSnapshot: ((next: VanityWorkerLogSnapshot) => void) | null = null

  const Harness = (): React.ReactElement => {
    const [snap, setSnap] = useState<VanityWorkerLogSnapshot>(initialSnap)
    pushSnapshot = setSnap
    const noop = useCallback(() => {}, [])
    const onCardRender = useCallback((workerId: number) => {
      rendersByWorker.set(workerId, (rendersByWorker.get(workerId) ?? 0) + 1)
    }, [])
    return <VanityActivityLog snapshot={snap} onTogglePauseLog={noop} onClearLog={noop} onCardRender={onCardRender} />
  }

  flushSync(() => { root.render(<Harness />) })
  const mountTotal = Array.from(rendersByWorker.values()).reduce((a, b) => a + b, 0)
  assert(mountTotal === 8, `initial 8-worker mount renders 8 cards (${mountTotal})`)

  // 2 seconds at 4 updates/s (8 ticks @ 250ms), modifying 1 worker per tick
  rendersByWorker.clear()
  let snapshotCommits = 0
  let totalCardRendersOnSingleUpdates = 0
  let unmemoizedBaselineRenders = 0
  for (let tick = 1; tick <= 8; tick += 1) {
    const targetWorker = tick - 1
    pushWorkerSample(state, targetWorker, {
      address: `0xface${String(tick).padStart(36, '0')}`, matchedPrefixLen: 4, targetLen: 5,
      matchedPatternLabel: `pat-${tick}`, attempts: tick * 500,
    }, { attempts: tick * 500, attemptsPerSec: 12000 + tick, seedsPerSec: 1500 + tick, elapsedMs: tick * 250 }, tick * 250)
    const due = getWorkerLogSnapshotIfDue(state, tick * 250)
    if (due) {
      snapshotCommits += 1
      unmemoizedBaselineRenders += 8
      rendersByWorker.clear()
      flushSync(() => { pushSnapshot?.(due) })
      const changedCount = rendersByWorker.get(targetWorker) ?? 0
      const siblingCount = Array.from(rendersByWorker.entries()).filter(([id]) => id !== targetWorker).reduce((s, [, c]) => s + c, 0)
      totalCardRendersOnSingleUpdates += changedCount + siblingCount
      assert(changedCount === 1 && siblingCount === 0, `tick ${tick} (250ms): only W${targetWorker + 1} re-rendered (${changedCount}), 0 sibling re-renders (${siblingCount})`)
    }
  }

  // Click card W2 (index 1), then click W5 (index 4): one open at a time, unaffected cards do not re-render
  rendersByWorker.clear()
  const buttons = findAllCardButtons(container)
  flushSync(() => { buttons[1]?.click() })
  const openAfterClick1 = findExpandedButtons(container).length
  const rendersAfterClick1 = Array.from(rendersByWorker.values()).reduce((a, b) => a + b, 0)
  rendersByWorker.clear()
  flushSync(() => { buttons[4]?.click() })
  const openAfterClick2 = findExpandedButtons(container).length
  const rendersAfterClick2 = Array.from(rendersByWorker.values()).reduce((a, b) => a + b, 0)
  console.log(
    `MEASURE workers=8 rate_hz=4 duration_s=2 snapshot_commits=${snapshotCommits} memoized_card_renders=${totalCardRendersOnSingleUpdates} unmemoized_baseline=${unmemoizedBaselineRenders} savings_pct=${Math.round((1 - totalCardRendersOnSingleUpdates / unmemoizedBaselineRenders) * 100)} expand_1_renders=${rendersAfterClick1} expand_switch_renders=${rendersAfterClick2}`
  )
  assert(openAfterClick1 === 1 && rendersAfterClick1 === 1 && openAfterClick2 === 1 && rendersAfterClick2 === 2, 'single-open accordion re-renders only toggled cards (1 on open, 2 on switch)')
  root.unmount()
}

main()
