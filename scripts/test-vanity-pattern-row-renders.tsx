// scripts/test-vanity-pattern-row-renders.tsx — Measure visible DOM rows and per-row render counts on VanityPatternList with 500 patterns
import React, { useCallback, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { VanityPatternList } from '../components/vault/vanity-pattern-list'
import { compileVanityConfig, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '../lib/vanity'
import { PATTERNS_PER_PAGE } from '../lib/vanity-pattern-list-helpers'

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}

class FakeNode {
  nodeType = 1
  tagName = 'DIV'
  style: Record<string, string> = {}
  attributes: Record<string, string> = {}
  children: FakeNode[] = []
  parentNode: FakeNode | null = null
  ownerDocument: FakeDocument | null = null
  textContent = ''
  value = ''
  checked = false
  selected = false
  defaultSelected = false
  disabled = false
  type = ''
  listeners: Record<string, Array<() => void>> = {}
  constructor(tag: string, doc: FakeDocument | null) { this.tagName = tag.toUpperCase(); this.ownerDocument = doc }
  get options(): FakeNode[] { return this.children }
  get length(): number { return this.children.length }
  appendChild(child: FakeNode): FakeNode { child.parentNode = this; this.children.push(child); return child }
  removeChild(child: FakeNode): FakeNode { const i = this.children.indexOf(child); if (i >= 0) this.children.splice(i, 1); child.parentNode = null; return child }
  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
    child.parentNode = this
    if (!ref) { this.children.push(child); return child }
    const i = this.children.indexOf(ref)
    if (i >= 0) this.children.splice(i, 0, child)
    else this.children.push(child)
    return child
  }
  setAttribute(k: string, v: string): void { this.attributes[k] = String(v) }
  removeAttribute(k: string): void { delete this.attributes[k] }
  getAttribute(k: string): string | null { return k in this.attributes ? this.attributes[k] : null }
  addEventListener(ev: string, fn: () => void): void { if (!this.listeners[ev]) this.listeners[ev] = []; this.listeners[ev].push(fn) }
  removeEventListener(): void {}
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
  documentElement: FakeNode | null = null
  defaultView: Record<string, unknown> | null = null
  listeners: Record<string, Array<() => void>> = {}
  constructor() { this.documentElement = new FakeNode('html', this) }
  createElement(tag: string): FakeNode { return new FakeNode(tag, this) }
  createElementNS(_ns: string, tag: string): FakeNode { return new FakeNode(tag, this) }
  createTextNode(text: string): FakeNode { const n = new FakeNode('#text', this); n.nodeType = 3; n.textContent = text; return n }
  createComment(text: string): FakeNode { const n = new FakeNode('#comment', this); n.nodeType = 8; n.textContent = text; return n }
  getElementsByTagName(): FakeNode[] { return [] }
  addEventListener(ev: string, fn: () => void): void { if (!this.listeners[ev]) this.listeners[ev] = []; this.listeners[ev].push(fn) }
  removeEventListener(): void {}
}

const installDomGlobals = (): void => {
  const doc = new FakeDocument()
  const win = {
    document: doc,
    HTMLIFrameElement: FakeIFrameElement,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  }
  doc.defaultView = win
  Object.assign(globalThis, {
    document: doc,
    Node: FakeNode,
    HTMLElement: FakeNode,
    HTMLIFrameElement: FakeIFrameElement,
    window: win,
  })
}

const countAttrNodes = (node: Element, attrName: string): number => {
  let count = node.getAttribute(attrName) !== null ? 1 : 0
  for (let i = 0; i < node.children.length; i += 1) {
    count += countAttrNodes(node.children[i], attrName)
  }
  return count
}

const build500Patterns = (): VanityPatternInput[] =>
  Array.from({ length: MAX_VANITY_PATTERNS }, (_, i) => ({
    id: `pat-${i}`,
    mode: 'prefix',
    prefix: i.toString(16).padStart(4, '0'),
    suffix: '',
  }))

const EMPTY_GROUPS: VanityTargetGroup[] = []

function main(): void {
  installDomGlobals()
  const container = globalThis.document.createElement('div')
  const root = createRoot(container)
  const rendersByIndex = new Map<number, number>()
  let triggerEditRow0: ((nextPrefix: string) => void) | null = null

  const TestHarness = (): React.ReactElement => {
    const [patterns, setPatterns] = useState<VanityPatternInput[]>(build500Patterns)
    const [targetGroups, setTargetGroups] = useState<VanityTargetGroup[]>(EMPTY_GROUPS)
    const validation = useMemo(() => compileVanityConfig({ patterns, targetGroups }), [patterns, targetGroups])

    const onChangePattern = useCallback((idx: number, next: VanityPatternInput): void => {
      setPatterns((prev) => prev.map((item, i) => (i === idx ? next : item)))
    }, [])
    const onAddPattern = useCallback((): void => {
      setPatterns((prev) => [...prev, { id: `pat-${prev.length}`, mode: 'prefix', prefix: '', suffix: '' }])
    }, [])
    const onRemovePattern = useCallback((idx: number): void => {
      setPatterns((prev) => prev.filter((_, i) => i !== idx))
    }, [])
    const onUpdateTargetGroups = useCallback((nextPats: VanityPatternInput[], nextGroups: VanityTargetGroup[]): void => {
      setPatterns(nextPats); setTargetGroups(nextGroups)
    }, [])
    const onStartWithPatterns = useCallback((): void => {}, [])
    const onStartCurrent = useCallback((): void => {}, [])
    const onRowRender = useCallback((index: number): void => {
      rendersByIndex.set(index, (rendersByIndex.get(index) ?? 0) + 1)
    }, [])

    triggerEditRow0 = (nextPrefix: string) => onChangePattern(0, { ...patterns[0], prefix: nextPrefix })

    return (
      <VanityPatternList
        patterns={patterns}
        targetGroups={targetGroups}
        onChangePattern={onChangePattern}
        onAddPattern={onAddPattern}
        onRemovePattern={onRemovePattern}
        onUpdateTargetGroups={onUpdateTargetGroups}
        onStartWithPatterns={onStartWithPatterns}
        onStartCurrent={onStartCurrent}
        validation={validation}
        effectiveSpeed={45000}
        disabled={false}
        onRowRender={onRowRender}
      />
    )
  }

  flushSync(() => {
    root.render(<TestHarness />)
  })

  const visibleDomRows = countAttrNodes(container, 'data-pattern-index')
  const initialTotalRenders = Array.from(rendersByIndex.values()).reduce((a, b) => a + b, 0)
  assert(visibleDomRows === PATTERNS_PER_PAGE, `expected ${PATTERNS_PER_PAGE} visible DOM rows, got ${visibleDomRows}`)
  assert(initialTotalRenders === PATTERNS_PER_PAGE, `expected ${PATTERNS_PER_PAGE} initial row renders, got ${initialTotalRenders}`)
  console.log(`PASS case 1: initial 500-row mount rendered ${initialTotalRenders}/500 rows (${visibleDomRows} DOM nodes)`)

  rendersByIndex.clear()
  flushSync(() => {
    triggerEditRow0?.('dead')
  })

  const editedRowRenders = rendersByIndex.get(0) ?? 0
  let siblingReRenders = 0
  for (const [idx, count] of rendersByIndex.entries()) {
    if (idx !== 0) siblingReRenders += count
  }
  console.log(
    `MEASURE total_patterns=500 visible_dom_rows=${visibleDomRows} initial_row_renders=${initialTotalRenders} edit_row_0_renders=${editedRowRenders} sibling_rerenders=${siblingReRenders}`
  )
  assert(editedRowRenders === 1, `expected edited row 0 to render once, got ${editedRowRenders}`)
  assert(siblingReRenders === 0, `expected 0 sibling row re-renders among 500 rows, got ${siblingReRenders}`)
  console.log('PASS case 2: typing in row #0 triggered 1 row render for #0 and 0 re-renders across all 499 sibling rows')
  root.unmount()
}

main()
