// scripts/test-portal-menu.ts — Prompt 169: Test portal address menu collision handling on the last row at 375px, 768px, and 1280px viewports
import { computePortalMenuPosition, isAnchorOutOfView, type AnchorRectLike } from '../lib/portal-menu-position'

interface ViewportScenario {
  label: string
  viewportWidth: number
  viewportHeight: number
  menuWidth: number
  menuHeight: number
  anchor: AnchorRectLike
}

const SCENARIOS: ViewportScenario[] = [
  {
    label: 'Last Row at 375x667 (Mobile narrow viewport, anchor near bottom-right)',
    viewportWidth: 375,
    viewportHeight: 667,
    menuWidth: 212,
    menuHeight: 248,
    anchor: { top: 618, bottom: 646, left: 326, right: 362, width: 36, height: 28 },
  },
  {
    label: 'Last Row at 768x1024 (Tablet viewport, anchor at bottom edge)',
    viewportWidth: 768,
    viewportHeight: 1024,
    menuWidth: 212,
    menuHeight: 248,
    anchor: { top: 980, bottom: 1008, left: 718, right: 754, width: 36, height: 28 },
  },
  {
    label: 'Last Row at 1280x800 (Desktop viewport, anchor at bottom edge)',
    viewportWidth: 1280,
    viewportHeight: 800,
    menuWidth: 212,
    menuHeight: 248,
    anchor: { top: 752, bottom: 780, left: 1224, right: 1260, width: 36, height: 28 },
  },
  {
    label: 'Top Row at 1280x800 (Default below placement when space is available)',
    viewportWidth: 1280,
    viewportHeight: 800,
    menuWidth: 212,
    menuHeight: 248,
    anchor: { top: 140, bottom: 168, left: 1224, right: 1260, width: 36, height: 28 },
  },
  {
    label: 'Short Viewport 375x220 (Inner scroll cap when viewport height < menu height)',
    viewportWidth: 375,
    viewportHeight: 220,
    menuWidth: 212,
    menuHeight: 280,
    anchor: { top: 170, bottom: 198, left: 330, right: 366, width: 36, height: 28 },
  },
]

function main() {
  console.log('=============================================================================================')
  console.log('PROMPT 169: PORTAL ADDRESS ACTION MENU VIEWPORT CONTAINMENT TEST (375px, 768px, 1280px)')
  console.log('=============================================================================================')

  let allPassed = true

  for (const s of SCENARIOS) {
    const pos = computePortalMenuPosition(
      s.anchor,
      s.menuWidth,
      s.menuHeight,
      s.viewportWidth,
      s.viewportHeight
    )
    const rightEdge = pos.left + pos.width
    const bottomEdge = pos.top + pos.maxHeight
    const insideHorizontal = pos.left >= 8 && rightEdge <= s.viewportWidth - 8
    const insideVertical = pos.top >= 8 && bottomEdge <= s.viewportHeight - 8
    const outOfView = isAnchorOutOfView(s.anchor, s.viewportWidth, s.viewportHeight)
    const passed = insideHorizontal && insideVertical && !outOfView
    if (!passed) allPassed = false

    console.log(
      `[${passed ? 'PASS' : 'FAIL'}] ${s.label}\n` +
      `  Viewport:        ${s.viewportWidth}x${s.viewportHeight} px\n` +
      `  Anchor Rect:     top=${s.anchor.top}, bottom=${s.anchor.bottom}, left=${s.anchor.left}, right=${s.anchor.right}\n` +
      `  Menu Placement:  ${pos.placement.toUpperCase()} (flipped=${pos.placement === 'top'})\n` +
      `  Menu Bounds:     left=${pos.left}..${rightEdge} px, top=${pos.top}..${bottomEdge} px (maxHeight=${pos.maxHeight} px)\n` +
      `  Viewport Check:  Horizontal [${pos.left} >= 8 && ${rightEdge} <= ${s.viewportWidth - 8}] = ${insideHorizontal} | Vertical [${pos.top} >= 8 && ${bottomEdge} <= ${s.viewportHeight - 8}] = ${insideVertical}\n`
    )
  }

  // Also test out-of-view detection when scrolled past top
  const scrolledOut = isAnchorOutOfView({ top: -40, bottom: -12, left: 100, right: 140, width: 40, height: 28 }, 1280, 800)
  console.log(`[${scrolledOut ? 'PASS' : 'FAIL'}] Anchor scrolled out of view detection: isAnchorOutOfView=${scrolledOut}`)
  if (!scrolledOut) allPassed = false

  console.log('=============================================================================================')
  console.log(`OVERALL RESULT: ${allPassed ? 'ALL VIEWPORT CONTAINMENT TESTS PASSED' : 'FAILED'}`)
  console.log('=============================================================================================')
  if (!allPassed) process.exit(1)
}

main()
