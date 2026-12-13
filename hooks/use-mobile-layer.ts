// hooks/use-mobile-layer.ts — Shared hook for pointerdown/composedPath outside close, keyboard-safe viewport handling, and scrolling focused inputs into view
'use client'

import { useEffect, useRef } from 'react'
import {
  hasFocusedEditableInside,
  isEditableElement,
  isEventInsideAnyContainer,
  isKeyboardLikelyOpen,
  isKeyboardOnlyResize,
  readViewportDimensions,
  shouldCloseMobileLayer,
  shouldPreventAutoFocusOnTouch,
  type ViewportDimensions,
} from '@/lib/mobile-layer-close'

export interface UseMobileLayerOptions {
  open: boolean
  onClose: () => void
  layerRefs: ReadonlyArray<React.RefObject<HTMLElement | null>>
  anchorRefs?: ReadonlyArray<React.RefObject<HTMLElement | null>>
  closeOnEscape?: boolean
  onReposition?: (dims: ViewportDimensions) => void
  onResizeAttempt?: (dims: ViewportDimensions) => boolean
  onOuterScrollAttempt?: (dims: ViewportDimensions) => boolean
  scrollFocusedInputIntoView?: boolean
}

export const scrollElementIntoViewAboveKeyboard = (el: HTMLElement | null): void => {
  if (!el || typeof window === 'undefined') return
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  if (!coarse && window.innerWidth >= 768) return
  requestAnimationFrame(() => {
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    } catch {
      try { el.scrollIntoView(false) } catch {}
    }
  })
}

export const useMobileLayer = ({
  open,
  onClose,
  layerRefs,
  anchorRefs = [],
  closeOnEscape = true,
  onReposition,
  onResizeAttempt,
  onOuterScrollAttempt,
  scrollFocusedInputIntoView = true,
}: UseMobileLayerOptions): void => {
  const onCloseRef = useRef(onClose)
  const onRepositionRef = useRef(onReposition)
  const onResizeAttemptRef = useRef(onResizeAttempt)
  const onOuterScrollAttemptRef = useRef(onOuterScrollAttempt)
  const layerRefsRef = useRef(layerRefs)
  const anchorRefsRef = useRef(anchorRefs)

  onCloseRef.current = onClose
  onRepositionRef.current = onReposition
  onResizeAttemptRef.current = onResizeAttempt
  onOuterScrollAttemptRef.current = onOuterScrollAttempt
  layerRefsRef.current = layerRefs
  anchorRefsRef.current = anchorRefs

  useEffect(() => {
    if (!open || typeof document === 'undefined' || typeof window === 'undefined') return

    let prevViewport = readViewportDimensions()
    const baselineInnerHeight = prevViewport.innerHeight

    const getLayerEls = (): HTMLElement[] =>
      layerRefsRef.current.map((r) => r.current).filter((el): el is HTMLElement => el !== null)
    const getAnchorEls = (): HTMLElement[] =>
      anchorRefsRef.current.map((r) => r.current).filter((el): el is HTMLElement => el !== null)

    const onPointerDown = (e: PointerEvent): void => {
      const targetInLayer = isEventInsideAnyContainer(e, getLayerEls())
      const targetInAnchor = isEventInsideAnyContainer(e, getAnchorEls())
      const decision = shouldCloseMobileLayer({ event: 'pointerdown', targetInLayer, targetInAnchor })
      if (decision.shouldClose) onCloseRef.current()
    }

    const onKeyDown = (e: KeyboardEvent): void => {
      if (closeOnEscape && e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
      }
    }

    const onScroll = (e: Event): void => {
      const layerEls = getLayerEls()
      const scrollInsideLayer = isEventInsideAnyContainer(e, layerEls)
      const nextViewport = readViewportDimensions()
      const editableFocused = hasFocusedEditableInside(layerEls, document.activeElement)
      const keyboardOpen = isKeyboardLikelyOpen(nextViewport, baselineInnerHeight)
      if (scrollInsideLayer || editableFocused || keyboardOpen) return

      if (onOuterScrollAttemptRef.current) {
        const lostAnchor = onOuterScrollAttemptRef.current(nextViewport)
        const decision = shouldCloseMobileLayer({
          event: 'scroll',
          scrollInsideLayer: false,
          hasFocusedEditableInsideLayer: editableFocused,
          keyboardLikelyOpen: keyboardOpen,
          anchorOutOfView: lostAnchor,
          closeOnScroll: lostAnchor,
        })
        if (decision.shouldClose) { onCloseRef.current(); return }
      }
      onRepositionRef.current?.(nextViewport)
    }

    const handleViewportChange = (): void => {
      const layerEls = getLayerEls()
      const nextViewport = readViewportDimensions()
      const editableFocused = hasFocusedEditableInside(layerEls, document.activeElement)
      const keyboardOpen =
        isKeyboardLikelyOpen(nextViewport, baselineInnerHeight) ||
        isKeyboardOnlyResize(prevViewport, nextViewport)

      if (scrollFocusedInputIntoView && editableFocused && document.activeElement instanceof HTMLElement) {
        scrollElementIntoViewAboveKeyboard(document.activeElement)
      }

      if (onResizeAttemptRef.current) {
        const lostAnchor = onResizeAttemptRef.current(nextViewport)
        const decision = shouldCloseMobileLayer({
          event: 'resize',
          prevViewport,
          nextViewport,
          hasFocusedEditableInsideLayer: editableFocused,
          keyboardLikelyOpen: keyboardOpen,
          anchorOutOfView: lostAnchor,
        })
        prevViewport = nextViewport
        if (decision.shouldClose) { onCloseRef.current(); return }
      } else {
        prevViewport = nextViewport
      }

      if (!keyboardOpen || onRepositionRef.current) {
        onRepositionRef.current?.(nextViewport)
      }
    }

    const onFocusIn = (e: FocusEvent): void => {
      if (!scrollFocusedInputIntoView) return
      const layerEls = getLayerEls()
      if (isEditableElement(e.target) && layerEls.some((el) => el.contains(e.target instanceof Node ? e.target : null))) {
        scrollElementIntoViewAboveKeyboard(e.target)
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', handleViewportChange)
    window.visualViewport?.addEventListener('resize', handleViewportChange)
    document.addEventListener('focusin', onFocusIn)

    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', handleViewportChange)
      window.visualViewport?.removeEventListener('resize', handleViewportChange)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [open, closeOnEscape, scrollFocusedInputIntoView])
}

export const useDesktopOnlyAutoFocus = <T extends HTMLElement = HTMLElement>(
  active: boolean,
  targetRef?: React.RefObject<T | null>
): React.RefObject<T | null> => {
  const internalRef = useRef<T | null>(null)
  const resolvedRef = targetRef ?? internalRef

  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    if (shouldPreventAutoFocusOnTouch(coarse)) return
    const raf = requestAnimationFrame(() => resolvedRef.current?.focus())
    return () => cancelAnimationFrame(raf)
  }, [active, resolvedRef])

  return resolvedRef
}

export const useGlobalMobileInputScrollIntoView = (enabled = true): void => {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') return
    let lastVvHeight = window.visualViewport?.height ?? window.innerHeight
    const onFocusIn = (e: FocusEvent): void => {
      if (isEditableElement(e.target)) scrollElementIntoViewAboveKeyboard(e.target)
    }
    const onVvResize = (): void => {
      const cur = window.visualViewport?.height ?? window.innerHeight
      const shrunk = cur < lastVvHeight - 40
      lastVvHeight = cur
      if (shrunk && isEditableElement(document.activeElement)) {
        scrollElementIntoViewAboveKeyboard(document.activeElement)
      }
    }
    document.addEventListener('focusin', onFocusIn)
    window.visualViewport?.addEventListener('resize', onVvResize)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      window.visualViewport?.removeEventListener('resize', onVvResize)
    }
  }, [enabled])
}
