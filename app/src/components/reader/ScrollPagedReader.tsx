// 上下滑动整页阅读：PDF（按需渲染画布）与 CBZ（图片）连成一条可上下滚动的长页；支持页面缩放（内容宽度随缩放变化）
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Annotation, CbzContent, HlColor, PdfContent } from '../../types'
import { isAbortError, openPdf, renderPdfPage } from '../../lib/pdf'
import { clamp } from '../../lib/util'
import type { ReaderJump, ReaderState } from './types'
import type { PagedReaderHandle } from './PagedReader'
import { PdfTextLayer } from './PdfTextLayer'

export interface ScrollPagedReaderProps {
  content: PdfContent | CbzContent
  initialPage: number
  jump: ReaderJump | null
  onState: (s: ReaderState) => void
  zoom?: number
  annotations?: Annotation[]
  enabled?: boolean
  onCreateAnnotation?: (input: { chapterId: string; start: number; end: number; text: string; color: HlColor }) => void
  onOpenAnnotation?: (a: Annotation) => void
  onWriteNote?: (draft: { start: number; end: number; text: string; color: HlColor; note: string }, chapterId: string) => void
}

const GAP = 14
const CBZ_RATIO = 2 / 2.9
const PDF_RATIO = 1.414

export const ScrollPagedReader = forwardRef<PagedReaderHandle, ScrollPagedReaderProps>(function ScrollPagedReader(
  props,
  ref,
) {
  const {
    content,
    initialPage,
    jump,
    onState,
    zoom = 1,
    annotations = [],
    enabled = true,
    onCreateAnnotation,
    onOpenAnnotation,
    onWriteNote,
  } = props
  const kind = content.kind
  const pageCount = kind === 'pdf' ? content.pageCount : content.pages.length
  const z = clamp(zoom, 1, 3)
  const [page, setPage] = useState(() => clamp(initialPage, 0, Math.max(0, pageCount - 1)))
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [urls, setUrls] = useState<string[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)
  const [trackW, setTrackW] = useState(0)
  const [canvasGen, setCanvasGen] = useState(0)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  const [defaultRatio, setDefaultRatio] = useState(kind === 'cbz' ? CBZ_RATIO : PDF_RATIO)
  const [visible, setVisible] = useState<Record<number, boolean>>({})

  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const topsRef = useRef<number[]>([])
  const renderedRef = useRef<Record<number, string>>({})
  const runSeqRef = useRef(0)
  const pageRef = useRef(page)
  pageRef.current = page
  const zoomRef = useRef(z)
  zoomRef.current = z
  const onStateRef = useRef(onState)
  onStateRef.current = onState
  const processedJumpRef = useRef(0)
  const didInitialRef = useRef(false)
  const scrollRafRef = useRef<number | null>(null)
  const didZoomRef = useRef(z)

  const ready = kind === 'pdf' ? Boolean(doc) : urls.length > 0
  const ratioOf = useCallback((i: number) => ratios[i] || defaultRatio, [ratios, defaultRatio])
  // 缩放后的内容宽度（基准宽度 × 缩放；宽度变大后可横向滚动 / 平移）
  const contentW = trackW > 0 ? Math.round(trackW * z) : 0

  // ---- 轨道基准宽度 ----
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      if (w < 40) return
      const next = Math.round(clamp(w - (w < 640 ? 16 : 56), 280, 900))
      setTrackW((prev) => (Math.abs(prev - next) < 2 ? prev : next))
    }
    measure()
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure)
      ro.observe(el)
    }
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  // ---- CBZ：图片对象 URL ----
  useEffect(() => {
    if (kind !== 'cbz') {
      setUrls([])
      return
    }
    const pages = (content as CbzContent).pages
    const list = pages.map((b) => URL.createObjectURL(b))
    setUrls(list)
    setRatios({})
    return () => {
      for (const u of list) {
        try {
          URL.revokeObjectURL(u)
        } catch {
          /* ignore */
        }
      }
    }
  }, [content, kind])

  // ---- PDF：打开文档 ----
  useEffect(() => {
    if (kind !== 'pdf') {
      setDoc(null)
      return
    }
    let alive = true
    setDoc(null)
    setErr(null)
    setRatios({})
    setDefaultRatio(PDF_RATIO)
    renderedRef.current = {}
    let opened: PDFDocumentProxy | null = null
    openPdf((content as PdfContent).data)
      .then(async (d) => {
        opened = d
        if (!alive) {
          void d.destroy()
          return
        }
        // 先量第一页比例，占位高度更准，避免滚动位置跳动
        try {
          const first = await d.getPage(1)
          const base = first.getViewport({ scale: 1 })
          first.cleanup()
          if (alive && base.width > 0) setDefaultRatio(base.height / base.width)
        } catch {
          /* ignore */
        }
        if (alive) setDoc(d)
      })
      .catch((e) => {
        if (alive) setErr(e?.message ? `PDF 打开失败：${e.message}` : 'PDF 打开失败')
      })
    return () => {
      alive = false
      if (opened) {
        try {
          void opened.destroy()
        } catch {
          /* ignore */
        }
      }
    }
  }, [content, kind, retryTick])

  // ---- 页面位置缓存（滚动判定用，避免每次滚动都读几十上百个 rect） ----
  const measureTops = useCallback(() => {
    const sc = scrollerRef.current
    if (!sc) return
    const base = sc.getBoundingClientRect().top - sc.scrollTop
    const list: number[] = []
    for (let i = 0; i < pageCount; i++) {
      const el = pageRefs.current[i]
      list.push(el ? el.getBoundingClientRect().top - base : 0)
    }
    topsRef.current = list
  }, [pageCount])

  const markDirty = useCallback(() => {
    topsRef.current = []
  }, [])

  // 高度 / 比例 / 宽度 / 缩放变化后重算
  useLayoutEffect(() => {
    if (!ready || contentW < 100) return
    measureTops()
  }, [ready, contentW, ratios, urls, pageCount, kind, measureTops])

  // ---- 可见页（PDF 懒渲染，远离视口的画布不占内存） ----
  useEffect(() => {
    const sc = scrollerRef.current
    if (!sc || kind !== 'pdf' || !doc) return
    if (typeof IntersectionObserver === 'undefined') {
      // 极旧内核兜底：全部渲染
      const all: Record<number, boolean> = {}
      for (let i = 0; i < pageCount; i++) all[i] = true
      setVisible(all)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        setVisible((prev) => {
          let changed = false
          const next = { ...prev }
          for (const en of entries) {
            const idx = Number((en.target as HTMLElement).dataset.page)
            if (!Number.isFinite(idx)) continue
            if (en.isIntersecting) {
              if (!next[idx]) {
                next[idx] = true
                changed = true
              }
            } else if (next[idx]) {
              delete next[idx]
              changed = true
            }
          }
          return changed ? next : prev
        })
      },
      { root: sc, rootMargin: '110% 0px' },
    )
    for (let i = 0; i < pageCount; i++) {
      const el = pageRefs.current[i]
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [kind, doc, pageCount, ready, contentW])

  // 内容宽度（缩放）变化或重试时：让每页换一块新画布、清除已画标记，避免同一 canvas 并发渲染
  useEffect(() => {
    renderedRef.current = {}
    setCanvasGen((n) => n + 1)
    setVisible((prev) => (Object.keys(prev).length ? { ...prev } : prev))
  }, [contentW, retryTick])

  // ---- PDF：渲染可见页（先画到临时画布再拷贝到页面画布；旧任务可取消） ----
  useEffect(() => {
    if (kind !== 'pdf' || !doc || contentW < 100) return
    let cancelled = false
    const ac = new AbortController()
    const myRun = ++runSeqRef.current
    const stale = () => cancelled || ac.signal.aborted || myRun !== runSeqRef.current
    const genKey = `${contentW}:${retryTick}`
    const dpr0 = Math.min(2, window.devicePixelRatio || 1)
    const pxW = Math.min(1900, contentW * dpr0)
    const dprUse = Math.max(0.6, Math.min(3, pxW / contentW))
    const run = async () => {
      const keys = Object.keys(visible)
        .map(Number)
        .sort((a, b) => a - b)
      for (const i of keys) {
        if (stale()) return
        if (i < 0 || i >= pageCount) continue
        const canvas = pageRefs.current[i]?.querySelector('canvas.page-canvas') as HTMLCanvasElement | null
        if (!canvas || canvas.dataset.gen !== genKey || renderedRef.current[i] === genKey) continue
        const scratch = document.createElement('canvas')
        try {
          const p = await doc.getPage(i + 1)
          const base = p.getViewport({ scale: 1 })
          const ratio = base.width > 0 ? base.height / base.width : PDF_RATIO
          p.cleanup()
          if (stale()) return
          setRatios((prev) => (Math.abs((prev[i] || 0) - ratio) < 0.001 ? prev : { ...prev, [i]: ratio }))
          await renderPdfPage(doc, i + 1, scratch, contentW, dprUse, ac.signal)
          if (stale()) return
          const target = pageRefs.current[i]?.querySelector('canvas.page-canvas') as HTMLCanvasElement | null
          // 只用最新一次渲染结果：目标画布被换掉（key 变化）时放弃旧结果，等下一次重绘
          if (!target || target.dataset.gen !== genKey) continue
          target.width = scratch.width
          target.height = scratch.height
          target.style.width = `${contentW}px`
          target.style.height = `${Math.round(contentW * ratio)}px`
          const ctx = target.getContext('2d', { alpha: false })
          if (ctx) ctx.drawImage(scratch, 0, 0)
          renderedRef.current[i] = genKey
        } catch (e: any) {
          if (!stale() && !isAbortError(e)) {
            setErr(e?.message ? `这一页没能画出来：${e.message}` : '这一页没能画出来')
          }
        } finally {
          scratch.width = 0
          scratch.height = 0
        }
      }
    }
    void run()
    return () => {
      cancelled = true
      ac.abort()
    }
  }, [visible, doc, contentW, kind, pageCount, retryTick])

  // 离开发视口的画布已卸载，下次进入时允许重画
  useEffect(() => {
    for (const key of Object.keys(renderedRef.current)) {
      if (!visible[Number(key)]) delete renderedRef.current[Number(key)]
    }
  }, [visible])

  // ---- 滚动 → 当前页 ----
  const computePage = useCallback(() => {
    const sc = scrollerRef.current
    if (!sc || pageCount < 1) return
    if (topsRef.current.length !== pageCount) measureTops()
    const tops = topsRef.current
    const probe = sc.scrollTop + Math.min(sc.clientHeight * 0.36, 240)
    let lo = 0
    let hi = pageCount - 1
    let cur = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if ((tops[mid] ?? 0) <= probe) {
        cur = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) cur = pageCount - 1
    setPage((prev) => (prev === cur ? prev : cur))
  }, [measureTops, pageCount])

  const onScroll = useCallback(() => {
    if (scrollRafRef.current != null) return
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null
      computePage()
    })
  }, [computePage])

  const scrollToPage = useCallback(
    (p: number, smooth = false) => {
      const sc = scrollerRef.current
      if (!sc) return
      const targetPage = clamp(p, 0, Math.max(0, pageCount - 1))
      if (topsRef.current.length !== pageCount) measureTops()
      const tops = topsRef.current
      if (!tops.length) return
      const base = tops[0] || 0
      const max = Math.max(0, sc.scrollHeight - sc.clientHeight)
      const top = clamp((tops[targetPage] ?? base) - base, 0, max)
      sc.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' })
      // 放大后内容比视口宽：横向居中
      const maxLeft = Math.max(0, sc.scrollWidth - sc.clientWidth)
      if (maxLeft > 0) sc.scrollLeft = maxLeft / 2
      setPage(targetPage)
    },
    [measureTops, pageCount],
  )

  const jumpTo = useCallback(
    (p: number) => {
      const target = clamp(p, 0, Math.max(0, pageCount - 1))
      scrollToPage(target)
      window.setTimeout(() => scrollToPage(target), 140)
      window.setTimeout(() => scrollToPage(target), 420)
    },
    [pageCount, scrollToPage],
  )

  // 缩放变化：保持当前页可见（重排后回到当前页顶部），并滚动到 140 / 420ms 校正
  useEffect(() => {
    if (didZoomRef.current === z) return
    didZoomRef.current = z
    if (!ready || contentW < 100) return
    const p = pageRef.current
    const t1 = window.setTimeout(() => scrollToPage(p), 140)
    const t2 = window.setTimeout(() => scrollToPage(p), 420)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [z, ready, contentW, scrollToPage])

  // ---- 初始定位 ----
  useEffect(() => {
    if (didInitialRef.current) return
    if (!ready || contentW < 100) return
    const run = () => {
      if (didInitialRef.current) return
      didInitialRef.current = true
      if (initialPage > 0) jumpTo(initialPage)
      else {
        scrollToPage(0)
        window.setTimeout(() => scrollToPage(0), 240)
      }
    }
    const t1 = window.setTimeout(run, 80)
    const t2 = window.setTimeout(run, 340)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [ready, contentW, initialPage, jumpTo, scrollToPage])

  // ---- 外部跳转（目录 / 搜索 / 书签 / 出处） ----
  useEffect(() => {
    if (!jump || processedJumpRef.current === jump.nonce) return
    if (!ready || contentW < 100) return
    processedJumpRef.current = jump.nonce
    if (jump.page != null) jumpTo(jump.page)
  }, [jump, ready, contentW, jumpTo])

  // ---- 上报状态 ----
  useEffect(() => {
    if (!ready || pageCount < 1) return
    const textPages = kind === 'pdf' ? (content as PdfContent).textPages : undefined
    const raw = textPages?.[page] || ''
    const excerpt = raw.replace(/\s+/g, ' ').trim().slice(0, 48)
    onStateRef.current({
      kind,
      chapterIndex: page,
      chapterId: `p${page + 1}`,
      chapterTitle: `第 ${page + 1} 页`,
      page,
      pageCount,
      offset: page,
      percent: pageCount <= 1 ? 1 : page / (pageCount - 1),
      excerpt: excerpt || `第 ${page + 1} 页`,
    })
  }, [ready, page, pageCount, kind, content])

  useImperativeHandle(
    ref,
    () => ({
      next() {
        scrollToPage(pageRef.current + 1)
      },
      prev() {
        scrollToPage(pageRef.current - 1)
      },
      goToPage(p: number) {
        scrollToPage(p)
      },
    }),
    [scrollToPage],
  )

  // 每页高度（PDF 用比例算；CBZ 用图片自然比例，未加载时用 2/2.9 占位）
  const pageHeights = useMemo(() => {
    if (contentW < 40) return [] as number[]
    const list: number[] = []
    for (let i = 0; i < pageCount; i++) list.push(Math.round(contentW * ratioOf(i)))
    return list
  }, [pageCount, ratioOf, contentW])

  return (
    <div
      className={`paged-reader scroll-paged scroll-${kind}${z > 1.001 ? ' is-zoomed' : ''}`}
      data-kind={kind}
      data-testid="vertical-paged-reader"
    >
      <div className="vp-scroller" ref={scrollerRef} onScroll={onScroll}>
        <div className="vp-track" ref={trackRef} style={{ width: contentW ? `${contentW}px` : undefined }}>
          {ready
            ? Array.from({ length: pageCount }, (_, i) => (
                <div
                  key={i}
                  className="vp-page"
                  data-page={i}
                  ref={(el) => {
                    pageRefs.current[i] = el
                  }}
                  style={{ height: pageHeights[i] ? `${pageHeights[i]}px` : undefined, marginBottom: GAP }}
                >
                  {kind === 'pdf' ? (
                    <>
                      {visible[i] && doc ? (
                        <>
                          <canvas
                            key={`${i}-${canvasGen}`}
                            data-gen={`${contentW}:${retryTick}`}
                            className="page-canvas"
                            data-testid="pdf-canvas"
                            aria-label={`第 ${i + 1} 页`}
                          />
                          {onCreateAnnotation && onOpenAnnotation && onWriteNote ? (
                            <PdfTextLayer
                              doc={doc}
                              page={i + 1}
                              cssW={contentW}
                              cssH={pageHeights[i] || Math.round(contentW * ratioOf(i))}
                              annotations={annotations}
                              enabled={enabled}
                              onCreateAnnotation={onCreateAnnotation}
                              onOpenAnnotation={onOpenAnnotation}
                              onWriteNote={onWriteNote}
                            />
                          ) : null}
                        </>
                      ) : (
                        <div className="vp-ph" aria-hidden="true">
                          {i + 1}
                        </div>
                      )}
                    </>
                  ) : urls[i] ? (
                    <>
                      <img
                        className="page-img"
                        src={urls[i]}
                        alt={`第 ${i + 1} 页`}
                        draggable={false}
                        loading="lazy"
                        decoding="async"
                        onLoad={(e) => {
                          const img = e.currentTarget
                          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                            const ratio = img.naturalHeight / img.naturalWidth
                            setRatios((prev) =>
                              Math.abs((prev[i] || 0) - ratio) < 0.001 ? prev : { ...prev, [i]: ratio },
                            )
                          }
                        }}
                      />
                      <div className="vp-ph" aria-hidden="true">
                        {i + 1}
                      </div>
                    </>
                  ) : (
                    <div className="vp-ph" aria-hidden="true">
                      第 {i + 1} 页
                    </div>
                  )}
                </div>
              ))
            : null}
        </div>
      </div>

      {kind === 'pdf' && !doc && !err ? <div className="vp-status">正在打开 PDF…</div> : null}
      {kind === 'cbz' && !ready && !err ? <div className="vp-status">正在整理画页…</div> : null}
      {err ? (
        <div className="vp-status vp-status-err" role="alert">
          <p>{err}</p>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setErr(null)
              markDirty()
              renderedRef.current = {}
              setRetryTick((t) => t + 1)
            }}
          >
            再试一次
          </button>
        </div>
      ) : null}
    </div>
  )
})
