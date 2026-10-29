// lib/url-state/index.ts — Central URL state module and 400ms debounced useUrlState hook preserving hash
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readAllowLinkAutostart } from '@/lib/autostart-manager'
import {
  parseUrlStateForPage,
  serializeUrlStateForPage,
  type PageStateMap,
  type ParsedUrlStateResult,
} from '@/lib/url-state/parser'
import type { UrlPageId } from '@/lib/url-state/schemas'

export * from '@/lib/url-state/schemas'
export * from '@/lib/url-state/parser'

export interface UseUrlStateReturn<K extends UrlPageId> {
  initialParsed: ParsedUrlStateResult<K>
  loadedFromLink: boolean
  appliedParts: string[]
  ignoredParts: string[]
  dismissBanner: () => void
  shareUrl: string
  isUrlTooLong: boolean
  autostart: {
    requested: boolean
    allowed: boolean
    delaySeconds: number
    cancel: () => void
  }
}

export function useUrlState<K extends UrlPageId>(
  page: K,
  currentState: Partial<PageStateMap[K]>,
  onInitialLoad?: (parsed: ParsedUrlStateResult<K>) => void
): UseUrlStateReturn<K> {
  const [initialParsed, setInitialParsed] = useState<ParsedUrlStateResult<K>>(() => {
    if (typeof window === 'undefined') {
      return parseUrlStateForPage(page, '', { allowLinkAutostart: false })
    }
    return parseUrlStateForPage(page, window.location.search, {
      allowLinkAutostart: readAllowLinkAutostart(),
    })
  })

  const [bannerVisible, setBannerVisible] = useState<boolean>(initialParsed.loadedFromLink)
  const [autostartRequested, setAutostartRequested] = useState<boolean>(() => {
    const s = initialParsed.state
    return 'autostart' in s ? Boolean(s.autostart) : false
  })
  const [allowAutostart, setAllowAutostart] = useState<boolean>(() =>
    typeof window !== 'undefined' ? readAllowLinkAutostart() : false
  )

  const onInitialLoadRef = useRef<typeof onInitialLoad>(onInitialLoad)
  const didRunInitRef = useRef<boolean>(false)

  useEffect(() => {
    onInitialLoadRef.current = onInitialLoad
  }, [onInitialLoad])

  useEffect(() => {
    const liveAllowed = readAllowLinkAutostart()
    setAllowAutostart((prev) => (prev === liveAllowed ? prev : liveAllowed))
    if (didRunInitRef.current) return
    didRunInitRef.current = true
    const searchStr = typeof window !== 'undefined' ? window.location.search : ''
    if (searchStr) {
      const liveParsed = parseUrlStateForPage(page, searchStr, { allowLinkAutostart: liveAllowed })
      setInitialParsed(liveParsed)
      setBannerVisible(liveParsed.loadedFromLink)
      if ('autostart' in liveParsed.state && liveParsed.state.autostart) {
        setAutostartRequested(true)
      }
      if (liveParsed.loadedFromLink && onInitialLoadRef.current) {
        onInitialLoadRef.current(liveParsed)
      }
    }
  }, [page])

  const queryString = useMemo(
    () => serializeUrlStateForPage(page, currentState),
    [page, currentState]
  )

  // 400ms debounced replaceState preserving window.location.hash and creating zero history entries
  useEffect(() => {
    if (typeof window === 'undefined' || autostartRequested) return
    const timer = window.setTimeout(() => {
      const pathname = window.location.pathname
      const hash = window.location.hash || ''
      const nextUrl = queryString ? `${pathname}?${queryString}${hash}` : `${pathname}${hash}`
      const currentUrl = `${pathname}${window.location.search}${hash}`
      if (nextUrl !== currentUrl) {
        window.history.replaceState(window.history.state, '', nextUrl)
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [queryString, autostartRequested])

  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ledgerly.local'
    const pathname = typeof window !== 'undefined' ? window.location.pathname : `/${page === 'vanity' ? '' : page}`
    const hash = typeof window !== 'undefined' ? window.location.hash : ''
    return queryString ? `${origin}${pathname}?${queryString}${hash}` : `${origin}${pathname}${hash}`
  }, [page, queryString])

  const delaySeconds = useMemo(() => {
    const s = initialParsed.state
    return 'delay' in s && typeof s.delay === 'number' ? s.delay : 30
  }, [initialParsed.state])

  const dismissBanner = useCallback(() => setBannerVisible(false), [])
  const cancelAutostart = useCallback(() => setAutostartRequested(false), [])

  return {
    initialParsed,
    loadedFromLink: bannerVisible,
    appliedParts: initialParsed.appliedParts,
    ignoredParts: initialParsed.ignoredParts,
    dismissBanner,
    shareUrl,
    isUrlTooLong: shareUrl.length > 1500,
    autostart: {
      requested: autostartRequested,
      allowed: allowAutostart,
      delaySeconds,
      cancel: cancelAutostart,
    },
  }
}
