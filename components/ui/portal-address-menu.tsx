// components/ui/portal-address-menu.tsx — Shared portal-rendered fixed-position address action menu with submenu support, collision handling, and keyboard navigation
'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter } from 'next/navigation'
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { shouldPreventAutoFocusOnTouch } from '@/lib/mobile-layer-close'
import {
  computePortalMenuPosition,
  isAnchorOutOfView,
  type ComputedPortalMenuPosition,
} from '@/lib/portal-menu-position'

export interface PortalAddressMenuItem {
  id: string
  label: string
  icon?: React.ReactNode
  href?: string
  internalHref?: string
  disabled?: boolean
  tone?: 'default' | 'emerald' | 'sky' | 'amber' | 'rose'
  dividerBefore?: boolean
  onSelect?: () => void
  children?: PortalAddressMenuItem[]
}

interface PortalAddressMenuProps {
  ariaLabel: string
  items: PortalAddressMenuItem[]
  menuWidth?: number
  triggerContent?: React.ReactNode
  triggerClassName?: string
  triggerTitle?: string
}

const TONE_CLASSES: Record<NonNullable<PortalAddressMenuItem['tone']>, string> = {
  default: 'text-slate-200 hover:bg-slate-900',
  emerald: 'text-emerald-300 hover:bg-slate-900 font-medium',
  sky: 'text-sky-300 hover:bg-slate-900',
  amber: 'text-amber-300 hover:bg-slate-900',
  rose: 'text-rose-300 hover:bg-rose-950/40',
}

export const PortalAddressMenu = ({
  ariaLabel,
  items,
  menuWidth = 208,
  triggerContent,
  triggerClassName,
  triggerTitle,
}: PortalAddressMenuProps): React.ReactElement => {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState<boolean>(false)
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState<number>(0)
  const [coords, setCoords] = useState<ComputedPortalMenuPosition | null>(null)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<Array<HTMLElement | null>>([])

  const closeMenu = useCallback((returnFocus = false): void => {
    setOpen(false)
    setOpenSubmenuId(null)
    if (returnFocus) {
      requestAnimationFrame(() => anchorRef.current?.focus())
    }
  }, [])

  const updatePosition = useCallback((): void => {
    if (!anchorRef.current || typeof window === 'undefined') return
    const rect = anchorRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const measuredHeight = menuRef.current?.scrollHeight || Math.max(120, items.length * 34 + 12)
    setCoords(computePortalMenuPosition(rect, menuWidth, measuredHeight, vw, vh))
  }, [items.length, menuWidth])

  const checkAnchorLost = useCallback((): boolean => {
    if (!anchorRef.current || typeof window === 'undefined') return false
    const rect = anchorRef.current.getBoundingClientRect()
    return isAnchorOutOfView(rect, window.innerWidth, window.innerHeight)
  }, [])

  useEffect(() => {
    setOpen(false)
    setOpenSubmenuId(null)
  }, [pathname])

  useMobileLayer({
    open,
    onClose: () => closeMenu(false),
    layerRefs: [menuRef],
    anchorRefs: [anchorRef],
    closeOnEscape: false,
    onReposition: updatePosition,
    onResizeAttempt: checkAnchorLost,
    onOuterScrollAttempt: checkAnchorLost,
  })

  useEffect(() => {
    if (!open) return
    updatePosition()
    const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    const raf = requestAnimationFrame(() => {
      updatePosition()
      const firstEnabled = items.findIndex((it) => !it.disabled)
      const targetIdx = firstEnabled >= 0 ? firstEnabled : 0
      setActiveIndex(targetIdx)
      if (!shouldPreventAutoFocusOnTouch(coarse)) {
        itemRefs.current[targetIdx]?.focus()
      }
    })
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeMenu(true)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, items, updatePosition, closeMenu])

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const enabledIndices = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0)
    if (enabledIndices.length === 0) return
    const currentPos = Math.max(0, enabledIndices.indexOf(activeIndex))

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const nextIdx = enabledIndices[(currentPos + 1) % enabledIndices.length]
      setActiveIndex(nextIdx)
      itemRefs.current[nextIdx]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const prevIdx = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length]
      setActiveIndex(prevIdx)
      itemRefs.current[prevIdx]?.focus()
    } else if (e.key === 'Enter' || e.key === ' ') {
      const current = items[activeIndex]
      if (current && !current.disabled) {
        if (current.children && current.children.length > 0) {
          e.preventDefault()
          setOpenSubmenuId((prev) => (prev === current.id ? null : current.id))
        } else if (current.internalHref) {
          e.preventDefault()
          current.onSelect?.()
          closeMenu(false)
          router.push(current.internalHref)
        } else if (!current.href) {
          e.preventDefault()
          current.onSelect?.()
          closeMenu(true)
        }
      }
    }
  }

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title={triggerTitle}
        onClick={() => {
          setOpen((prev) => !prev)
          setOpenSubmenuId(null)
        }}
        className={
          triggerClassName ??
          'min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer'
        }
      >
        {triggerContent ?? <MoreHorizontal className="w-3.5 h-3.5" />}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            onKeyDown={handleMenuKeyDown}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 9999,
            }}
            className="overflow-y-auto rounded-md border border-slate-700 bg-slate-950 py-1 shadow-2xl text-left font-sans text-xs focus:outline-none"
          >
            {items.map((item, idx) => {
              const toneClass = TONE_CLASSES[item.tone ?? 'default']
              const baseClass = `w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 flex items-center gap-2 text-left transition-colors focus:bg-slate-800 focus:outline-none ${toneClass} ${
                item.dividerBefore ? 'border-t border-slate-800/80 mt-0.5 pt-1.5' : ''
              } ${item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`
              const hasChildren = Boolean(item.children && item.children.length > 0)
              const submenuOpen = hasChildren && openSubmenuId === item.id

              if (item.href && !item.disabled && !hasChildren) {
                return (
                  <a
                    key={item.id}
                    ref={(el) => { itemRefs.current[idx] = el }}
                    role="menuitem"
                    tabIndex={activeIndex === idx ? 0 : -1}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      item.onSelect?.()
                      closeMenu(false)
                    }}
                    className={baseClass}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </a>
                )
              }

              return (
                <div key={item.id}>
                  <button
                    ref={(el) => { itemRefs.current[idx] = el }}
                    role="menuitem"
                    aria-haspopup={hasChildren ? 'menu' : undefined}
                    aria-expanded={hasChildren ? submenuOpen : undefined}
                    type="button"
                    disabled={item.disabled}
                    tabIndex={activeIndex === idx ? 0 : -1}
                    onClick={() => {
                      if (item.disabled) return
                      if (hasChildren) {
                        setOpenSubmenuId((prev) => (prev === item.id ? null : item.id))
                        requestAnimationFrame(() => updatePosition())
                        return
                      }
                      item.onSelect?.()
                      if (item.internalHref) {
                        closeMenu(false)
                        router.push(item.internalHref)
                      } else {
                        closeMenu(true)
                      }
                    }}
                    className={baseClass}
                  >
                    {item.icon}
                    <span className="truncate flex-1">{item.label}</span>
                    {hasChildren && (
                      submenuOpen
                        ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {hasChildren && submenuOpen && item.children && (
                    <div
                      role="menu"
                      aria-label={`${item.label} options`}
                      className="mx-1.5 my-1 rounded border border-slate-800 bg-slate-900/90 py-1"
                    >
                      {item.children.map((child) => {
                        const childTone = TONE_CLASSES[child.tone ?? 'default']
                        return (
                          <button
                            key={child.id}
                            role="menuitem"
                            type="button"
                            disabled={child.disabled}
                            onClick={() => {
                              if (child.disabled) return
                              child.onSelect?.()
                              if (child.internalHref) {
                                closeMenu(false)
                                router.push(child.internalHref)
                              } else {
                                closeMenu(true)
                              }
                            }}
                            className={`w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 flex items-center gap-2 text-left text-[11px] transition-colors focus:bg-slate-800 focus:outline-none ${childTone} ${
                              child.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            {child.icon}
                            <span className="truncate">{child.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>,
          document.body
        )}
    </>
  )
}

