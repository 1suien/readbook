// 路由、数据订阅等通用 Hook
import { useCallback, useEffect, useRef, useState } from 'react'
import { subscribeDb } from './lib/events'

export interface AppRoute {
  page: 'library' | 'book' | 'read' | 'notes' | 'memory' | 'stats' | 'settings' | 'unknown'
  id?: string
  query: URLSearchParams
  raw: string
}

export function parseHash(hash: string): AppRoute {
  const raw = hash.replace(/^#/, '') || '/'
  const [pathPart, queryPart] = raw.split('?')
  const query = new URLSearchParams(queryPart || '')
  const seg = pathPart.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  })
  if (seg.length === 0) return { page: 'library', query, raw }
  const head = seg[0]
  if (head === 'shelf' || head === 'library') return { page: 'library', query, raw }
  if (head === 'book' && seg[1]) return { page: 'book', id: seg[1], query, raw }
  if (head === 'read' && seg[1]) return { page: 'read', id: seg[1], query, raw }
  if (head === 'notes') return { page: 'notes', query, raw }
  if (head === 'memory') return { page: 'memory', id: seg[1], query, raw }
  if (head === 'stats') return { page: 'stats', query, raw }
  if (head === 'settings') return { page: 'settings', query, raw }
  return { page: 'unknown', query, raw }
}

export function navigate(to: string, replace = false): void {
  const target = `#${to.startsWith('/') ? to : `/${to}`}`
  if (location.hash === target) return
  if (replace) {
    history.replaceState(null, '', target)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    location.hash = target
  }
}

export function useRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => parseHash(location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

/** 订阅数据库变化并重新执行 loader；loader 需为稳定依赖（deps 控制）。 */
export function useDbData<T>(loader: () => Promise<T>, deps: unknown[], initial: T | null = null): { data: T | null; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(initial)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const seq = useRef(0)

  useEffect(() => {
    let alive = true
    const run = async () => {
      const mySeq = ++seq.current
      try {
        const result = await loaderRef.current()
        if (alive && mySeq === seq.current) {
          setData(result)
          setLoading(false)
        }
      } catch (err) {
        console.error('[useDbData]', err)
        if (alive && mySeq === seq.current) setLoading(false)
      }
    }
    run()
    const unsub = subscribeDb(run)
    return () => {
      alive = false
      unsub()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, loading, reload }
}

/** 点击浮层外部 / Esc 关闭 */
export function useEscape(active: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onClose])
}
