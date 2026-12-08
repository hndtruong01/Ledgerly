// scripts/test-vanity-patterns-ui-renders.tsx — Render-count & UI behavior test for collapsible Vanity Patterns tab at 500 patterns
import React, { useCallback, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { VanityPatternList } from '../components/vault/vanity-pattern-list'
import { compileVanityConfig, MAX_VANITY_PATTERNS, type VanityPatternInput, type VanityTargetGroup } from '../lib/vanity'
import { PATTERNS_PER_PAGE } from '../lib/vanity-pattern-list-helpers'
import type { VanityMatchSummaryInput } from '../lib/vanity-patterns-data'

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
  constructor(tag: string, doc: FakeDocument | null) { this.tagName = tag.toUpperCase(); this.ownerDocument = doc }
  get options(): FakeNode[] { return this.children }
  get length(): number { return this.children.length }
  appendChild(c: FakeNode): FakeNode { c.parentNode = this; this.children.push(c); return c }
  removeChild(c: FakeNode): FakeNode {
    const i = this.children.indexOf(c)
    if (i >= 0) this.children.splice(i, 1)
    c.parentNode = null
    return c
  }
  insertBefore(c: FakeNode, ref: FakeNode | null): FakeNode {
    c.parentNode = this
    const i = ref ? this.children.indexOf(ref) : -1
    if (i >= 0) this.children.splice(i, 0, c)
    else this.children.push(c)
    return c
  }
  setAttribute(k: string, v: string): void { this.attributes[k] = String(v) }
  removeAttribute(k: string): void { delete this.attributes[k] }
  getAttribute(k: string): string | null { return k in this.attributes ? this.attributes[k] : null }
  addEventListener(): void {}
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
  constructor() { this.documentElement = new FakeNode('html', this) }
  createElement(tag: string): FakeNode { return new FakeNode(tag, this) }
  createElementNS(_ns: string, tag: string): FakeNode { return new FakeNode(tag, this) }
  createTextNode(t: string): FakeNode { const n = new FakeNode('#text', this); n.nodeType = 3; n.textContent = t; return n }
  createComment(t: string): FakeNode { const n = new FakeNode('#comment', this); n.nodeType = 8; n.textContent = t; return n }
  getElementsByTagName(): FakeNode[] { return [] }
  addEventListener(): void {}
  removeEventListener(): void {}
}

const installDom = (): void => {
  const doc = new FakeDocument()
  const win = {
    document: doc,
    HTMLIFrameElement: FakeIFrameElement,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  }
  doc.defaultView = win
  Object.assign(globalThis, { document: doc, Node: FakeNode, HTMLElement: FakeNode, HTMLIFrameElement: FakeIFrameElement, window: win })
}
const collectAttrValues = (node: Element, attrName: string, out: string[] = []): string[] => {
  const val = node.getAttribute(attrName)
  if (val !== null) out.push(val)
  for (let i = 0; i < node.children.length; i += 1) collectAttrValues(node.children[i], attrName, out)
  return out
}

const buildMixed500Patterns = (): { patterns: VanityPatternInput[]; groups: VanityTargetGroup[]; results: VanityMatchSummaryInput[] } => {
  const groups: VanityTargetGroup[] = [
    { id: 'grp-idle', label: 'IdleGroup', mode: 'any', minRules: 1, targetMatches: 2, enforcement: 'worker' },
    { id: 'grp-hit', label: 'HitGroup', mode: 'any', minRules: 1, targetMatches: 2, enforcement: 'worker' },
  ]
  const patterns: VanityPatternInput[] = []
  for (let i = 0; i < 400; i += 1) {
    const entryIdx = Math.floor(i / 4)
    const addr = `0x${(0x1000 + entryIdx).toString(16).padStart(40, '0')}`
    patterns.push({
      id: `plan-${i}`,
      mode: i % 2 === 0 ? 'prefix' : 'suffix',
      prefix: i % 2 === 0 ? i.toString(16).padStart(4, '0') : '',
      suffix: i % 2 === 1 ? i.toString(16).padStart(4, '0') : '',
      source: 'plan',
      sourceAddress: addr,
      batchTag: `Plan-${entryIdx}`,
      label: `Wallet-${entryIdx}`,
      targetGroupId: i === 4 ? 'grp-hit' : i === 0 ? 'grp-idle' : undefined,
      targetGroupLabel: i === 4 ? 'HitGroup' : i === 0 ? 'IdleGroup' : undefined,
    })
  }
  for (let i = 0; i < 100; i += 1) {
    patterns.push({ id: `manual-${i}`, mode: 'prefix', prefix: (0xa000 + i).toString(16).padStart(4, '0'), suffix: '', source: 'manual', label: `m-${i}` })
  }
  const results: VanityMatchSummaryInput[] = [{
    id: 'res-1',
    address: '0x0004111122223333444455556666777788889999',
    matchedPattern: '0004',
    matchedLabel: 'Wallet-1',
    targetGroupId: 'grp-hit',
    targetGroupLabel: 'HitGroup',
    attempts: 12000,
    elapsedMs: 900,
  }]
  return { patterns, groups, results }
}

const buildManual500 = (): VanityPatternInput[] =>
  Array.from({ length: MAX_VANITY_PATTERNS }, (_, i) => ({
    id: `pat-${i}`, mode: 'prefix', prefix: i.toString(16).padStart(4, '0'), suffix: '', source: 'manual',
  }))

const EMPTY_GROUPS: VanityTargetGroup[] = []
function main(): void {
  installDom()
  const c1 = globalThis.document.createElement('div')
  const r1 = createRoot(c1)
  const mixed = buildMixed500Patterns()
  const validationMixed = compileVanityConfig({ patterns: mixed.patterns, targetGroups: mixed.groups })
  flushSync(() => {
    r1.render(
      <VanityPatternList
        patterns={mixed.patterns} targetGroups={mixed.groups} results={mixed.results} isRunning={true}
        onChangePattern={() => {}} onAddPattern={() => {}} onRemovePattern={() => {}}
        onUpdateTargetGroups={() => {}} onStartWithPatterns={() => {}} onStartCurrent={() => {}}
        validation={validationMixed} effectiveSpeed={45000} disabled={false}
      />
    )
  })
  const planCards = collectAttrValues(c1, 'data-plan-entry')
  const domRowsCollapsed = collectAttrValues(c1, 'data-pattern-index')
  const groupOrder = collectAttrValues(c1, 'data-group-id')
  assert(planCards.length === PATTERNS_PER_PAGE, `expected ${PATTERNS_PER_PAGE} plan cards, got ${planCards.length}`)
  assert(domRowsCollapsed.length === 0, `expected 0 DOM rows in collapsed auto view, got ${domRowsCollapsed.length}`)
  assert(groupOrder[0] === 'grp-hit' && groupOrder[1] === 'grp-idle', `expected hit group first, got ${groupOrder.join(',')}`)
  console.log(`PASS case 1: 500 mixed patterns mount cleanly (${planCards.length} plan cards, ${domRowsCollapsed.length} DOM rows, result group floated first)`)
  r1.unmount()
  const c2 = globalThis.document.createElement('div')
  const r2 = createRoot(c2)
  const rendersByIndex = new Map<number, number>()
  let triggerEditRow0: ((nextPrefix: string) => void) | null = null
  const ManualHarness = (): React.ReactElement => {
    const [patterns, setPatterns] = useState<VanityPatternInput[]>(buildManual500)
    const validation = useMemo(() => compileVanityConfig({ patterns, targetGroups: EMPTY_GROUPS }), [patterns])
    const onChangePattern = useCallback((idx: number, next: VanityPatternInput): void => {
      setPatterns((prev) => prev.map((item, i) => (i === idx ? next : item)))
    }, [])
    const noop = useCallback((): void => {}, [])
    const onRowRender = useCallback((idx: number): void => {
      rendersByIndex.set(idx, (rendersByIndex.get(idx) ?? 0) + 1)
    }, [])
    triggerEditRow0 = (nextPrefix: string) => onChangePattern(0, { ...patterns[0], prefix: nextPrefix })
    return (
      <VanityPatternList
        patterns={patterns} targetGroups={EMPTY_GROUPS} defaultViewOverride="full" forceManualExpanded={true}
        onChangePattern={onChangePattern} onAddPattern={noop} onRemovePattern={noop} onUpdateTargetGroups={noop}
        onStartWithPatterns={noop} onStartCurrent={noop} validation={validation}
        effectiveSpeed={45000} disabled={false} onRowRender={onRowRender}
      />
    )
  }
  flushSync(() => { r2.render(<ManualHarness />) })
  const expandedRows = collectAttrValues(c2, 'data-pattern-index')
  const initialRenders = Array.from(rendersByIndex.values()).reduce((a, b) => a + b, 0)
  assert(expandedRows.length === PATTERNS_PER_PAGE && initialRenders === PATTERNS_PER_PAGE, `expected ${PATTERNS_PER_PAGE} rows`)
  rendersByIndex.clear()
  flushSync(() => { triggerEditRow0?.('dead') })
  const editRow0Renders = rendersByIndex.get(0) ?? 0
  let siblingReRenders = 0
  for (const [idx, count] of rendersByIndex.entries()) if (idx !== 0) siblingReRenders += count
  console.log(`MEASURE total_patterns=500 summary_cards=${planCards.length} collapsed_rows=${domRowsCollapsed.length} expanded_dom_rows=${expandedRows.length} edit_row_0_renders=${editRow0Renders} sibling_rerenders=${siblingReRenders}`)
  assert(editRow0Renders === 1 && siblingReRenders === 0, `expected 1 edit render and 0 sibling re-renders`)
  console.log('PASS case 2: expanded 500 manual rows rendered 25/page and row #0 edit triggered 1 render with 0 sibling re-renders')
  r2.unmount()
}
main()
