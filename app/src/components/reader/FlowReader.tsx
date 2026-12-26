// 可重排文字阅读器：CSS 多栏分页、拖选划线、点击高亮编辑、逐句聚焦、跳转定位
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import type { Annotation, Block, Chapter, HlColor, ReaderPrefs } from '../../types'
import { chapterSentences, chapterToText } from '../../lib/memory'
import { HL_OPTIONS } from '../../lib/labels'
import { clamp } from '../../lib/util'
import { Icon } from '../Icons'
import type { NoteDraft } from './NoteEditor'
import type { ReaderJump, ReaderState } from './types'

export interface FlowReaderHandle {
  next(): void
  prev(): void
  nextSentence(): void
  prevSentence(): void
  isSelecting(): boolean
  clearSelection(): void
  /** 布局即将变化（例如开关侧栏）时，记住当前页开头，变化后停回原处 */
  reanchor(): void
}

export interface FlowReaderProps {
  chapters: Chapter[]
  annotations: Annotation[]
  prefs: ReaderPrefs
  initial: { chapterId?: string; offset?: number; page?: number } | null
  jump: ReaderJump | null
  enabled: boolean
  onState: (s: ReaderState) => void
  onCreateAnnotation: (input: { chapterId: string; start: number; end: number; text: string; color: HlColor }) => void | Promise<void>
  onOpenAnnotation: (a: Annotation) => void
  onWriteNote: (draft: NoteDraft) => void
}

const GAP = 40
const MARGINS: Record<ReaderPrefs['margin'], number> = { narrow: 14, normal: 22, wide: 34 }
const MAX_W = 720

interface Pending {
  offset?: number
  page?: number | 'first' | 'last'
  focusAt?: number
}

interface SelState {
  start: number
  end: number
  text: string
  left: number
  top: number
  placement: 'above' | 'below'
}

interface Seg {
  key: number
  text: string
  sent: number
  annId: string | null
  color: HlColor | null
}

interface RenderedBlock {
  block: Block
  start: number
  segs: Seg[]
}

function initialIndex(chapters: Chapter[], initial: FlowReaderProps['initial']): number {
  if (!initial?.chapterId) return 0
  const i = chapters.findIndex((c) => c.id === initial.chapterId)
  return i >= 0 ? i : 0
}

/** 把 DOM 里的 (node, offset) 位置换算成章内字符偏移（与 chapterToText 对齐） */
function pointToOffset(container: Node, offset: number, contentEl: HTMLElement): number | null {
  const el = container.nodeType === Node.TEXT_NODE ? (container.parentElement as HTMLElement | null) : (container as HTMLElement)
  const blockEl = el?.closest('[data-b]') as HTMLElement | null
  if (!blockEl || !contentEl.contains(blockEl)) return null
  const blockStart = Number(blockEl.dataset.b || '0')
  const blockLen = (blockEl.textContent || '').length

  if (container.nodeType !== Node.TEXT_NODE) {
    try {
      const r = document.createRange()
      r.selectNodeContents(blockEl)
      r.setEnd(container, offset)
      return blockStart + clamp(r.toString().length, 0, blockLen)
    } catch {
      return null
    }
  }

  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT)
  let acc = 0
  let node = walker.nextNode() as Text | null
  while (node) {
    if (node === container) return blockStart + clamp(acc + offset, 0, blockLen)
    acc += node.data.length
    node = walker.nextNode() as Text | null
  }
  return null
}

/** 在块内找到字符偏移对应的文本节点与局部位置 */
function findTextPoint(blockEl: HTMLElement, within: number): { node: Text; local: number } | null {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT)
  let remain = Math.max(0, within)
  let last: Text | null = null
  let node = walker.nextNode() as Text | null
  while (node) {
    last = node
    const len = node.data.length
    if (remain <= len) return { node, local: remain }
    remain -= len
    node = walker.nextNode() as Text | null
  }
  return last ? { node: last, local: last.data.length } : null
}

function buildSegments(
  chapter: Chapter,
  annotations: Annotation[],
  sentences: { bi: number; chapterStart: number; chapterEnd: number }[],
  focusOn: boolean,
  focusIdx: number,
): RenderedBlock[] {
  const out: RenderedBlock[] = []
  let base = 0
  chapter.blocks.forEach((block, bi) => {
    const start = base
    const len = block.text.length
    const end = start + len
    base += len + 1

    const sents = sentences.filter((s) => s.bi === bi)
    const anns = annotations
      .filter((a) => a.chapterId === chapter.id && a.start < end && a.end > start)
      .map((a) => ({ ...a, ls: clamp(a.start - start, 0, len), le: clamp(a.end - start, 0, len) }))
      .filter((a) => a.le > a.ls)

    const cuts = new Set<number>([0, len])
    for (const s of sents) {
      cuts.add(clamp(s.chapterStart - start, 0, len))
      cuts.add(clamp(s.chapterEnd - start, 0, len))
    }
    for (const a of anns) {
      cuts.add(a.ls)
      cuts.add(a.le)
    }
    const points = Array.from(cuts).sort((a, b) => a - b)
    const segs: Seg[] = []
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      if (b <= a) continue
      const sent = sents.find((s) => s.chapterStart - start <= a && b <= s.chapterEnd - start)
      const active = anns.filter((x) => x.ls <= a && x.le >= b)
      let top: (typeof anns)[number] | null = null
      for (const ac of active) {
        if (!top || ac.createdAt >= top.createdAt) top = ac
      }
      segs.push({
        key: a,
        text: block.text.slice(a, b),
        sent: sent ? sentences.indexOf(sent) : -1,
        annId: top ? top.id : null,
        color: top ? top.color : null,
      })
    }
    out.push({ block, start, segs })
  })
  return out
}

function blockTag(block: Block): string {
  switch (block.type) {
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

export const FlowReader = forwardRef<FlowReaderHandle, FlowReaderProps>(function FlowReader(props, ref) {
  const { chapters, annotations, prefs, jump, enabled, onState, onCreateAnnotation, onOpenAnnotation, onWriteNote } = props
  const initialRef = useRef(props.initial)
  const focusOn = prefs.sentenceFocus

  const [chapterIndex, setChapterIndex] = useState(() => initialIndex(chapters, initialRef.current))
  const chapter = chapters[Math.min(chapterIndex, chapters.length - 1)] || chapters[0]
  const [page, setPage] = useState(0)
  const [pageCount, setPageCount] = useState(1)
  const [focusIdx, setFocusIdx] = useState(0)
  const [metrics, setMetrics] = useState({ w: 0, h: 0 })
  const [sel, setSel] = useState<SelState | null>(null)

  const pagerRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const selActiveRef = useRef(false)
  const selTimerRef = useRef<number | null>(null)
  const pendingRef = useRef<Pending | null>(
    (() => {
      const init = initialRef.current
      if (init?.offset != null) return { offset: Math.max(0, init.offset), focusAt: Math.max(0, init.offset) }
      if (init?.page != null) return { page: Math.max(0, init.page) }
      return null
    })(),
  )
  const focusPendingRef = useRef<'first' | 'last' | null>(null)
  const processedJumpRef = useRef(0)
  const prevFocusModeRef = useRef(focusOn)
  const pageRef = useRef(page)
  const pageCountRef = useRef(pageCount)
  const metricsRef = useRef(metrics)
  const chapterIndexRef = useRef(chapterIndex)
  const focusIdxRef = useRef(focusIdx)
  const textRef = useRef('')
  const [resizeTick, setResizeTick] = useState(0)
  pageRef.current = page
  pageCountRef.current = pageCount
  metricsRef.current = metrics
  chapterIndexRef.current = chapterIndex
  focusIdxRef.current = focusIdx

  const text = useMemo(() => chapterToText(chapter), [chapter])
  textRef.current = text
  const sentences = useMemo(() => chapterSentences(chapter), [chapter])
  const sentencesRef = useRef(sentences)
  sentencesRef.current = sentences
  const chapterLens = useMemo(() => chapters.map((c) => chapterToText(c).length + 1), [chapters])
  const prefix = useMemo(() => {
    const arr: number[] = []
    let acc = 0
    for (const l of chapterLens) {
      arr.push(acc)
      acc += l
    }
    arr.push(acc)
    return arr
  }, [chapterLens])

  const blocks = useMemo(
    () => buildSegments(chapter, annotations, sentences, focusOn, focusIdx),
    [chapter, annotations, sentences, focusOn, focusIdx],
  )

  const clearSelDom = useCallback(() => {
    const s = window.getSelection()
    if (s && !s.isCollapsed) {
      try {
        s.removeAllRanges()
      } catch {
        /* ignore */
      }
    }
  }, [])

  const setSelState = useCallback((next: SelState | null) => {
    selActiveRef.current = next !== null
    setSel(next)
  }, [])

  const clearSelection = useCallback(() => {
    if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
    clearSelDom()
    setSelState(null)
  }, [clearSelDom, setSelState])

  const clearSel = useCallback(() => {
    const s = window.getSelection()
    if (s && !s.isCollapsed) {
      try {
        s.removeAllRanges()
      } catch {
        /* ignore */
      }
    }
    if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
    setSelState(null)
  }, [setSelState])

  // ---- 尺寸测量 ----
  useLayoutEffect(() => {
    const pager = pagerRef.current
    if (!pager) return
    const rect = pager.getBoundingClientRect()
    const cs = getComputedStyle(pager)
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
    const m = MARGINS[prefs.margin]
    const w = Math.max(180, Math.min(rect.width - padX - m * 2, MAX_W))
    const h = Math.max(180, rect.height - padY)
    setMetrics((prev) => (Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5 ? prev : { w, h }))
  }, [prefs.margin, resizeTick])

  useEffect(() => {
    const pager = pagerRef.current
    if (!pager) return
    const onResize = () => setResizeTick((t) => t + 1)
    window.addEventListener('resize', onResize)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize)
      ro.observe(pager)
    }
    return () => {
      window.removeEventListener('resize', onResize)
      ro?.disconnect()
    }
  }, [])

  /** 量出某个章内字符偏移所在的页 */
  const charPageAt = useCallback((offset: number, pages: number, w: number): number => {
    const content = contentRef.current
    if (!content || pages < 1 || w < 1) return 0
    const len = textRef.current.length
    if (len === 0) return 0
    const off = clamp(offset, 0, len)
    let blockEls = Array.from(content.querySelectorAll('[data-b]')) as HTMLElement[]
    if (blockEls.length === 0) return 0
    let blockEl: HTMLElement | null = null
    let within = 0
    for (const b of blockEls) {
      const start = Number(b.dataset.b || '0')
      const blen = (b.textContent || '').length
      if (off <= start + blen) {
        blockEl = b
        within = clamp(off - start, 0, blen)
        break
      }
    }
    if (!blockEl) {
      blockEl = blockEls[blockEls.length - 1]
      within = (blockEl.textContent || '').length
    }
    const point = findTextPoint(blockEl, within)
    if (!point) return 0
    const range = document.createRange()
    const nodeLen = point.node.data.length
    const local = Math.min(point.local, nodeLen)
    if (local >= nodeLen) {
      range.setStart(point.node, nodeLen)
      range.collapse(true)
    } else {
      range.setStart(point.node, local)
      range.setEnd(point.node, local + 1)
    }
    const rect = range.getBoundingClientRect()
    const cRect = content.getBoundingClientRect()
    const u = rect.left - cRect.left
    return clamp(Math.floor((u + 4) / (w + GAP)), 0, pages - 1)
  }, [])

  /** 某页开头对应的章内偏移（二分查找） */
  const pageStartOffset = useCallback(
    (targetPage: number): number => {
      const len = textRef.current.length
      if (len === 0 || targetPage <= 0) return 0
      const pages = pageCountRef.current
      const w = metricsRef.current.w
      let lo = 0
      let hi = len
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (charPageAt(mid, pages, w) >= targetPage) hi = mid
        else lo = mid + 1
      }
      return Math.min(lo, len)
    },
    [charPageAt],
  )

  // ---- 章节 / 字号 / 窗口变化后的重新分页 ----
  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content || metrics.w === 0) return
    const sw = content.scrollWidth
    const pages = Math.max(1, Math.round((sw + GAP) / (metrics.w + GAP)))
    const pending = pendingRef.current
    pendingRef.current = null
    let target = clamp(pageRef.current, 0, pages - 1)
    let nextFocus: number | null = null
    if (pending) {
      if (pending.offset != null) target = charPageAt(pending.offset, pages, metrics.w)
      else if (pending.page === 'last') target = pages - 1
      else if (pending.page === 'first') target = 0
      else if (typeof pending.page === 'number') target = clamp(pending.page, 0, pages - 1)
      if (pending.focusAt != null) {
        const sents = sentencesRef.current
        const idx = sents.findIndex((s) => pending.focusAt! >= s.chapterStart && pending.focusAt! < s.chapterEnd)
        nextFocus = idx >= 0 ? idx : 0
      }
    }
    const fPending = focusPendingRef.current
    if (fPending) {
      focusPendingRef.current = null
      nextFocus = fPending === 'last' ? Math.max(0, sentencesRef.current.length - 1) : 0
    }
    if (nextFocus != null) {
      const nf = clamp(nextFocus, 0, Math.max(0, sentencesRef.current.length - 1))
      focusIdxRef.current = nf
      setFocusIdx(nf)
    }
    pageRef.current = target
    pageCountRef.current = pages
    setPageCount(pages)
    setPage(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterIndex, metrics.w, metrics.h, prefs.fontSize, prefs.lineHeight, prefs.font, prefs.margin, sentences])

  // ---- 跳转（目录、搜索、批注、书签） ----
  useEffect(() => {
    if (!jump || processedJumpRef.current === jump.nonce) return
    const idx = jump.chapterId ? chapters.findIndex((c) => c.id === jump.chapterId) : -1
    if (idx < 0) {
      processedJumpRef.current = jump.nonce
      return
    }
    const off = Math.max(0, jump.offset || 0)
    if (idx !== chapterIndexRef.current) {
      processedJumpRef.current = jump.nonce
      clearSel()
      pendingRef.current = { offset: off, focusAt: off }
      setChapterIndex(idx)
      return
    }
    if (metrics.w === 0) return
    // 同一章内：直接定位
    processedJumpRef.current = jump.nonce
    clearSel()
    const p = charPageAt(off, pageCountRef.current, metrics.w)
    pageRef.current = p
    setPage(p)
    const sents = sentencesRef.current
    const fi = sents.findIndex((s) => off >= s.chapterStart && off < s.chapterEnd)
    if (fi >= 0) {
      focusIdxRef.current = fi
      setFocusIdx(fi)
    }
    // 等待下一帧后若布局变化再修一次
    window.requestAnimationFrame(() => {
      const content = contentRef.current
      if (!content) return
      const pages = pageCountRef.current
      const p2 = charPageAt(off, pages, metricsRef.current.w)
      pageRef.current = p2
      setPage(p2)
    })
  }, [jump, chapters, metrics.w, clearSel, charPageAt])

  // ---- 逐句聚焦：开启时把焦点放到当前页的第一句 ----
  useEffect(() => {
    const was = prevFocusModeRef.current
    prevFocusModeRef.current = focusOn
    if (!focusOn || was) return
    if (metrics.w === 0 || pageCountRef.current < 1) return
    const sents = sentencesRef.current
    if (sents.length === 0) return
    const cur = pageRef.current
    let idx = sents.findIndex((s) => charPageAt(s.chapterStart, pageCountRef.current, metrics.w) >= cur)
    if (idx < 0) idx = sents.length - 1
    focusIdxRef.current = idx
    setFocusIdx(idx)
  }, [focusOn, metrics.w, chapterIndex, pageCount, charPageAt])

  // ---- 聚焦句不在当前页时把页面带过去 ----
  useEffect(() => {
    if (!focusOn || metrics.w === 0) return
    const s = sentences[focusIdx]
    if (!s) return
    const p = charPageAt(s.chapterStart, pageCount, metrics.w)
    if (p !== pageRef.current) {
      pageRef.current = p
      setPage(p)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusOn, focusIdx, chapterIndex, pageCount, metrics.w, sentences])

  // ---- 上报阅读状态 ----
  useEffect(() => {
    if (metrics.w === 0 || pageCount < 1) return
    const offset = pageStartOffset(page)
    const excerpt = text.slice(offset, offset + 48).replace(/\s+/g, ' ').trim()
    const cum = prefix[chapterIndex] || 0
    const total = Math.max(1, prefix[chapters.length] || 1)
    const frac = pageCount <= 1 ? 1 : page / (pageCount - 1)
    const percent = clamp((cum + frac * (text.length + 1)) / total, 0, 1)
    onState({
      kind: 'flow',
      chapterIndex,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      page,
      pageCount,
      offset,
      percent,
      excerpt,
    })
  }, [chapterIndex, chapter, chapters.length, page, pageCount, metrics.w, text, prefix, pageStartOffset, onState])

  // ---- 划词选择 ----
  const updateSelection = useCallback(() => {
    if (!enabled) return
    const s = window.getSelection()
    if (!s || s.rangeCount === 0 || s.isCollapsed) {
      if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
      selTimerRef.current = window.setTimeout(() => {
        if (!window.getSelection() || (window.getSelection()?.isCollapsed ?? true)) setSelState(null)
      }, 260)
      return
    }
    const range = s.getRangeAt(0)
    const content = contentRef.current
    if (!content) return
    if (!content.contains(range.startContainer) || !content.contains(range.endContainer)) {
      setSelState(null)
      return
    }
    const a0 = pointToOffset(range.startContainer, range.startOffset, content)
    const b0 = pointToOffset(range.endContainer, range.endOffset, content)
    if (a0 == null || b0 == null) return
    const curText = textRef.current
    let a = Math.min(a0, b0)
    let b = Math.max(a0, b0)
    while (a < b && /\s/.test(curText[a])) a++
    while (b > a && /\s/.test(curText[b - 1])) b--
    if (b <= a) return
    const rect = range.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) return
    const above = rect.top > 86
    const half = 160
    const left = clamp(rect.left + rect.width / 2, half, Math.max(half, window.innerWidth - half))
    const top = above ? rect.top - 10 : rect.bottom + 10
    setSelState({
      start: a,
      end: b,
      text: curText.slice(a, b),
      left,
      top,
      placement: above ? 'above' : 'below',
    })
  }, [enabled, setSelState])

  useEffect(() => {
    if (!enabled) {
      if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
      if (selActiveRef.current) setSelState(null)
      return
    }
    const onChange = () => {
      if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
      selTimerRef.current = window.setTimeout(updateSelection, 40)
    }
    document.addEventListener('selectionchange', onChange)
    return () => {
      document.removeEventListener('selectionchange', onChange)
      if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
    }
  }, [enabled, updateSelection, setSelState])

  // 翻页 / 换章时清掉选择
  useEffect(() => {
    if (selActiveRef.current) {
      clearSelDom()
      setSelState(null)
    }
  }, [page, chapterIndex, clearSelDom, setSelState])

  const keepSelection = (e: React.PointerEvent | React.MouseEvent) => {
    e.preventDefault()
    if (selTimerRef.current) window.clearTimeout(selTimerRef.current)
  }

  const pickColor = (color: HlColor) => {
    const s = sel
    if (!s) return
    clearSelection()
    void onCreateAnnotation({ chapterId: chapter.id, start: s.start, end: s.end, text: s.text, color })
  }

  const openNote = () => {
    const s = sel
    if (!s) return
    clearSelection()
    onWriteNote({ start: s.start, end: s.end, text: s.text, color: 'amber', note: '' })
  }

  const goPage = useCallback((p: number) => {
    pageRef.current = p
    setPage(p)
  }, [])

  // ---- 对外翻页 / 逐句控制 ----
  useImperativeHandle(
    ref,
    () => ({
      next() {
        clearSel()
        if (pageRef.current < pageCountRef.current - 1) {
          goPage(pageRef.current + 1)
        } else if (chapterIndexRef.current < chapters.length - 1) {
          focusPendingRef.current = 'first'
          pendingRef.current = { page: 'first' }
          setChapterIndex(chapterIndexRef.current + 1)
        }
      },
      prev() {
        clearSel()
        if (pageRef.current > 0) {
          goPage(pageRef.current - 1)
        } else if (chapterIndexRef.current > 0) {
          focusPendingRef.current = 'last'
          pendingRef.current = { page: 'last' }
          setChapterIndex(chapterIndexRef.current - 1)
        }
      },
      nextSentence() {
        clearSel()
        const sents = sentencesRef.current
        if (sents.length === 0) return
        if (focusIdxRef.current < sents.length - 1) {
          const nf = focusIdxRef.current + 1
          focusIdxRef.current = nf
          setFocusIdx(nf)
        } else if (chapterIndexRef.current < chapters.length - 1) {
          focusPendingRef.current = 'first'
          pendingRef.current = { page: 'first' }
          setChapterIndex(chapterIndexRef.current + 1)
        }
      },
      prevSentence() {
        clearSel()
        const sents = sentencesRef.current
        if (sents.length === 0) return
        if (focusIdxRef.current > 0) {
          const nf = focusIdxRef.current - 1
          focusIdxRef.current = nf
          setFocusIdx(nf)
        } else if (chapterIndexRef.current > 0) {
          focusPendingRef.current = 'last'
          pendingRef.current = { page: 'last' }
          setChapterIndex(chapterIndexRef.current - 1)
        }
      },
      isSelecting() {
        return selActiveRef.current
      },
      clearSelection() {
        clearSelection()
      },
      reanchor() {
        if (metricsRef.current.w === 0) return
        const off = pageStartOffset(pageRef.current)
        if (focusOn) {
          const s = sentencesRef.current[focusIdxRef.current]
          pendingRef.current = { offset: off, focusAt: s ? s.chapterStart : off }
        } else {
          pendingRef.current = { offset: off }
        }
      },
    }),
    [chapters.length, clearSel, clearSelection, goPage, focusOn, pageStartOffset],
  )

  const showTitle = chapter.title && !/^(正文|前言|无题|untitled)$/i.test(chapter.title.trim())
  const pagerStyle = metrics.w > 0 ? { width: `${metrics.w}px`, height: `${metrics.h}px` } : { width: '100%', height: '100%', visibility: 'hidden' as const }
  const contentStyle: React.CSSProperties = {
    width: metrics.w > 0 ? `${metrics.w}px` : undefined,
    height: metrics.w > 0 ? `${metrics.h}px` : undefined,
    columnWidth: metrics.w > 0 ? `${metrics.w}px` : undefined,
    columnGap: `${GAP}px`,
    fontSize: `${prefs.fontSize}px`,
    lineHeight: prefs.lineHeight,
    transform: `translate3d(-${page * (metrics.w + GAP)}px, 0, 0)`,
    visibility: metrics.w > 0 ? undefined : 'hidden',
  }

  const sentence = sentences[focusIdx]

  return (
    <>
      <div className="flow-pager" ref={pagerRef} data-testid="flow-pager">
        <div className="flow-frame" style={pagerStyle}>
          <div
            className={`flow-content${focusOn ? ' has-focus' : ''}`}
            ref={contentRef}
            style={contentStyle}
            data-chapter-id={chapter.id}
            data-testid="flow-content"
          >
            {showTitle ? <h1 className="r-ch-title">{chapter.title}</h1> : null}
            {blocks.map((rb) => {
              const Tag = blockTag(rb.block) as keyof JSX.IntrinsicElements
              return (
                <Tag key={rb.start} className={`r-${rb.block.type}`} data-b={rb.start}>
                  {rb.segs.map((seg) => {
                    const cls: string[] = []
                    if (seg.sent >= 0 && focusOn) cls.push(seg.sent === focusIdx ? 'is-focus' : 'is-dim')
                    if (seg.color) cls.push(`hl-${seg.color}`)
                    return (
                      <span
                        key={seg.key}
                        className={cls.length ? cls.join(' ') : undefined}
                        data-sent={seg.sent >= 0 ? seg.sent : undefined}
                        data-ann={seg.annId || undefined}
                      >
                        {seg.text}
                      </span>
                    )
                  })}
                </Tag>
              )
            })}
          </div>
        </div>
      </div>

      {focusOn && sentences.length > 0 ? (
        <div className="focus-bar" role="group" aria-label="逐句聚焦">
          <button
            type="button"
            className="focus-btn"
            onClick={(e) => {
              e.stopPropagation()
              clearSel()
              const sents = sentencesRef.current
              if (focusIdxRef.current > 0) {
                const nf = focusIdxRef.current - 1
                focusIdxRef.current = nf
                setFocusIdx(nf)
              } else if (chapterIndexRef.current > 0) {
                focusPendingRef.current = 'last'
                pendingRef.current = { page: 'last' }
                setChapterIndex(chapterIndexRef.current - 1)
              }
            }}
          >
            <Icon name="chevronLeft" size={16} />
            上一句
          </button>
          <span className="focus-count" aria-live="polite">
            {Math.min(focusIdx + 1, sentences.length)} / {sentences.length}
          </span>
          <button
            type="button"
            className="focus-btn"
            onClick={(e) => {
              e.stopPropagation()
              clearSel()
              const sents = sentencesRef.current
              if (focusIdxRef.current < sents.length - 1) {
                const nf = focusIdxRef.current + 1
                focusIdxRef.current = nf
                setFocusIdx(nf)
              } else if (chapterIndexRef.current < chapters.length - 1) {
                focusPendingRef.current = 'first'
                pendingRef.current = { page: 'first' }
                setChapterIndex(chapterIndexRef.current + 1)
              }
            }}
          >
            下一句
            <Icon name="chevronRight" size={16} />
          </button>
          <span className="focus-excerpt">{sentence ? sentence.text.slice(0, 26) : ''}</span>
        </div>
      ) : null}

      {sel && enabled
        ? createPortal(
            <div
              className={`sel-toolbar${sel.placement === 'below' ? ' is-below' : ''}`}
              style={{ left: sel.left, top: sel.top }}
              role="toolbar"
              aria-label="划线工具"
              onPointerDown={keepSelection}
              onMouseDown={keepSelection}
            >
              {HL_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={`hl-dot hl-${o.value}`}
                  aria-label={`划线：${o.label}`}
                  title={`划${o.label}色的线`}
                  onClick={() => pickColor(o.value)}
                />
              ))}
              <span className="sel-divider" aria-hidden="true" />
              <button type="button" className="sel-note-btn" onClick={openNote}>
                <Icon name="note" size={15} />
                写笔记
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  )
})

export type { HlColor }
