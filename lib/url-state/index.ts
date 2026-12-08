// lib/url-state/index.ts — Central URL state module and 400ms debounced useUrlState hook preserving hash
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readAllowLinkAutostart, readAutostartDelay } from '@/lib/autostart-manager'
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
  onInitialLoad?: (parsed: ParsedUrlStateResult<K>) => void,
  options?: { pauseUrlSync?: boolean }
): UseUrlStateReturn<K> {
  const [initialParsed, setInitialParsed] = useState<ParsedUrlStateResult<K>>(() =>
    parseUrlStateForPage(page, '', { allowLinkAutostart: false })
  )

  const [bannerVisible, setBannerVisible] = useState<boolean>(false)
  const [autostartRequested, setAutostartRequested] = useState<boolean>(false)
  const [allowAutostart, setAllowAutostart] = useState<boolean>(false)
  const [clientBase, setClientBase] = useState<{ origin: string; pathname: string; hash: string }>({
    origin: 'https://ledgerly.local',
    pathname: `/${page === 'vanity' ? '' : page}`,
    hash: '',
  })

  const onInitialLoadRef = useRef<typeof onInitialLoad>(onInitialLoad)
  const didRunInitRef = useRef<boolean>(false)

  useEffect(() => {
    onInitialLoadRef.current = onInitialLoad
  }, [onInitialLoad])

  useEffect(() => {
    setClientBase({
      origin: window.location.origin,
      pathname: window.location.pathname,
      hash: window.location.hash || '',
    })
    const liveAllowed = readAllowLinkAutostart()
    const defaultDelaySeconds = readAutostartDelay()
    setAllowAutostart((prev) => (prev === liveAllowed ? prev : liveAllowed))
    if (didRunInitRef.current) return
    didRunInitRef.current = true
    const searchStr = typeof window !== 'undefined' ? window.location.search : ''
    if (searchStr) {
      const liveParsed = parseUrlStateForPage(page, searchStr, {
        allowLinkAutostart: liveAllowed,
        defaultDelaySeconds,
      })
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

  const syncPaused = page === 'vanity' || (options?.pauseUrlSync !== undefined ? options.pauseUrlSync : autostartRequested)

  // 400ms debounced replaceState preserving window.location.hash and creating zero history entries
  useEffect(() => {
    if (typeof window === 'undefined' || syncPaused || page === 'vanity') return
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
  }, [page, queryString, syncPaused])

  const shareUrl = useMemo(() => {
    const { origin, pathname, hash } = clientBase
    if (page === 'vanity') return `${origin}${pathname}${hash}`
    return queryString ? `${origin}${pathname}?${queryString}${hash}` : `${origin}${pathname}${hash}`
  }, [page, clientBase, queryString])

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
