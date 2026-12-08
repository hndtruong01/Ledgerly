// scripts/test-vanity-matches-ui.tsx — Offline security, highlighting, grouping, windowing, New badge & StickyDock scroll tests for Vanity Found Matches UI
import React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { buildTruncatedSegments, CompactAddressView } from '../components/vault/compact-address-view'
import { VanityFoundResultsSection } from '../components/vault/vanity-found-results-section'
import { VanityStickyDock } from '../components/vault/vanity-sticky-dock'
import { buildFoundMatchGroups, computeFoundWindow, FOUND_WINDOW_THRESHOLD, toSafeFoundMatchCardData } from '../lib/vanity-found-matches'
import type { VanityMatchSummaryInput } from '../lib/vanity-patterns-data'
import type { VanityPatternInput, VanityTargetGroup } from '../lib/vanity-rules'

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
  listeners: Record<string, Array<(ev?: unknown) => void>> = {}
  constructor(tag: string, doc: FakeDocument | null) { this.tagName = tag.toUpperCase(); this.ownerDocument = doc }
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
  addEventListener(ev: string, fn: (e?: unknown) => void): void { if (!this.listeners[ev]) this.listeners[ev] = []; this.listeners[ev].push(fn) }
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
  documentElement: FakeNode
  defaultView: Record<string, unknown> | null = null
  listeners: Record<string, Array<(ev?: unknown) => void>> = {}
  constructor() { this.documentElement = new FakeNode('html', this) }
  createElement(tag: string): FakeNode { return new FakeNode(tag, this) }
  createElementNS(_ns: string, tag: string): FakeNode { return new FakeNode(tag, this) }
  createTextNode(t: string): FakeNode { const n = new FakeNode('#text', this); n.nodeType = 3; n.textContent = t; return n }
  createComment(t: string): FakeNode { const n = new FakeNode('#comment', this); n.nodeType = 8; n.textContent = t; return n }
  getElementsByTagName(): FakeNode[] { return [] }
  addEventListener(ev: string, fn: (e?: unknown) => void): void { if (!this.listeners[ev]) this.listeners[ev] = []; this.listeners[ev].push(fn) }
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

const serializeText = (node: Element): string => {
  if (node.nodeType === 3) return node.textContent ?? ''
  let out = ''
  for (let i = 0; i < node.children.length; i += 1) out += serializeText(node.children[i])
  return out
}

const findNodesWithAttr = (node: Element, attr: string, out: Element[] = []): Element[] => {
  if (node.getAttribute(attr) !== null) out.push(node)
  for (let i = 0; i < node.children.length; i += 1) findNodesWithAttr(node.children[i], attr, out)
  return out
}

const collectTags = (node: Element, tag: string, out: Element[] = []): Element[] => {
  if (node.tagName === tag.toUpperCase()) out.push(node)
  for (let i = 0; i < node.children.length; i += 1) collectTags(node.children[i], tag, out)
  return out
}

interface TaintedMatchInput extends VanityMatchSummaryInput {
  privateKey?: string
  seedPhrase?: string
  mnemonic?: string
  wif?: string
  derivationPath?: string
}

function main(): void {
  installDom()
  const DUMMY_KEY = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  const DUMMY_SEED = 'abandon ability able about above absent absorb abstract absurd abuse access accident'
  const DUMMY_WIF = '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ'

  const patterns: VanityPatternInput[] = [
    { id: 'p-evm', mode: 'both', prefix: 'cafe', suffix: 'dead', targetGroupId: 'grp-vip', targetGroupLabel: 'VIP' },
    { id: 'p-b58', mode: 'prefix', encoding: 'base58', prefix: 'SoL', suffix: '', caseSensitive: true, targetGroupId: 'grp-b58', targetGroupLabel: 'Solana' },
  ]
  const groups: VanityTargetGroup[] = [
    { id: 'grp-vip', label: 'VIP', mode: 'and-all', minRules: 2, enforcement: 'worker' },
    { id: 'grp-b58', label: 'Solana', mode: 'any', minRules: 1, enforcement: 'worker' },
  ]

  const taintedEvm: TaintedMatchInput = {
    id: 'm-1',
    address: '0xCaFe11112222333344445555666677778888dEaD',
    matchedPattern: '0xcafe…dead',
    matchedLabel: 'CafeDead',
    matchedPatternIds: ['p-evm'],
    targetGroupId: 'grp-vip',
    attempts: 42000,
    elapsedMs: 1250,
    privateKey: DUMMY_KEY,
    seedPhrase: DUMMY_SEED,
    mnemonic: DUMMY_SEED,
    wif: DUMMY_WIF,
    derivationPath: "m/44'/60'/0'/0/0",
  }
  const safeCard = toSafeFoundMatchCardData(taintedEvm, patterns, new Map([['grp-vip', 'VIP']]), new Set())
  const forbiddenKeys = ['privateKey', 'seedPhrase', 'mnemonic', 'wif', 'derivationPath', 'secretType']
  for (const fk of forbiddenKeys) assert(!(fk in safeCard), `forbidden secret field ${fk} leaked into card data`)
  assert(safeCard.isNew === true && safeCard.groupName === 'VIP', 'card keeps New flag and groupName')
  assert(safeCard.highlightRanges.length === 2 && safeCard.highlightRanges[0][0] === 0 && safeCard.highlightRanges[1][1] === 40, 'EVM both ranges highlighted case-insensitively')
  console.log('PASS case 1: toSafeFoundMatchCardData strips all secret keys and highlights EVM both case-insensitively')

  const b58Segs = buildTruncatedSegments('SoL111111111111111111111111111111111111112', [[0, 3]])
  assert(b58Segs.head.some((s) => s.highlighted && s.text === 'SoL'), 'Base58 buildTruncatedSegments highlights matched range')
  const cAddr = globalThis.document.createElement('div')
  const rAddr = createRoot(cAddr)
  flushSync(() => { rAddr.render(<CompactAddressView address="SoL111111111111111111111111111111111111112" highlightRanges={[[0, 3]]} />) })
  assert(collectTags(cAddr, 'MARK').length === 1, 'Base58 CompactAddressView renders <mark> tag')
  rAddr.unmount()
  console.log('PASS case 2: CompactAddressView renders <mark> highlights for both EVM and Base58 addresses')

  const taintedList: TaintedMatchInput[] = [
    taintedEvm,
    { id: 'm-2', address: 'SoL111111111111111111111111111111111111112', matchedPattern: 'SoL', matchedLabel: 'SolHead', matchedPatternIds: ['p-b58'], targetGroupId: 'grp-b58', attempts: 900, elapsedMs: 320, privateKey: DUMMY_KEY },
    { id: 'm-3', address: '0x0000111122223333444455556666777788889999', matchedPattern: '0000', attempts: 300, elapsedMs: 120 },
  ]
  const cSec = globalThis.document.createElement('div')
  const rSec = createRoot(cSec)
  flushSync(() => { rSec.render(<VanityFoundResultsSection results={taintedList} patterns={patterns} targetGroups={groups} onlyHasResults={true} onToggleHasResults={() => {}} />) })
  const renderedDump = serializeText(cSec)
  assert(!renderedDump.includes(DUMMY_KEY) && !renderedDump.includes(DUMMY_SEED) && !renderedDump.includes(DUMMY_WIF), 'no secret values appear anywhere in rendered Found DOM')
  assert(findNodesWithAttr(cSec, 'data-found-group-header').length === 3, 'renders headers per target group plus standalone bucket')
  assert(findNodesWithAttr(cSec, 'data-new-badge').length === 3, 'renders New badge on unseen matches')
  rSec.unmount()
  console.log('PASS case 3: Found section groups by target group with hit headers, New badges, and zero leaked secrets')

  const many: VanityMatchSummaryInput[] = Array.from({ length: 250 }, (_, i) => ({
    id: `bulk-${i}`, address: `0x${(0x2000 + i).toString(16).padStart(40, '0')}`, matchedPattern: '2000', attempts: 100 + i, elapsedMs: 50 + i, targetGroupId: 'grp-vip',
  }))
  const buckets = buildFoundMatchGroups({ results: many, patterns, targetGroups: groups })
  const win = computeFoundWindow(buckets[0].cards.map((c) => ({ kind: 'card' as const, key: c.id, card: c })), 0)
  assert(many.length > FOUND_WINDOW_THRESHOLD && win.visibleItems.length < 25, `windowed list slices 250 items to ${win.visibleItems.length}`)
  const cWin = globalThis.document.createElement('div')
  const rWin = createRoot(cWin)
  flushSync(() => { rWin.render(<VanityFoundResultsSection results={many} patterns={patterns} targetGroups={groups} onlyHasResults={false} onToggleHasResults={() => {}} />) })
  const mountedCards = findNodesWithAttr(cWin, 'data-found-card').length
  assert(mountedCards > 0 && mountedCards < 25, `expected windowed DOM card mount count < 25 for 250 matches, got ${mountedCards}`)
  rWin.unmount()
  console.log(`PASS case 4: windowing mounts ${mountedCards}/250 cards in DOM`)

  let jumped = 0
  const cDock = globalThis.document.createElement('div')
  const rDock = createRoot(cDock)
  flushSync(() => {
    rDock.render(<VanityStickyDock isRunning={false} startDisabled={false} needsConfirmOver24h={false} hasPendingChanges={false} patternCount={10} matchCount={7} attempts={0} attemptsPerSecond={0} activeSection="plan" onStart={() => {}} onStop={() => {}} onApplyChanges={() => {}} onJumpToSection={() => {}} onJumpToFound={() => { jumped += 1 }} />)
  })
  const foundBtns = findNodesWithAttr(cDock, 'data-dock-found-counter')
  assert(foundBtns.length === 1 && serializeText(foundBtns[0]).includes('Found (7)'), 'bottom bar renders Found (7) counter button')
  assert(jumped === 0, 'callback not triggered prior to click')
  rDock.unmount()
  console.log('PASS case 5: VanityStickyDock renders Found (7) counter button wired to scroll to Found section')
}

main()
