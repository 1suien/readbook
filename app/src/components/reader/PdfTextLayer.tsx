// PDF 可选中文字层：把 PDF 的文字条目渲染成透明文本，叠在画布上；支持原生划选、划线/写笔记、点按高亮
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Annotation, HlColor } from '../../types'
import { HL_OPTIONS } from '../../lib/labels'
import { clamp } from '../../lib/util'
import { getPdfPageText, type PdfPageText } from '../../lib/pdf'

export interface PdfTextLayerProps {
  doc: PDFDocumentProxy
  /** 1 开始的页码 */
  page: number
  cssW: number
  cssH: number
  annotations: Annotation[]
  enabled?: boolean
  onCreateAnnotation: (input: { chapterId: string; start: number; end: number; text: string; color: HlColor }) => void
  onOpenAnnotation: (a: Annotation) => void
  onWriteNote: (draft: { start: number; end: number; text: string; color: HlColor; note: string }, chapterId: string) => void
}

interface SpanLayout {
  str: string
  left: number
  top: number
  fontSize: number
  fontFamily: string
  targetW: number
  angle: number
}

interface ToolbarSel {
  start: number
  end: number
  text: string
  top: number
  left: number
}

interface HlBox {
  left: number
  top: number
  width: number
  height: number
  color: HlColor
}

function mul(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ]
}

const ASCENT_RATIO = 0.86

export function PdfTextLayer({
  doc,
  page,
  cssW,
  cssH,
  annotations,
  enabled = true,
  onCreateAnnotation,
  onOpenAnnotation,
  onWriteNote,
}: PdfTextLayerProps) {
  const layerRef = useRef<HTMLDivElement | null>(null)
  const [layout, setLayout] = useState<{ spans: SpanLayout[]; text: string } | null>(null)
  const [boxes, setBoxes] = useState<HlBox[]>([])
  const [sel, setSel] = useState<ToolbarSel | null>(null)
  const [loadErr, setLoadErr] = useState(false)

  const textRef = useRef('')
  const selRef = useRef<ToolbarSel | null>(null)
  selRef.current = sel
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const pageRef = useRef(page)
  pageRef.current = page
  const timerRef = useRef<number | null>(null)

  const chapterId = `p${page}`
  const mine = useMemo(() => annotations.filter((a) => a.chapterId === chapterId), [annotations, chapterId])

  // ---- 页面文字 → 透明的绝对定位 span ----
  useEffect(() => {
    let alive = true
    setLayout(null)
    setBoxes([])
    setSel(null)
    setLoadErr(false)
    if (!doc || cssW < 20 || cssH < 20 || page < 1) return
    getPdfPageText(doc, page)
      .then((pt: PdfPageText) => {
        if (!alive) return
        const s = cssW / (pt.width || 1)
        const scaleMatrix = [s, 0, 0, s, 0, 0]
        const base = pt.transform
        const spans: SpanLayout[] = []
        let text = ''
        for (const it of pt.items) {
          const tx = mul(scaleMatrix, mul(base, it.transform))
          if (tx.length < 6) continue
          const style = pt.styles[it.fontName] || {}
          let angle = Math.atan2(tx[1], tx[0])
          if (style.vertical) angle += Math.PI / 2
          const fontSize = Math.hypot(tx[2], tx[3]) || 10
          const ascent = fontSize * ASCENT_RATIO
          let left: number
          let top: number
          if (Math.abs(angle) < 1e-4) {
            left = tx[4]
            top = tx[5] - ascent
          } else {
            left = tx[4] + ascent * Math.sin(angle)
            top = tx[5] - ascent * Math.cos(angle)
          }
          spans.push({
            str: it.str,
            left,
            top,
            fontSize,
            fontFamily: style.fontFamily || 'serif',
            targetW: Math.max(1, it.width * s),
            angle,
          })
          text += it.str
        }
        textRef.current = text
        setLayout({ spans, text })
      })
      .catch(() => {
        if (alive) setLoadErr(true)
      })
    return () => {
      alive = false
    }
  }, [doc, page, cssW, cssH])

  // ---- 量出每段实际宽度 → scaleX 拉伸到 PDF 原始宽度 ----
  useLayoutEffect(() => {
    const layer = layerRef.current
    if (!layer || !layout) return
    const els = Array.from(layer.querySelectorAll<HTMLElement>('.pdf-span'))
    els.forEach((el, i) => {
      const sp = layout.spans[i]
      if (!sp) return
      const w = el.offsetWidth || 1
      const sx = clamp(sp.targetW / w, 0.25, 5)
      const scalePart = `scaleX(${sx.toFixed(4)})`
      el.style.transform = Math.abs(sp.angle) < 1e-4 ? scalePart : `rotate(${sp.angle}rad) ${scalePart}`
    })
  }, [layout])

  // ---- 高亮底色块（按当前注释的字符区间取 DOM 矩形） ----
  useEffect(() => {
    const layer = layerRef.current
    if (!layer || !layout || !enabled || mine.length === 0) {
      setBoxes((prev) => (prev.length ? [] : prev))
      return
    }
    let raf = 0
    raf = window.requestAnimationFrame(() => {
      const lr = layer.getBoundingClientRect()
      const spans = Array.from(layer.querySelectorAll<HTMLElement>('.pdf-span'))
      const nodes: { node: Text; start: number; end: number }[] = []
      let acc = 0
      for (const el of spans) {
        const t = el.firstChild
        if (t && t.nodeType === 3) {
          const data = (t as Text).data
          nodes.push({ node: t as Text, start: acc, end: acc + data.length })
          acc += data.length
        }
      }
      const total = acc
      const locate = (off: number): { node: Text; off: number } | null => {
        if (!nodes.length) return null
        const o = clamp(Math.round(off), 0, total)
        if (o >= total) {
          const last = nodes[nodes.length - 1]
          return { node: last.node, off: last.end - last.start }
        }
        for (const n of nodes) {
          if (o < n.end) return { node: n.node, off: o - n.start }
        }
        return null
      }
      const list: HlBox[] = []
      for (const a of mine) {
        const st = locate(a.start)
        const en = locate(Math.max(a.start + 1, a.end))
        if (!st || !en) continue
        const range = document.createRange()
        try {
          range.setStart(st.node, st.off)
          range.setEnd(en.node, en.off)
        } catch {
          continue
        }
        for (const r of Array.from(range.getClientRects())) {
          if (r.width < 1 || r.height < 1) continue
          list.push({ left: r.left - lr.left, top: r.top - lr.top, width: r.width, height: r.height, color: a.color })
        }
      }
      setBoxes(list)
    })
    return () => window.cancelAnimationFrame(raf)
  }, [layout, mine, enabled, cssW])

  // ---- 选区 → 字符区间 + 悬浮工具条 ----
  const hideSel = useCallback(() => {
    setSel(null)
    const layer = layerRef.current
    const s = window.getSelection()
    if (layer && s && s.rangeCount > 0 && layer.contains(s.anchorNode)) {
      try {
        s.removeAllRanges()
      } catch {
        /* ignore */
      }
    }
  }, [])

  const preOffset = (node: Node, off: number, layer: HTMLElement): number | null => {
    try {
      const r = document.createRange()
      r.selectNodeContents(layer)
      r.setEnd(node, off)
      return r.toString().length
    } catch {
      return null
    }
  }

  const onNativeSelection = useCallback(() => {
    if (!enabledRef.current) return
    const s = window.getSelection()
    if (!s || s.isCollapsed || s.rangeCount === 0) {
      if (selRef.current) setSel(null)
      return
    }
    const layer = layerRef.current
    if (!layer || !layer.contains(s.anchorNode) || !layer.contains(s.focusNode)) {
      if (selRef.current) setSel(null)
      return
    }
    const range = s.getRangeAt(0)
    if (!layer.contains(range.commonAncestorContainer)) {
      if (selRef.current) setSel(null)
      return
    }
    let start = preOffset(range.startContainer, range.startOffset, layer)
    let end = preOffset(range.endContainer, range.endOffset, layer)
    if (start == null || end == null) {
      setSel(null)
      return
    }
    if (end < start) [start, end] = [end, start]
    const full = textRef.current
    let text = full.slice(start, end)
    const lead = text.length - text.trimStart().length
    const trail = text.length - text.trimEnd().length
    start += lead
    end -= trail
    text = full.slice(start, end)
    if (!text) {
      setSel(null)
      return
    }
    const rect = range.getBoundingClientRect()
    if (rect.width < 2 && rect.height < 2) return
    const toolbarH = 46
    let top = rect.bottom + 10
    if (top + toolbarH > window.innerHeight - 8) top = Math.max(8, rect.top - toolbarH - 10)
    const left = clamp(rect.left + rect.width / 2, 132, window.innerWidth - 132)
    setSel({ start, end, text, top, left })
  }, [])

  useEffect(() => {
    const schedule = () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        onNativeSelection()
      }, 60)
    }
    const onSelChange = () => {
      const s = window.getSelection()
      if (!s || s.isCollapsed) {
        if (selRef.current) setSel(null)
      }
    }
    const onScroll = () => {
      if (selRef.current) setSel(null)
    }
    document.addEventListener('mouseup', schedule)
    document.addEventListener('touchend', schedule)
    document.addEventListener('selectionchange', onSelChange)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mouseup', schedule)
      document.removeEventListener('touchend', schedule)
      document.removeEventListener('selectionchange', onSelChange)
      window.removeEventListener('scroll', onScroll, true)
      if (timerRef.current != null) window.clearTimeout(timerRef.current)
    }
  }, [onNativeSelection])

  // 关闭（打开弹层/切格式）时收起选区与工具条
  useEffect(() => {
    if (enabled) return
    const s = window.getSelection()
    const layer = layerRef.current
    if (layer && s && s.rangeCount > 0 && layer.contains(s.anchorNode)) {
      try {
        s.removeAllRanges()
      } catch {
        /* ignore */
      }
    }
    setSel(null)
  }, [enabled])

  const applyHighlight = (color: HlColor) => {
    const s = selRef.current
    if (!s) return
    onCreateAnnotation({ chapterId: pageRef.current ? `p${pageRef.current}` : chapterId, start: s.start, end: s.end, text: s.text, color })
    hideSel()
  }

  const applyNote = () => {
    const s = selRef.current
    if (!s) return
    onWriteNote({ start: s.start, end: s.end, text: s.text, color: 'amber', note: '' }, `p${pageRef.current}`)
    hideSel()
  }

  // ---- 点按已有高亮 → 打开批注 ----
  const onLayerClick = (e: React.MouseEvent) => {
    if (!enabledRef.current || mine.length === 0) return
    const s = window.getSelection()
    if (s && !s.isCollapsed) return
    const layer = layerRef.current
    if (!layer) return
    const anyDoc = document as unknown as {
      caretRangeFromPoint?: (x: number, y: number) => Range | null
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    }
    let node: Node | null = null
    let off = 0
    try {
      if (anyDoc.caretRangeFromPoint) {
        const r = anyDoc.caretRangeFromPoint(e.clientX, e.clientY)
        if (r) {
          node = r.startContainer
          off = r.startOffset
        }
      } else if (anyDoc.caretPositionFromPoint) {
        const p = anyDoc.caretPositionFromPoint(e.clientX, e.clientY)
        if (p) {
          node = p.offsetNode
          off = p.offset
        }
      }
    } catch {
      /* ignore */
    }
    if (!node || !layer.contains(node)) return
    const at = preOffset(node, off, layer)
    if (at == null) return
    const ann = mine.find((a) => at >= a.start && at < a.end)
    if (!ann) return
    e.stopPropagation()
    e.preventDefault()
    hideSel()
    onOpenAnnotation(ann)
  }

  return (
    <div
      className="pdf-layer"
      ref={layerRef}
      style={{ width: `${cssW}px`, height: `${cssH}px` }}
      data-testid="pdf-text-layer"
      data-page={page}
      onClick={onLayerClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      {boxes.map((b, i) => (
        <div
          key={i}
          className={`pdf-hl hl-${b.color}`}
          style={{ left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` }}
        />
      ))}
      {layout
        ? layout.spans.map((sp, i) => (
            <span
              key={i}
              className="pdf-span"
              style={{
                left: `${sp.left.toFixed(2)}px`,
                top: `${sp.top.toFixed(2)}px`,
                fontSize: `${sp.fontSize.toFixed(2)}px`,
                fontFamily: sp.fontFamily,
              }}
            >
              {sp.str}
            </span>
          ))
        : null}
      {loadErr ? <span className="pdf-layer-err">这一页的文字层没能取到，暂时无法选中；仍可缩放阅读。</span> : null}
      {sel && enabled
        ? createPortal(
            <div
              className={`sel-toolbar${sel.top < 80 ? ' is-below' : ''}`}
              style={{ top: sel.top, left: sel.left, transform: 'translateX(-50%)' }}
              role="toolbar"
              aria-label="划线工具"
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              {HL_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={`hl-dot hl-${o.value}`}
                  aria-label={`划线：${o.label}`}
                  title={o.label}
                  onClick={() => applyHighlight(o.value)}
                />
              ))}
              <span className="sel-divider" aria-hidden="true" />
              <button type="button" className="sel-note-btn" onClick={applyNote}>
                写笔记
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
