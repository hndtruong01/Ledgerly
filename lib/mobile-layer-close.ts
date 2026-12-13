// lib/mobile-layer-close.ts — Pure close-decision logic, composedPath hit-testing, and keyboard-viewport heuristics for mobile overlays
export interface ViewportDimensions {
  innerWidth: number
  innerHeight: number
  visualWidth: number
  visualHeight: number
}

export type MobileLayerEventKind =
  | 'pointerdown'
  | 'blur'
  | 'scroll'
  | 'resize'
  | 'visibilitychange'
  | 'route-change'

export interface MobileLayerCloseContext {
  event: MobileLayerEventKind
  targetInLayer?: boolean
  targetInAnchor?: boolean
  scrollInsideLayer?: boolean
  hasFocusedEditableInsideLayer?: boolean
  keyboardLikelyOpen?: boolean
  prevViewport?: ViewportDimensions | null
  nextViewport?: ViewportDimensions | null
  anchorOutOfView?: boolean
  closeOnScroll?: boolean
  closeOnVisibilityChange?: boolean
}

export interface MobileLayerCloseDecision {
  shouldClose: boolean
  reason: string
}

export const KEYBOARD_VIEWPORT_SHRINK_THRESHOLD_PX = 120

export const isKeyboardOnlyResize = (
  prev: ViewportDimensions,
  next: ViewportDimensions
): boolean => {
  const widthSame =
    Math.abs(prev.visualWidth - next.visualWidth) <= 1 &&
    Math.abs(prev.innerWidth - next.innerWidth) <= 1
  if (!widthSame) return false
  return next.visualHeight !== prev.visualHeight || next.innerHeight !== prev.innerHeight
}

export const isKeyboardLikelyOpen = (
  viewport: ViewportDimensions,
  baselineInnerHeight?: number
): boolean => {
  if (viewport.visualHeight > 0 && viewport.innerHeight > 0) {
    if (viewport.innerHeight - viewport.visualHeight >= KEYBOARD_VIEWPORT_SHRINK_THRESHOLD_PX) {
      return true
    }
  }
  if (
    typeof baselineInnerHeight === 'number' &&
    baselineInnerHeight > 0 &&
    baselineInnerHeight - viewport.innerHeight >= KEYBOARD_VIEWPORT_SHRINK_THRESHOLD_PX
  ) {
    return true
  }
  return false
}

export const shouldCloseMobileLayer = (ctx: MobileLayerCloseContext): MobileLayerCloseDecision => {
  if (ctx.event === 'blur') {
    return { shouldClose: false, reason: 'ignore-blur' }
  }

  if (ctx.event === 'pointerdown') {
    if (ctx.targetInLayer || ctx.targetInAnchor) {
      return { shouldClose: false, reason: 'inside-pointerdown' }
    }
    return { shouldClose: true, reason: 'outside-pointerdown' }
  }

  if (ctx.event === 'scroll') {
    if (ctx.scrollInsideLayer) {
      return { shouldClose: false, reason: 'inner-scroll' }
    }
    if (ctx.hasFocusedEditableInsideLayer || ctx.keyboardLikelyOpen) {
      return { shouldClose: false, reason: 'keyboard-scroll' }
    }
    if (!ctx.closeOnScroll) {
      return { shouldClose: false, reason: 'scroll-disabled' }
    }
    if (ctx.anchorOutOfView === false) {
      return { shouldClose: false, reason: 'scroll-anchor-visible' }
    }
    return { shouldClose: true, reason: ctx.anchorOutOfView ? 'outer-scroll-anchor-lost' : 'outer-scroll' }
  }

  if (ctx.event === 'resize') {
    if (ctx.keyboardLikelyOpen || ctx.hasFocusedEditableInsideLayer) {
      return { shouldClose: false, reason: 'keyboard-open-resize' }
    }
    if (ctx.prevViewport && ctx.nextViewport && isKeyboardOnlyResize(ctx.prevViewport, ctx.nextViewport)) {
      return { shouldClose: false, reason: 'keyboard-height-resize' }
    }
    if (ctx.anchorOutOfView) {
      return { shouldClose: true, reason: 'viewport-resize-anchor-lost' }
    }
    return { shouldClose: false, reason: 'resize-keep-open' }
  }

  if (ctx.event === 'visibilitychange') {
    return ctx.closeOnVisibilityChange
      ? { shouldClose: true, reason: 'visibility-hidden' }
      : { shouldClose: false, reason: 'ignore-visibilitychange' }
  }

  return { shouldClose: true, reason: 'route-change' }
}

export const shouldPreventAutoFocusOnTouch = (isCoarsePointer: boolean): boolean => isCoarsePointer

export const isEventInsideContainer = (
  event: Event,
  container: HTMLElement | null
): boolean => {
  if (!container) return false
  if (typeof event.composedPath === 'function') {
    const path = event.composedPath()
    for (const item of path) {
      if (item === container) return true
      if (item instanceof Node && container.contains(item)) return true
    }
  }
  return event.target instanceof Node && container.contains(event.target)
}

export const isEventInsideAnyContainer = (
  event: Event,
  containers: ReadonlyArray<HTMLElement | null | undefined>
): boolean => {
  for (const el of containers) {
    if (el && isEventInsideContainer(event, el)) return true
  }
  return false
}

export const isEditableElement = (el: unknown): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false
  if (el instanceof HTMLInputElement) {
    const nonTextTypes = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden']
    return !nonTextTypes.includes(el.type)
  }
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el.isContentEditable
}

export const hasFocusedEditableInside = (
  containers: ReadonlyArray<HTMLElement | null | undefined>,
  activeEl: Element | null
): boolean => {
  if (!isEditableElement(activeEl)) return false
  for (const el of containers) {
    if (el && el.contains(activeEl)) return true
  }
  return false
}

export const readViewportDimensions = (): ViewportDimensions => {
  if (typeof window === 'undefined') {
    return { innerWidth: 1280, innerHeight: 800, visualWidth: 1280, visualHeight: 800 }
  }
  const vv = window.visualViewport
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    visualWidth: vv ? vv.width : window.innerWidth,
    visualHeight: vv ? vv.height : window.innerHeight,
  }
}
