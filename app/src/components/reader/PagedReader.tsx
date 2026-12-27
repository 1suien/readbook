// 整页阅读器：PDF（pdf.js 画布）与 CBZ（图片），支持左右翻页与缩放平移
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Annotation, CbzContent, HlColor, PdfContent } from '../../types'
import { isAbortError, openPdf, renderPdfPage } from '../../lib/pdf'
import { clamp } from '../../lib/util'
import type { ReaderJump, ReaderState } from './types'
import { PdfTextLayer } from './PdfTextLayer'

export interface PagedReaderHandle {
  next(): void
  prev(): void
  goToPage(page: number): void
}

export interface PagedReaderProps {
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

export const PagedReader = forwardRef<PagedReaderHandle, PagedReaderProps>(function PagedReader(props, ref) {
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
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)
  const [zoomSeq, setZoomSeq] = useState(0)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [pageSize, setPageSize] = useState<{ page: number; w: number; h: number } | null>(null)

  const boxRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const renderTokenRef = useRef(0)
  const processedJumpRef = useRef(0)
  const onStateRef = useRef(onState)
  onStateRef.current = onState
  const pageRef = useRef(page)
  pageRef.current = page
  const zoomRef = useRef(z)
  zoomRef.current = z
  const panRef = useRef(pan)
  panRef.current = pan
  const panStartRef = useRef<{ id: number; x: number; y: number; px: number; py: number } | null>(null)
  const movedRef = useRef(false)

  // ---- 容器尺寸 ----
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      setBox((prev) => (Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1 ? prev : { w: r.width, h: r.height }))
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
    setLoading(true)
    let opened: PDFDocumentProxy | null = null
    openPdf((content as PdfContent).data)
      .then((d) => {
        opened = d
        if (!alive) {
          void d.destroy()
          return
        }
        setDoc(d)
      })
      .catch((e) => {
        if (alive) {
          setErr(e?.message ? `PDF 打开失败：${e.message}` : 'PDF 打开失败')
          setLoading(false)
        }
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

  // ---- 缩放稳定后，用更高分辨率重画当前页（捏合过程只做 CSS 缩放，不重复渲染） ----
  useEffect(() => {
    if (z <= 1.001) return
    const t = window.setTimeout(() => setZoomSeq((n) => n + 1), 280)
    return () => window.clearTimeout(t)
  }, [z])

  // ---- PDF：渲染当前页（可取消；先画到临时画布再拷贝，避免同一 canvas 并发渲染报错） ----
  useEffect(() => {
    if (kind !== 'pdf' || !doc) return
    const canvas = canvasRef.current
    if (!canvas || box.w < 40 || box.h < 40) return
    const token = ++renderTokenRef.current
    const ac = new AbortController()
    const run = async () => {
      const scratch = document.createElement('canvas')
      try {
        const p = await doc.getPage(page + 1)
        const base = p.getViewport({ scale: 1 })
        const aspect = base.height / base.width
        p.cleanup()
        const cssW = Math.max(120, Math.min(box.w, box.h / aspect))
        const baseDpr = Math.min(2, window.devicePixelRatio || 1)
        const dpr = Math.min(3, Math.max(1, Math.min(2400, cssW * baseDpr * Math.min(zoomRef.current, 2)) / cssW))
        if (token !== renderTokenRef.current || ac.signal.aborted) return
        await renderPdfPage(doc, page + 1, scratch, cssW, dpr, ac.signal)
        if (token !== renderTokenRef.current || ac.signal.aborted) return
        const vis = canvasRef.current
        if (!vis) return
        vis.width = scratch.width
        vis.height = scratch.height
        vis.style.width = `${Math.round(cssW)}px`
        vis.style.height = `${Math.round(cssW * aspect)}px`
        const ctx = vis.getContext('2d', { alpha: false })
        if (ctx) ctx.drawImage(scratch, 0, 0)
        scratch.width = 0
        scratch.height = 0
        setLoading(false)
        setErr(null)
        setPageSize({ page, w: Math.round(cssW), h: Math.round(cssW * aspect) })
      } catch (e: any) {
        if (token !== renderTokenRef.current || ac.signal.aborted || isAbortError(e)) return
        setLoading(false)
        setErr(e?.message ? `这一页没能画出来：${e.message}` : '这一页没能画出来')
      }
    }
    void run()
    return () => ac.abort()
  }, [doc, page, box.w, box.h, kind, retryTick, zoomSeq])

  // 换页 / 换书时先撤掉文字层，等新页画好再叠上
  useEffect(() => {
    setPageSize(null)
  }, [page, kind, content, retryTick])

  // ---- 页码越界保护 ----
  useEffect(() => {
    if (page >= pageCount && pageCount > 0) setPage(pageCount - 1)
  }, [page, pageCount])

  // ---- 翻页 / 缩放变化时归位平移 ----
  useEffect(() => {
    setPan({ x: 0, y: 0 })
  }, [page, kind, content])

  const clampPan = useCallback(
    (x: number, y: number) => {
      const zz = zoomRef.current
      if (zz <= 1.001) return { x: 0, y: 0 }
      const b = boxRef.current?.getBoundingClientRect()
      const el = canvasRef.current || imgRef.current
      const bw = b?.width || box.w
      const bh = b?.height || box.h
      const baseW = el?.offsetWidth || 0
      const baseH = el?.offsetHeight || 0
      const maxX = Math.max(0, (baseW * zz - bw) / 2)
      const maxY = Math.max(0, (baseH * zz - bh) / 2)
      return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) }
    },
    [box.w, box.h],
  )

  useEffect(() => {
    setPan((prev) => {
      const next = clampPan(prev.x, prev.y)
      return next.x === prev.x && next.y === prev.y ? prev : next
    })
  }, [z, box.w, box.h, clampPan])

  // ---- 放大后拖动平移 ----
  const onBoxPointerDown = (e: React.PointerEvent) => {
    if (z <= 1.001) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (panStartRef.current) return
    if (e.isPrimary === false) return
    movedRef.current = false
    panStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, px: panRef.current.x, py: panRef.current.y }
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }
  const onBoxPointerMove = (e: React.PointerEvent) => {
    const st = panStartRef.current
    if (!st || st.id !== e.pointerId) return
    if (Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y) > 4) movedRef.current = true
    setPan(clampPan(st.px + (e.clientX - st.x), st.py + (e.clientY - st.y)))
  }
  const onBoxPointerUp = (e: React.PointerEvent) => {
    if (panStartRef.current?.id === e.pointerId) panStartRef.current = null
  }

  // ---- 外部跳转 ----
  useEffect(() => {
    if (!jump || processedJumpRef.current === jump.nonce) return
    processedJumpRef.current = jump.nonce
    if (jump.page != null) {
      setPage(clamp(jump.page, 0, Math.max(0, pageCount - 1)))
    }
  }, [jump, pageCount])

  // ---- 上报状态 ----
  const ready = kind === 'pdf' ? Boolean(doc) : urls.length > 0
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

  const goPage = useCallback((p: number) => {
    setPage((prev) => {
      const next = clamp(p, 0, Math.max(0, pageCount - 1))
      return next === prev ? prev : next
    })
  }, [pageCount])

  useImperativeHandle(
    ref,
    () => ({
      next() {
        if (pageRef.current < pageCount - 1) goPage(pageRef.current + 1)
      },
      prev() {
        if (pageRef.current > 0) goPage(pageRef.current - 1)
      },
      goToPage(p: number) {
        goPage(p)
      },
    }),
    [goPage, pageCount],
  )

  const currentUrl = kind === 'cbz' && urls[page] ? urls[page] : null

  return (
    <div className={`paged-reader paged-${kind}${z > 1.001 ? ' is-zoomed' : ''}`} data-kind={kind}>
      <div
        className="paged-box"
        ref={boxRef}
        style={{ touchAction: z > 1.001 ? 'none' : undefined }}
        onPointerDown={onBoxPointerDown}
        onPointerMove={onBoxPointerMove}
        onPointerUp={onBoxPointerUp}
        onPointerCancel={onBoxPointerUp}
        onClick={(e) => {
          if (movedRef.current) {
            movedRef.current = false
            e.stopPropagation()
            e.preventDefault()
          }
        }}
      >
        <div
          className="paged-inner"
          style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${z})` }}
        >
          {kind === 'pdf' ? (
            <div
              className="paged-page"
              style={pageSize ? { width: `${pageSize.w}px`, height: `${pageSize.h}px` } : undefined}
            >
              <canvas
                ref={canvasRef}
                className={`page-canvas${loading ? ' is-loading' : ''}`}
                data-testid="pdf-canvas"
                aria-label={`第 ${page + 1} 页`}
              />
              {doc && pageSize && pageSize.page === page && onCreateAnnotation && onOpenAnnotation && onWriteNote ? (
                <PdfTextLayer
                  doc={doc}
                  page={page + 1}
                  cssW={pageSize.w}
                  cssH={pageSize.h}
                  annotations={annotations}
                  enabled={enabled}
                  onCreateAnnotation={onCreateAnnotation}
                  onOpenAnnotation={onOpenAnnotation}
                  onWriteNote={onWriteNote}
                />
              ) : null}
            </div>
          ) : null}
          {kind === 'cbz' && currentUrl ? (
            <img
              key={`${page}-${retryTick}`}
              ref={imgRef}
              className="page-img"
              src={currentUrl}
              alt={`第 ${page + 1} 页`}
              draggable={false}
              onLoad={() => setErr(null)}
              onError={() => setErr('这一页图片没能显示出来')}
            />
          ) : null}
        </div>
        {kind === 'pdf' && !doc && !err ? <div className="paged-loading">正在打开 PDF…</div> : null}
        {kind === 'pdf' && doc && loading && !err ? <div className="paged-loading paged-loading-soft">正在展开这一页…</div> : null}
        {kind === 'cbz' && urls.length === 0 && !err ? <div className="paged-loading">正在整理画页…</div> : null}
        {err ? (
          <div className="paged-error" role="alert">
            <p className="paged-error-text">{err}</p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setErr(null)
                setRetryTick((t) => t + 1)
              }}
            >
              再试一次
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
})
