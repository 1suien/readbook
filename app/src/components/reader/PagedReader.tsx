// 整页阅读器：PDF（pdf.js 画布）与 CBZ（图片）
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { CbzContent, PdfContent } from '../../types'
import { openPdf, renderPdfPage } from '../../lib/pdf'
import { clamp } from '../../lib/util'
import type { ReaderJump, ReaderState } from './types'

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
}

export const PagedReader = forwardRef<PagedReaderHandle, PagedReaderProps>(function PagedReader(props, ref) {
  const { content, initialPage, jump, onState } = props
  const kind = content.kind
  const pageCount = kind === 'pdf' ? content.pageCount : content.pages.length
  const [page, setPage] = useState(() => clamp(initialPage, 0, Math.max(0, pageCount - 1)))
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [urls, setUrls] = useState<string[]>([])
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)

  const boxRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const renderTokenRef = useRef(0)
  const processedJumpRef = useRef(0)
  const onStateRef = useRef(onState)
  onStateRef.current = onState
  const pageRef = useRef(page)
  pageRef.current = page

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

  // ---- PDF：渲染当前页 ----
  useEffect(() => {
    if (kind !== 'pdf' || !doc) return
    const canvas = canvasRef.current
    if (!canvas || box.w < 40 || box.h < 40) return
    const token = ++renderTokenRef.current
    const run = async () => {
      try {
        const p = await doc.getPage(page + 1)
        const base = p.getViewport({ scale: 1 })
        const aspect = base.height / base.width
        p.cleanup()
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const cssW = Math.max(120, Math.min(box.w, box.h * aspect))
        if (token !== renderTokenRef.current) return
        await renderPdfPage(doc, page + 1, canvas, cssW, dpr)
        if (token !== renderTokenRef.current) return
        setLoading(false)
        setErr(null)
      } catch (e: any) {
        if (token !== renderTokenRef.current) return
        setLoading(false)
        setErr(e?.message ? `这一页没能画出来：${e.message}` : '这一页没能画出来')
      }
    }
    void run()
  }, [doc, page, box.w, box.h, kind, retryTick])

  // ---- 页码越界保护 ----
  useEffect(() => {
    if (page >= pageCount && pageCount > 0) setPage(pageCount - 1)
  }, [page, pageCount])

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
    <div className={`paged-reader paged-${kind}`} data-kind={kind}>
      <div className="paged-box" ref={boxRef}>
        {kind === 'pdf' ? (
          <canvas
            ref={canvasRef}
            className={`page-canvas${loading ? ' is-loading' : ''}`}
            data-testid="pdf-canvas"
            aria-label={`第 ${page + 1} 页`}
          />
        ) : null}
        {kind === 'cbz' && currentUrl ? (
          <img
            key={`${page}-${retryTick}`}
            className="page-img"
            src={currentUrl}
            alt={`第 ${page + 1} 页`}
            draggable={false}
            onLoad={() => setErr(null)}
            onError={() => setErr('这一页图片没能显示出来')}
          />
        ) : null}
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
