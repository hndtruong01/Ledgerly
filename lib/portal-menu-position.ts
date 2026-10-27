// lib/portal-menu-position.ts — Pure collision-aware viewport positioning for portal address action menus
export interface AnchorRectLike {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

export interface ComputedPortalMenuPosition {
  top: number
  left: number
  width: number
  maxHeight: number
  placement: 'bottom' | 'top'
}

const VIEWPORT_PADDING = 8
const MENU_OFFSET = 6

export const isAnchorOutOfView = (
  anchor: AnchorRectLike,
  viewportWidth: number,
  viewportHeight: number
): boolean => {
  return (
    anchor.bottom <= 0 ||
    anchor.top >= viewportHeight ||
    anchor.right <= 0 ||
    anchor.left >= viewportWidth
  )
}

export const computePortalMenuPosition = (
  anchor: AnchorRectLike,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number
): ComputedPortalMenuPosition => {
  const safeWidth = Math.min(menuWidth, Math.max(160, viewportWidth - VIEWPORT_PADDING * 2))
  const availableBelow = viewportHeight - anchor.bottom - MENU_OFFSET - VIEWPORT_PADDING
  const availableAbove = anchor.top - MENU_OFFSET - VIEWPORT_PADDING
  const maxViewportMenuHeight = Math.max(120, viewportHeight - VIEWPORT_PADDING * 2)

  let placement: 'bottom' | 'top' = 'bottom'
  let maxHeight = Math.min(menuHeight, maxViewportMenuHeight)
  let top = anchor.bottom + MENU_OFFSET

  if (availableBelow >= menuHeight) {
    placement = 'bottom'
    maxHeight = menuHeight
    top = anchor.bottom + MENU_OFFSET
  } else if (availableAbove >= menuHeight) {
    placement = 'top'
    maxHeight = menuHeight
    top = anchor.top - menuHeight - MENU_OFFSET
  } else if (availableAbove > availableBelow && availableAbove >= 120) {
    placement = 'top'
    maxHeight = Math.min(menuHeight, availableAbove)
    top = Math.max(VIEWPORT_PADDING, anchor.top - maxHeight - MENU_OFFSET)
  } else {
    placement = 'bottom'
    maxHeight = Math.min(menuHeight, Math.max(120, availableBelow))
    top = Math.min(anchor.bottom + MENU_OFFSET, viewportHeight - maxHeight - VIEWPORT_PADDING)
  }

  top = Math.max(VIEWPORT_PADDING, Math.min(top, viewportHeight - maxHeight - VIEWPORT_PADDING))

  const preferredLeft = anchor.right - safeWidth
  const left = Math.max(
    VIEWPORT_PADDING,
    Math.min(preferredLeft, viewportWidth - safeWidth - VIEWPORT_PADDING)
  )

  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(safeWidth),
    maxHeight: Math.round(maxHeight),
    placement,
  }
}
