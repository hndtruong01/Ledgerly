// scripts/test-mobile-layer-close.ts — Unit tests for mobile layer close decisions, keyboard resize detection, and touch autoFocus guard
import {
  isKeyboardLikelyOpen,
  isKeyboardOnlyResize,
  shouldCloseMobileLayer,
  shouldPreventAutoFocusOnTouch,
  type ViewportDimensions,
} from '../lib/mobile-layer-close'

interface TestCase {
  name: string
  run: () => boolean
}

const viewportDesktop: ViewportDimensions = {
  innerWidth: 1280,
  innerHeight: 800,
  visualWidth: 1280,
  visualHeight: 800,
}

const viewportMobileOpenKeyboard: ViewportDimensions = {
  innerWidth: 390,
  innerHeight: 844,
  visualWidth: 390,
  visualHeight: 520,
}

const viewportMobileClosedKeyboard: ViewportDimensions = {
  innerWidth: 390,
  innerHeight: 844,
  visualWidth: 390,
  visualHeight: 844,
}

const viewportMobileRotated: ViewportDimensions = {
  innerWidth: 844,
  innerHeight: 390,
  visualWidth: 844,
  visualHeight: 390,
}

const tests: TestCase[] = [
  {
    name: 'isKeyboardOnlyResize returns true for pure height shrink on mobile',
    run: () => isKeyboardOnlyResize(viewportMobileClosedKeyboard, viewportMobileOpenKeyboard) === true,
  },
  {
    name: 'isKeyboardOnlyResize returns false when width changes (orientation change)',
    run: () => isKeyboardOnlyResize(viewportMobileClosedKeyboard, viewportMobileRotated) === false,
  },
  {
    name: 'isKeyboardLikelyOpen detects >= 120px visual height drop',
    run: () => isKeyboardLikelyOpen(viewportMobileOpenKeyboard) === true,
  },
  {
    name: 'isKeyboardLikelyOpen returns false for unconstrained viewport',
    run: () => isKeyboardLikelyOpen(viewportMobileClosedKeyboard) === false,
  },
  {
    name: 'shouldCloseMobileLayer closes on pointerdown outside layer and anchor',
    run: () => {
      const res = shouldCloseMobileLayer({ event: 'pointerdown', targetInLayer: false, targetInAnchor: false })
      return res.shouldClose === true && res.reason === 'outside-pointerdown'
    },
  },
  {
    name: 'shouldCloseMobileLayer ignores pointerdown inside layer',
    run: () => {
      const res = shouldCloseMobileLayer({ event: 'pointerdown', targetInLayer: true, targetInAnchor: false })
      return res.shouldClose === false && res.reason === 'inside-pointerdown'
    },
  },
  {
    name: 'shouldCloseMobileLayer ignores pointerdown inside anchor button',
    run: () => {
      const res = shouldCloseMobileLayer({ event: 'pointerdown', targetInLayer: false, targetInAnchor: true })
      return res.shouldClose === false && res.reason === 'inside-pointerdown'
    },
  },
  {
    name: 'shouldCloseMobileLayer never closes on input blur',
    run: () => {
      const res = shouldCloseMobileLayer({ event: 'blur' })
      return res.shouldClose === false && res.reason === 'ignore-blur'
    },
  },
  {
    name: 'shouldCloseMobileLayer never closes on inner scroll within layer',
    run: () => {
      const res = shouldCloseMobileLayer({ event: 'scroll', scrollInsideLayer: true })
      return res.shouldClose === false && res.reason === 'inner-scroll'
    },
  },
  {
    name: 'shouldCloseMobileLayer preserves layer on scroll while input is focused',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'scroll',
        scrollInsideLayer: false,
        hasFocusedEditableInsideLayer: true,
      })
      return res.shouldClose === false && res.reason === 'keyboard-scroll'
    },
  },
  {
    name: 'shouldCloseMobileLayer preserves layer on scroll while keyboard is open',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'scroll',
        scrollInsideLayer: false,
        keyboardLikelyOpen: true,
      })
      return res.shouldClose === false && res.reason === 'keyboard-scroll'
    },
  },
  {
    name: 'shouldCloseMobileLayer preserves layer on outer scroll when anchor remains visible',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'scroll',
        scrollInsideLayer: false,
        closeOnScroll: true,
        anchorOutOfView: false,
      })
      return res.shouldClose === false && res.reason === 'scroll-anchor-visible'
    },
  },
  {
    name: 'shouldCloseMobileLayer closes on outer scroll when anchor scrolled out of view',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'scroll',
        scrollInsideLayer: false,
        closeOnScroll: true,
        anchorOutOfView: true,
      })
      return res.shouldClose === true && res.reason === 'outer-scroll-anchor-lost'
    },
  },
  {
    name: 'shouldCloseMobileLayer ignores keyboard-induced viewport resize',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'resize',
        prevViewport: viewportMobileClosedKeyboard,
        nextViewport: viewportMobileOpenKeyboard,
      })
      return res.shouldClose === false && res.reason === 'keyboard-height-resize'
    },
  },
  {
    name: 'shouldCloseMobileLayer ignores resize while editable is focused',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'resize',
        hasFocusedEditableInsideLayer: true,
      })
      return res.shouldClose === false && res.reason === 'keyboard-open-resize'
    },
  },
  {
    name: 'shouldCloseMobileLayer closes on resize only when anchor lost from view',
    run: () => {
      const res = shouldCloseMobileLayer({
        event: 'resize',
        anchorOutOfView: true,
      })
      return res.shouldClose === true && res.reason === 'viewport-resize-anchor-lost'
    },
  },
  {
    name: 'shouldCloseMobileLayer closes on route-change navigation',
    run: () => {
      const res = shouldCloseMobileLayer({ event: 'route-change' })
      return res.shouldClose === true && res.reason === 'route-change'
    },
  },
  {
    name: 'shouldPreventAutoFocusOnTouch returns true for coarse touch pointers',
    run: () => shouldPreventAutoFocusOnTouch(true) === true,
  },
  {
    name: 'shouldPreventAutoFocusOnTouch returns false for fine desktop mouse pointers',
    run: () => shouldPreventAutoFocusOnTouch(false) === false,
  },
]

let allPassed = true
console.log('Running test-mobile-layer-close...')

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
console.log(`All ${tests.length} tests passed successfully.`)
