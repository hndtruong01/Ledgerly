// scripts/test-dom-env.ts — Shared happy-dom browser environment and React input helpers for offline component tests
import { Window } from 'happy-dom'

export interface DomEnvHandle {
  win: Window
  doc: Document
  setVisualViewportHeight: (height: number) => void
  cleanup: () => void
}

export const setupHappyDomEnv = (viewport = { width: 390, height: 844 }): DomEnvHandle => {
  const win = new Window({ url: 'http://localhost:3000/', width: viewport.width, height: viewport.height })
  let visualHeight = viewport.height
  const vpListeners = new Map<string, Set<() => void>>()
  const visualViewportMock = {
    get width(): number { return viewport.width },
    get height(): number { return visualHeight },
    offsetTop: 0,
    offsetLeft: 0,
    pageTop: 0,
    pageLeft: 0,
    scale: 1,
    addEventListener: (type: string, fn: () => void): void => {
      const set = vpListeners.get(type) ?? new Set<() => void>()
      set.add(fn)
      vpListeners.set(type, set)
    },
    removeEventListener: (type: string, fn: () => void): void => {
      vpListeners.get(type)?.delete(fn)
    },
  }
  Reflect.set(win, 'visualViewport', visualViewportMock)

  const keys = [
    'window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node',
    'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'HTMLButtonElement',
    'Event', 'CustomEvent', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'FocusEvent',
    'localStorage', 'sessionStorage', 'getComputedStyle', 'visualViewport',
    'requestAnimationFrame', 'cancelAnimationFrame',
  ]
  const prevValues = new Map<string, unknown>()
  for (const k of keys) {
    prevValues.set(k, Reflect.get(globalThis, k))
    const val = k === 'window' ? win : Reflect.get(win, k)
    if (val !== undefined) Reflect.set(globalThis, k, val)
  }

  return {
    win,
    doc: globalThis.document,
    setVisualViewportHeight: (height: number): void => {
      visualHeight = height
      for (const fn of vpListeners.get('resize') ?? []) fn()
      globalThis.window.dispatchEvent(new globalThis.Event('resize'))
    },
    cleanup: (): void => {
      for (const [k, v] of prevValues.entries()) Reflect.set(globalThis, k, v)
      void win.close()
    },
  }
}

export const triggerReactInputChange = (el: HTMLElement, value: string): void => {
  const winRef = globalThis.window
  const proto = el instanceof globalThis.HTMLSelectElement ? winRef.HTMLSelectElement.prototype : winRef.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(el, value)
  else Reflect.set(el, 'value', value)
  el.dispatchEvent(new globalThis.Event('input', { bubbles: true }))
  el.dispatchEvent(new globalThis.Event('change', { bubbles: true }))
}

export const findButtonByText = (root: ParentNode, match: string | RegExp): HTMLButtonElement | null => {
  const buttons = Array.from(root.querySelectorAll('button'))
  for (const btn of buttons) {
    const txt = (btn.textContent ?? '').trim()
    if (typeof match === 'string' ? txt.includes(match) : match.test(txt)) {
      return btn
    }
  }
  return null
}

export const flushAsyncTicks = async (ms: number = 30): Promise<void> => {
  await new Promise<void>((resolve) => { setTimeout(resolve, ms) })
}
