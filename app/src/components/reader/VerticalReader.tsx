// 上下滑动阅读：连续滚动全文；支持划线（选词工具条）、高亮点击编辑、目录/出处跳转、进度与书签
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import type { Annotation, Block, Chapter, HlColor, ReaderPrefs } from '../../types'
import type { NoteDraft } from './NoteEditor'
import type { ReaderJump, ReaderState } from './types'
import { HL_OPTIONS } from '../../lib/labels'
import { clamp } from '../../lib/util'

export interface VerticalReaderHandle {
  scrollPage(dir: 'next' | 'prev'): void
}

interface VerticalReaderProps {
  chapters: Chapter[]
  annotations: Annotation[]
  prefs: ReaderPrefs
  initial: { chapterId?: string; offset?: number } | null
  jump: ReaderJump | null
  enabled: boolean
  onState: (s: ReaderState) => void
  onCreateAnnotation: (input: { chapterId: string; start: number; end: number; text: string; color: HlColor }) => void
  onOpenAnnotation: (a: Annotation) => void
  onWriteNote: (draft: NoteDraft) => void
}

const TOP_PAD = 74
const BOTTOM_PAD = 96

interface BlockInfo {
  block: Block
  start: number
  end: number
}

function chapterLayout(chapter: Chapter): { blocks: BlockInfo[]; text: string; length: number } {
  const blocks: BlockInfo[] = []
  let pos = 0
  for (const b of chapter.blocks) {
    blocks.push({ block: b, start: pos, end: pos + b.text.length })
    pos += b.text.length + 1
  }
  const text = chapter.blocks.map((b) => b.text).join('\n')
  return { blocks, text, length: text.length }
}

function blockTag(type: Block['type']): string {
  switch (type) {
    case 'h1':
      return 'h2'
    case 'h2':
      return 'h3'
    case 'h3':
      return 'h4'
    case 'quote':
      return 'blockquote'
    case 'li':
      return 'div'
    case 'pre':
      return 'pre'
    default:
      return 'p'
  }
}

function blockClass(type: Block['type']): string {
  switch (type) {
    case 'h1':
      return 'r-h1'
    case 'h2':
      return 'r-h2'
    case 'h3':
      return 'r-h3'
    case 'quote':
      return 'r-quote'
    case 'li':
      return 'r-li'
    case 'pre':
      return 'r-pre'
    default:
      return 'r-p'
  }
}

const MARGINS: Record<ReaderPrefs['margin'], number> = { narrow: 14, normal: 22, wide: 34 }

function titleVisible(title: string): boolean {
  return Boolean(title && !/^(正文|前言|无题|untitled)$/i.test(title))
}

interface Seg {
  text: string
  annId?: string
  color?: HlColor
}

function buildBlockSegments(
  block: Block,
  bStart: number,
  bEnd: number,
  anns: Annotation[],
): Seg[] {
  const hits = anns
    .filter((a) => a.start < bEnd && a.end > bStart)
    .map((a) => ({ a, s: Math.max(a.start, bStart), e: Math.min(a.end, bEnd) }))
  if (hits.length === 0) return [{ text: block.text }]
  const cuts = new Set<number>([bStart, bEnd])
  for (const h of hits) {
    cuts.add(h.s)
    cuts.add(h.e)
  }
  const pts = [...cuts].sort((x, y) => x - y)
  const segs: Seg[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const from = pts[i]
    const to = pts[i + 1]
    if (to <= from) continue
    // 后创建的划线覆盖先创建的
    let best: { a: Annotation; s: number; e: number } | null = null
    for (const h of hits) {
      if (h.s <= from && h.e >= to) {
        if (!best || h.a.createdAt >= best.a.createdAt) best = h
      }
    }
    const text = block.text.slice(from - bStart, to - bStart)
    if (best) segs.push({ text, annId: best.a.id, color: best.a.color })
    else segs.push({ text })
  }
  return segs
}

export const VerticalReader = forwardRef<VerticalReaderHandle, VerticalReaderProps>(function VerticalReader(
  { chapters, annotations, prefs, initial, jump, enabled, onState, onCreateAnnotation, onOpenAnnotation, onWriteNote },
  ref,
) {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const sectionRefs = useRef<(HTMLElement | null)[]>([])
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const stateCbRef = useRef(onState)
  stateCbRef.current = onState
  const annsRef = useRef(annotations)
  annsRef.current = annotations
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  const layouts = useMemo(() => chapters.map(chapterLayout), [chapters])
  const prefix = useMemo(() => {
    const arr: number[] = [0]
    for (const l of layouts) arr.push(arr[arr.length - 1] + l.length + 1)
    return arr
  }, [layouts])
  const totalLen = prefix[prefix.length - 1] || 1

  const [sel, setSel] = useState<{
    chapterId: string
    start: number
    end: number
    text: string
    top: number
    left: number
  } | null>(null)
  const selRef = useRef(sel)
  selRef.current = sel
  const selTimerRef = useRef<number | null>(null)

  const lastNonceRef = useRef(0)
  const didInitialRef = useRef(false)
  const rafRef = useRef<number | null>(null)

  // ---- 进度上报 ----
  const emitState = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller || chapters.length === 0) return
    const scrollTop = scroller.scrollTop
    const probe = scrollTop + Math.min(scroller.clientHeight * 0.32, 220)
    let ci = 0
    for (let i = 0; i < chapters.length; i++) {
      const el = sectionRefs.current[i]
      if (!el) continue
      if (el.offsetTop <= probe) ci = i
      else break
    }
    const el = sectionRefs.current[ci]
    const layout = layouts[ci]
    if (!el || !layout) return
    const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight)
    // 用“该章在整篇中的滚动区间”换算章内比例，更接近真实位置
    const nextEl = sectionRefs.current[ci + 1]
    const chapterStartScroll = Math.max(0, el.offsetTop - TOP_PAD)
    const chapterEndScroll = nextEl ? Math.max(chapterStartScroll + 1, nextEl.offsetTop - TOP_PAD) : maxScroll
    // 按“该章在整篇中的滚动区间”折算阅读位置：顶部 0%，滚到章末 100%
    const frac = clamp((scrollTop - chapterStartScroll) / Math.max(1, chapterEndScroll - chapterStartScroll), 0, 1)
    const offset = Math.round(frac * layout.length)
    const percent = clamp((prefix[ci] + frac * (layout.length + 1)) / totalLen, 0, 1)
    // 最后一条：滚到底即 100%
    const finalPercent = scrollTop >= maxScroll - 2 ? 1 : percent
    const text = layout.text.slice(offset, offset + 48).replace(/\s+/g, ' ').trim()
    stateCbRef.current({
      kind: 'flow',
      chapterIndex: ci,
      chapterId: chapters[ci].id,
      chapterTitle: chapters[ci].title,
      page: 0,
      pageCount: 1,
      offset,
      percent: finalPercent,
      excerpt: text,
    })
  }, [chapters, layouts, prefix, totalLen])

  const scheduleEmit = useCallback(() => {
    if (rafRef.current != null) return
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null
      emitState()
    })
  }, [emitState])

  const scrollToOffset = useCallback(
    (chapterId: string | undefined, offset: number, smooth = false) => {
      const scroller = scrollerRef.current
      if (!scroller) return
      let ci = chapters.findIndex((c) => c.id === chapterId)
      if (ci < 0) ci = 0
      const el = sectionRefs.current[ci]
      const layout = layouts[ci]
      if (!el || !layout) return
      const nextEl = sectionRefs.current[ci + 1]
      const chapterStartScroll = Math.max(0, el.offsetTop - TOP_PAD)
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      const chapterEndScroll = nextEl ? Math.max(chapterStartScroll + 1, nextEl.offsetTop - TOP_PAD) : maxScroll
      const frac = layout.length > 0 ? clamp(offset / layout.length, 0, 1) : 0
      const top = clamp(chapterStartScroll + frac * (chapterEndScroll - chapterStartScroll), 0, maxScroll)
      scroller.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' })
      // 布局刚变化时再校一次
      window.setTimeout(() => {
        const s = scrollerRef.current
        if (!s) return
        const max = Math.max(0, s.scrollHeight - s.clientHeight)
        s.scrollTo({ top: clamp(top, 0, max), behavior: 'auto' })
        scheduleEmit()
      }, 80)
    },
    [chapters, layouts, scheduleEmit],
  )

  useImperativeHandle(
    ref,
    () => ({
      scrollPage(dir) {
        const scroller = scrollerRef.current
        if (!scroller) return
        const step = Math.max(240, scroller.clientHeight * 0.84)
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
        const target = clamp(scroller.scrollTop + (dir === 'next' ? step : -step), 0, max)
        scroller.scrollTo({ top: target, behavior: 'smooth' })
      },
    }),
    [],
  )

  // ---- 初始定位 ----
  useEffect(() => {
    if (didInitialRef.current) return
    if (!initial) return
    didInitialRef.current = true
    const t1 = window.setTimeout(() => scrollToOffset(initial.chapterId, initial.offset || 0), 60)
    const t2 = window.setTimeout(() => scrollToOffset(initial.chapterId, initial.offset || 0), 300)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [initial, scrollToOffset])

  // ---- 跳转（目录 / 出处 / 搜索） ----
  useEffect(() => {
    if (!jump || jump.nonce === lastNonceRef.current) return
    lastNonceRef.current = jump.nonce
    if (jump.page != null) return
    scrollToOffset(jump.chapterId, jump.offset || 0)
    setSel(null)
  }, [jump, scrollToOffset])

  // 主题 / 字体变化后，尽量保持当前章位置
  useEffect(() => {
    scheduleEmit()
  }, [prefs.font, prefs.fontSize, prefs.lineHeight, prefs.margin, scheduleEmit])

  // ---- 选择文字 → 工具条 ----
  const hideSel = useCallback(() => {
    setSel(null)
    window.getSelection()?.removeAllRanges()
  }, [])

  const rangeToOffsets = useCallback(
    (range: Range): { chapterId: string; start: number; end: number; text: string } | null => {
      const startNode = range.startContainer
      const startEl = (startNode.nodeType === 1 ? (startNode as Element) : startNode.parentElement) || null
      const endEl = (range.endContainer.nodeType === 1 ? (range.endContainer as Element) : range.endContainer.parentElement) || null
      const section = startEl?.closest('.v-chapter') as HTMLElement | null
      if (!section) return null
      const chapterId = section.dataset.chapterId || ''
      const ci = chapters.findIndex((c) => c.id === chapterId)
      if (ci < 0) return null
      const layout = layouts[ci]
      const startBlock = startEl?.closest('[data-b]') as HTMLElement | null
      const endBlock = endEl?.closest('[data-b]') as HTMLElement | null
      if (!startBlock || !endBlock || !section.contains(startBlock) || !section.contains(endBlock)) return null
      // 选区跨章时只保留起点章内的部分
      const startB = Number(startBlock.dataset.b)
      let endB = Number(endBlock.dataset.b)
      let endNode = range.endContainer
      let endOff = range.endOffset
      if (!section.contains(endBlock)) {
        const lastBlock = section.querySelector('[data-b]:last-of-type') as HTMLElement | null
        if (!lastBlock) return null
        endB = Number(lastBlock.dataset.b)
        endNode = lastBlock
        endOff = lastBlock.childNodes.length
      }
      const startInBlock = (() => {
        try {
          const r = document.createRange()
          r.setStart(startBlock, 0)
          r.setEnd(range.startContainer, range.startOffset)
          return r.toString().length
        } catch {
          return 0
        }
      })()
      const endInBlock = (() => {
        try {
          const r = document.createRange()
          r.setStart(endBlock, 0)
          r.setEnd(endNode, endOff)
          return r.toString().length
        } catch {
          return 0
        }
      })()
      let start = startB + startInBlock
      let end = endB + endInBlock
      if (end <= start) return null
      const full = layout.text.slice(start, end)
      const lead = full.length - full.trimStart().length
      const trail = full.length - full.trimEnd().length
      start += lead
      end -= trail
      if (end <= start) return null
      return { chapterId, start, end, text: layout.text.slice(start, end) }
    },
    [chapters, layouts],
  )

  const onNativeSelection = useCallback(() => {
    if (!enabledRef.current) return
    const selObj = window.getSelection()
    if (!selObj || selObj.isCollapsed || selObj.rangeCount === 0) {
      setSel(null)
      return
    }
    const range = selObj.getRangeAt(0)
    const content = contentRef.current
    if (!content || !content.contains(range.commonAncestorContainer)) {
      setSel(null)
      return
    }
    const info = rangeToOffsets(range)
    if (!info) {
      setSel(null)
      return
    }
    const rect = range.getBoundingClientRect()
    if (rect.width < 2 && rect.height < 2) return
    const toolbarH = 46
    let top = rect.bottom + 10
    if (top + toolbarH > window.innerHeight - 8) top = Math.max(8, rect.top - toolbarH - 10)
    const left = clamp(rect.left + rect.width / 2, 132, window.innerWidth - 132)
    setSel({ ...info, top, left })
  }, [rangeToOffsets])

  useEffect(() => {
    const onUp = () => {
      if (selTimerRef.current != null) window.clearTimeout(selTimerRef.current)
      selTimerRef.current = window.setTimeout(() => {
        selTimerRef.current = null
        onNativeSelection()
      }, 60)
    }
    document.addEventListener('mouseup', onUp)
    document.addEventListener('touchend', onUp)
    const onSelChange = () => {
      if (selTimerRef.current != null) {
        window.clearTimeout(selTimerRef.current)
        selTimerRef.current = null
      }
      const s = window.getSelection()
      if (!s || s.isCollapsed) setSel(null)
    }
    document.addEventListener('selectionchange', onSelChange)
    return () => {
      document.removeEventListener('mouseup', onUp)
      document.removeEventListener('touchend', onUp)
      document.removeEventListener('selectionchange', onSelChange)
      if (selTimerRef.current != null) window.clearTimeout(selTimerRef.current)
    }
  }, [onNativeSelection])

  const applyHighlight = (color: HlColor) => {
    const s = selRef.current
    if (!s) return
    onCreateAnnotation({ chapterId: s.chapterId, start: s.start, end: s.end, text: s.text, color })
    hideSel()
  }

  const applyNote = () => {
    const s = selRef.current
    if (!s) return
    onWriteNote({ start: s.start, end: s.end, text: s.text, color: 'amber', note: '' })
    hideSel()
  }

  const padX = MARGINS[prefs.margin] ?? 22

  const contentStyle: CSSProperties = {
    fontSize: `${prefs.fontSize}px`,
    lineHeight: prefs.lineHeight,
    paddingLeft: padX,
    paddingRight: padX,
  }

  const onScroll = () => {
    scheduleEmit()
    if (selRef.current) setSel(null)
  }

  return (
    <>
      <div
        className="v-reader"
        ref={scrollerRef}
        data-testid="vertical-reader"
        onScroll={onScroll}
        style={{ paddingTop: TOP_PAD, paddingBottom: BOTTOM_PAD }}
      >
        <div className="v-content" ref={contentRef} style={contentStyle}>
          {chapters.map((ch, ci) => (
            <section
              key={ch.id}
              className="v-chapter"
              data-chapter-id={ch.id}
              data-testid="vertical-chapter"
              ref={(el) => {
                sectionRefs.current[ci] = el
              }}
            >
              {titleVisible(ch.title) ? <h2 className="r-ch-title">{ch.title}</h2> : null}
              {layouts[ci].blocks.map((bi, idx) => {
                const segs = buildBlockSegments(bi.block, bi.start, bi.end, annotations)
                const Tag = blockTag(bi.block.type) as 'p'
                return (
                  <Tag key={idx} className={blockClass(bi.block.type)} data-b={bi.start}>
                    {segs.map((sg, i) =>
                      sg.annId ? (
                        <span
                          key={i}
                          className={`hl-${sg.color || 'amber'} v-hl`}
                          data-ann={sg.annId}
                          role="button"
                          tabIndex={0}
                        >
                          {sg.text}
                        </span>
                      ) : (
                        <span key={i}>{sg.text}</span>
                      ),
                    )}
                  </Tag>
                )
              })}
            </section>
          ))}
          <p className="v-end" aria-hidden="true">
            · 本章完 ·
          </p>
        </div>
      </div>

      {sel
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
    </>
  )
})
